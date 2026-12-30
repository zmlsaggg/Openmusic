/**
 * Public charts feed for the home page and the charts tab.
 *
 * Keyless sources only, fetched server-side (both are CORS-hostile in browsers):
 *   - Deezer charts  → world top and per-genre tops, with 30s preview MP3s.
 *   - Apple Music RSS → "most played" songs for a specific storefront country,
 *     which is what makes the local shelf actually local.
 *
 * Only metadata and public preview URLs are returned; no audio is proxied.
 */

type PagesContext = { request: Request };

type ChartTrack = {
  id: string;
  rank: number;
  title: string;
  artist: string;
  album?: string;
  artworkUrl?: string | null;
  previewUrl?: string | null;
  durationMs?: number;
  genres: string[];
  source: "deezer" | "apple";
  link?: string;
};

const CACHE = new Map<string, { expiresAt: number; payload: unknown }>();
const MAX_ENTRIES = 240;
const CACHE_TTL_MS = 15 * 60 * 1000;

export const GENRES: Array<{ id: string; deezerId?: number; label: string; appleNames: string[] }> = [
  { id: "pop", deezerId: 132, label: "Поп", appleNames: ["pop", "k-pop"] },
  { id: "hip-hop", deezerId: 116, label: "Хип-хоп", appleNames: ["hip-hop/rap", "hip-hop", "rap"] },
  { id: "rock", deezerId: 152, label: "Рок", appleNames: ["rock", "hard rock"] },
  { id: "dance", deezerId: 113, label: "Танцевальная", appleNames: ["dance", "electronic", "house"] },
  { id: "rnb", deezerId: 165, label: "R&B", appleNames: ["r&b/soul", "r&b", "soul"] },
  { id: "alternative", deezerId: 85, label: "Альтернатива", appleNames: ["alternative", "indie rock", "indie pop"] },
  { id: "electronic", deezerId: 106, label: "Электроника", appleNames: ["electronic", "electronica", "dance"] },
  { id: "metal", deezerId: 464, label: "Метал", appleNames: ["metal", "heavy metal", "hard rock"] },
  { id: "jazz", deezerId: 129, label: "Джаз", appleNames: ["jazz"] },
  { id: "classical", deezerId: 98, label: "Классика", appleNames: ["classical", "soundtrack"] },
  { id: "reggae", deezerId: 144, label: "Регги", appleNames: ["reggae", "dancehall"] },
  { id: "folk", deezerId: 466, label: "Фолк", appleNames: ["folk", "singer/songwriter", "country"] },
  { id: "soul", deezerId: 169, label: "Соул и фанк", appleNames: ["soul", "funk", "r&b/soul"] },
  { id: "latino", deezerId: 197, label: "Латино", appleNames: ["latin", "latin urban", "reggaeton"] },
  { id: "soundtrack", deezerId: 173, label: "Саундтреки", appleNames: ["soundtrack", "film, tv, video game"] },
];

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

function cleanText(value: unknown, max: number): string {
  return typeof value === "string"
    ? value.replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, max)
    : "";
}

function httpsUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

function clampLimit(value: string | null, fallback = 30): number {
  const parsed = Number.parseInt(value ?? "", 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(60, Math.max(5, parsed));
}

function countryCode(value: string | null): string {
  const code = (value ?? "").trim().toLowerCase();
  return /^[a-z]{2}$/.test(code) ? code : "us";
}

async function fetchJson<T>(url: string): Promise<T | null> {
  try {
    const response = await fetch(url, {
      headers: { Accept: "application/json", "User-Agent": "OpenMusic/1.0 (+charts)" },
    });
    if (!response.ok) return null;
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

type DeezerTrack = {
  id?: number;
  title?: string;
  duration?: number;
  rank?: number;
  preview?: string;
  artist?: { name?: string };
  album?: { title?: string; cover_xl?: string; cover_big?: string };
};

async function deezerChart(genreId: number | null, limit: number): Promise<ChartTrack[]> {
  const path = genreId ? `/chart/${genreId}/tracks` : "/chart/0/tracks";
  const payload = await fetchJson<{ data?: DeezerTrack[] }>(
    "https://api.deezer.com" + path + "?limit=" + limit,
  );
  const rows = payload?.data ?? [];
  return rows.map((row, index) => ({
    id: "dz-" + (row.id ?? index),
    rank: index + 1,
    title: cleanText(row.title, 180),
    artist: cleanText(row.artist?.name, 140),
    album: cleanText(row.album?.title, 160) || undefined,
    artworkUrl: httpsUrl(row.album?.cover_xl) ?? httpsUrl(row.album?.cover_big),
    previewUrl: httpsUrl(row.preview),
    durationMs: Number.isFinite(row.duration) ? Number(row.duration) * 1000 : undefined,
    genres: [],
    source: "deezer" as const,
    link: row.id ? "https://www.deezer.com/track/" + row.id : undefined,
  })).filter((track) => track.title && track.artist);
}

type AppleSong = {
  id?: string;
  name?: string;
  artistName?: string;
  artworkUrl100?: string;
  url?: string;
  releaseDate?: string;
  genres?: Array<{ name?: string; genreId?: string }>;
};

async function appleChart(country: string, limit: number): Promise<ChartTrack[]> {
  const payload = await fetchJson<{ feed?: { results?: AppleSong[] } }>(
    "https://rss.applemarketingtools.com/api/v2/" + country + "/music/most-played/" + limit + "/songs.json",
  );
  const rows = payload?.feed?.results ?? [];
  return rows.map((row, index) => {
    const genres = (row.genres ?? [])
      .map((genre) => cleanText(genre.name, 40))
      .filter((name) => name && name.toLowerCase() !== "music");
    return {
      id: "ap-" + (row.id ?? index),
      rank: index + 1,
      title: cleanText(row.name, 180),
      artist: cleanText(row.artistName, 140),
      artworkUrl: httpsUrl(row.artworkUrl100?.replace(/\/\d+x\d+bb\./, "/600x600bb.")),
      previewUrl: null,
      genres,
      source: "apple" as const,
      link: httpsUrl(row.url) ?? undefined,
    };
  }).filter((track) => track.title && track.artist);
}

function matchesGenre(track: ChartTrack, genreId: string): boolean {
  const genre = GENRES.find((item) => item.id === genreId);
  if (!genre) return true;
  const names = track.genres.map((name) => name.toLowerCase());
  return genre.appleNames.some((wanted) => names.some((name) => name.includes(wanted)));
}

export const onRequestGet = async ({ request }: PagesContext): Promise<Response> => {
  const url = new URL(request.url);
  const scope = (url.searchParams.get("scope") ?? "world").toLowerCase();
  const country = countryCode(url.searchParams.get("country"));
  const genreId = (url.searchParams.get("genre") ?? "").toLowerCase();
  const limit = clampLimit(url.searchParams.get("limit"));

  if (scope === "genres") {
    return json(
      { scope, genres: GENRES.map(({ id, label }) => ({ id, label })) },
      200,
      3600,
    );
  }

  const cacheKey = [scope, country, genreId, limit].join("|");
  const cached = CACHE.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return json(cached.payload, 200, CACHE_TTL_MS / 1000);
  }

  let tracks: ChartTrack[] = [];
  let source: "deezer" | "apple" = "deezer";

  if (scope === "local") {
    source = "apple";
    const local = await appleChart(country, Math.min(60, Math.max(limit, 40)));
    tracks = genreId ? local.filter((track) => matchesGenre(track, genreId)) : local;
    tracks = tracks.slice(0, limit);
  } else {
    const genre = GENRES.find((item) => item.id === genreId);
    tracks = await deezerChart(genre?.deezerId ?? null, limit);
    if (!tracks.length && genreId) {
      // Deezer genre chart unavailable — fall back to the local storefront feed.
      source = "apple";
      tracks = (await appleChart(country, 40)).filter((track) => matchesGenre(track, genreId)).slice(0, limit);
    }
  }

  const payload = {
    scope,
    country,
    genre: genreId || null,
    source,
    updatedAt: new Date().toISOString(),
    tracks,
  };

  if (tracks.length) {
    if (CACHE.size >= MAX_ENTRIES) CACHE.clear();
    CACHE.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, payload });
  }

  return json(payload, 200, tracks.length ? 900 : 60);
};
