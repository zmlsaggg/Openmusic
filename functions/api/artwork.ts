/**
 * Same-origin album artwork endpoint for Cloudflare Pages deployments.
 *
 * Keyless cover lookup with long-lived edge caching. Queries Apple's iTunes
 * Search API (CORS-free from the Worker) and falls back to Deezer's public
 * search. Only the cover URL is returned — no audio or licence bypassing.
 */

type CacheEntry = { expiresAt: number; artworkUrl: string | null };

const CACHE = new Map<string, CacheEntry>();
const MAX_ENTRIES = 500;
const ITUNES = "https://itunes.apple.com/search";
const DEEZER = "https://api.deezer.com/search";

type ItunesResult = {
  artistName?: string;
  collectionName?: string;
  trackName?: string;
  artworkUrl100?: string;
};

type DeezerResult = {
  title?: string;
  artist?: { name?: string };
  album?: { title?: string; cover_xl?: string; cover_big?: string };
};

function json(data: unknown, status = 200, cacheSeconds = 0): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": `public, max-age=${cacheSeconds}, s-maxage=${cacheSeconds}`,
      "X-Content-Type-Options": "nosniff",
    },
  });
}

function clean(value: unknown, max: number): string {
  return typeof value === "string"
    ? value.replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, max)
    : "";
}

function norm(value: string): string {
  return value
    .normalize("NFKD")
    .toLocaleLowerCase()
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[’'`]/g, "")
    .replace(/[^a-z0-9а-яё]+/gi, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function tokens(value: string): string[] {
  return norm(value).split(" ").filter(Boolean);
}

function overlap(a: string[], b: string[]): number {
  return a.filter((token) => b.includes(token)).length;
}

function score(
  candidate: { artist: string; title: string; album: string },
  wanted: { artist: string; title: string; album: string },
): number {
  const wantedArtist = tokens(wanted.artist);
  const wantedTitle = tokens(wanted.title);
  const artistTokens = tokens(candidate.artist);
  const titleTokens = tokens(candidate.title);
  if (!wantedArtist.length || !wantedTitle.length || !artistTokens.length || !titleTokens.length) return -1;

  const artistMatch = overlap(artistTokens, wantedArtist) / Math.max(1, wantedArtist.length);
  const titleMatch = overlap(titleTokens, wantedTitle) / Math.max(1, wantedTitle.length);
  const albumMatch = wanted.album && norm(candidate.album).includes(norm(wanted.album)) ? 0.45 : 0;
  const remixPenalty = /remix|karaoke|slowed|sped up|tribute|instrumental|piano version/i.test(candidate.title) ? 0.6 : 0;
  const base = artistMatch * 2.1 + titleMatch * 2.3 + albumMatch - remixPenalty;
  return artistMatch < 0.5 || titleMatch < 0.5 ? base - 2 : base;
}

function validUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" && /mzstatic\.com|dzcdn\.net/i.test(parsed.hostname);
  } catch {
    return false;
  }
}

function upscale(url: string): string {
  return url.replace(/\/(\d+)x\1bb\.(jpg|png|webp)$/i, "/600x600bb.$2");
}

async function getJson<T>(url: string, timeoutMs = 5000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });
    if (!response.ok) throw new Error("HTTP " + response.status);
    return (await response.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

async function fromItunes(wanted: { artist: string; title: string; album: string }): Promise<string | null> {
  const url = new URL(ITUNES);
  url.searchParams.set("term", [wanted.artist, wanted.title].filter(Boolean).join(" "));
  url.searchParams.set("entity", "song");
  url.searchParams.set("limit", "8");
  const data = await getJson<{ results?: ItunesResult[] }>(url.toString());

  let best: string | null = null;
  let bestScore = 1.45;
  for (const result of data.results ?? []) {
    if (!validUrl(result.artworkUrl100)) continue;
    const value = score(
      {
        artist: result.artistName ?? "",
        title: result.trackName ?? "",
        album: result.collectionName ?? "",
      },
      wanted,
    );
    if (value > bestScore) {
      bestScore = value;
      best = upscale(result.artworkUrl100);
    }
  }
  return best;
}

async function fromDeezer(wanted: { artist: string; title: string; album: string }): Promise<string | null> {
  const url = new URL(DEEZER);
  url.searchParams.set("q", [wanted.artist, wanted.title].filter(Boolean).join(" "));
  url.searchParams.set("limit", "8");
  const data = await getJson<{ data?: DeezerResult[] }>(url.toString());

  let best: string | null = null;
  let bestScore = 1.45;
  for (const result of data.data ?? []) {
    const cover = result.album?.cover_xl ?? result.album?.cover_big;
    if (!validUrl(cover)) continue;
    const value = score(
      {
        artist: result.artist?.name ?? "",
        title: result.title ?? "",
        album: result.album?.title ?? "",
      },
      wanted,
    );
    if (value > bestScore) {
      bestScore = value;
      best = cover;
    }
  }
  return best;
}

export const onRequestGet = async ({ request }: { request: Request }): Promise<Response> => {
  const url = new URL(request.url);
  const wanted = {
    artist: clean(url.searchParams.get("artist"), 120),
    title: clean(url.searchParams.get("title"), 180),
    album: clean(url.searchParams.get("album"), 160),
  };
  if (!wanted.artist && !wanted.title) return json({ error: "Missing artist or title." }, 400);

  const key = [norm(wanted.artist), norm(wanted.title), norm(wanted.album)].join("|");
  const cached = CACHE.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return json({ artworkUrl: cached.artworkUrl }, 200, 7 * 24 * 3600);
  }

  let artworkUrl: string | null = null;
  try {
    artworkUrl = await fromItunes(wanted);
  } catch {
    // Deezer fallback below.
  }
  if (!artworkUrl) {
    try {
      artworkUrl = await fromDeezer(wanted);
    } catch {
      // Return null so clients can fall back to a neutral cover.
    }
  }

  CACHE.set(key, { expiresAt: Date.now() + 7 * 24 * 3600_000, artworkUrl });
  while (CACHE.size > MAX_ENTRIES) {
    const oldest = CACHE.keys().next().value;
    if (!oldest) break;
    CACHE.delete(oldest);
  }
  return json({ artworkUrl }, 200, artworkUrl ? 7 * 24 * 3600 : 600);
};
