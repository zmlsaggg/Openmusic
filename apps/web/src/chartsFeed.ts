/**
 * Public world / local / per-genre charts.
 *
 * Metadata comes from the same-origin `/api/charts` function (Deezer charts for
 * the world and genres, Apple storefront RSS for the listener's country). The
 * feed is cached per session, and preview audio is resolved lazily through
 * `/api/preview` only when a full track cannot be found for a chart row.
 */

export type ChartScope = "world" | "local";

export type ChartEntry = {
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

export type ChartFeed = {
  scope: ChartScope;
  country: string;
  genre: string | null;
  source: "deezer" | "apple";
  tracks: ChartEntry[];
};

export const CHART_GENRES: Array<{ id: string; label: string; deezerId?: number }> = [
  { id: "", label: "Все жанры" },
  { id: "pop", label: "Поп", deezerId: 132 },
  { id: "hip-hop", label: "Хип-хоп", deezerId: 116 },
  { id: "rock", label: "Рок", deezerId: 152 },
  { id: "dance", label: "Танцевальная", deezerId: 113 },
  { id: "rnb", label: "R&B", deezerId: 165 },
  { id: "alternative", label: "Альтернатива", deezerId: 85 },
  { id: "electronic", label: "Электроника", deezerId: 106 },
  { id: "metal", label: "Метал", deezerId: 464 },
  { id: "jazz", label: "Джаз", deezerId: 129 },
  { id: "classical", label: "Классика", deezerId: 98 },
  { id: "reggae", label: "Регги", deezerId: 144 },
  { id: "folk", label: "Фолк", deezerId: 466 },
  { id: "soul", label: "Соул и фанк", deezerId: 169 },
  { id: "latino", label: "Латино", deezerId: 197 },
  { id: "soundtrack", label: "Саундтреки", deezerId: 173 },
];

/** JSONP call used by Deezer, which does not send CORS headers. */
function jsonpRequest<T>(url: string, timeoutMs = 7000): Promise<T | null> {
  return new Promise((resolve) => {
    if (typeof document === "undefined") {
      resolve(null);
      return;
    }
    const callbackName = "__openmusicJsonp" + Math.random().toString(36).slice(2);
    const script = document.createElement("script");
    const cleanup = () => {
      window.clearTimeout(timer);
      script.remove();
      delete (window as unknown as Record<string, unknown>)[callbackName];
    };
    const timer = window.setTimeout(() => {
      cleanup();
      resolve(null);
    }, timeoutMs);
    (window as unknown as Record<string, unknown>)[callbackName] = (payload: T) => {
      cleanup();
      resolve(payload);
    };
    script.src = url + (url.includes("?") ? "&" : "?") + "output=jsonp&callback=" + callbackName;
    script.onerror = () => {
      cleanup();
      resolve(null);
    };
    document.head.appendChild(script);
  });
}

type DeezerRow = {
  id?: number;
  title?: string;
  duration?: number;
  preview?: string;
  artist?: { name?: string };
  album?: { title?: string; cover_xl?: string; cover_big?: string };
};

function fromDeezer(rows: DeezerRow[]): ChartEntry[] {
  return rows.map((row, index) => ({
    id: "dz-" + (row.id ?? index),
    rank: index + 1,
    title: row.title ?? "",
    artist: row.artist?.name ?? "",
    album: row.album?.title,
    artworkUrl: row.album?.cover_xl ?? row.album?.cover_big ?? null,
    previewUrl: row.preview ?? null,
    durationMs: typeof row.duration === "number" ? row.duration * 1000 : undefined,
    genres: [],
    source: "deezer" as const,
    link: row.id ? "https://www.deezer.com/track/" + row.id : undefined,
  })).filter((entry) => entry.title && entry.artist);
}

type AppleRow = {
  id?: string;
  name?: string;
  artistName?: string;
  artworkUrl100?: string;
  url?: string;
  genres?: Array<{ name?: string }>;
};

function fromApple(rows: AppleRow[]): ChartEntry[] {
  return rows.map((row, index) => ({
    id: "ap-" + (row.id ?? index),
    rank: index + 1,
    title: row.name ?? "",
    artist: row.artistName ?? "",
    artworkUrl: row.artworkUrl100?.replace(/\/\d+x\d+bb\./, "/600x600bb.") ?? null,
    previewUrl: null,
    genres: (row.genres ?? []).map((genre) => genre.name ?? "").filter((name) => name && name.toLowerCase() !== "music"),
    source: "apple" as const,
    link: row.url,
  })).filter((entry) => entry.title && entry.artist);
}

/**
 * Direct browser fallback used when the same-origin endpoint is unavailable
 * (static hosting without Functions, or a dev server without upstream network).
 */
async function fetchChartsDirectly(scope: ChartScope, country: string, genre: string, limit: number): Promise<ChartEntry[]> {
  if (scope === "local") {
    try {
      const response = await fetch(
        "https://rss.applemarketingtools.com/api/v2/" + country + "/music/most-played/" + Math.max(limit, 40) + "/songs.json",
        { headers: { Accept: "application/json" } },
      );
      if (!response.ok) return [];
      const payload = (await response.json()) as { feed?: { results?: AppleRow[] } };
      const rows = fromApple(payload.feed?.results ?? []);
      const selected = CHART_GENRES.find((item) => item.id === genre);
      if (!selected || !selected.id) return rows.slice(0, limit);
      const needles = selected.label.toLowerCase();
      return rows.filter((row) => row.genres.some((name) => name.toLowerCase().includes(needles))).slice(0, limit);
    } catch {
      return [];
    }
  }

  const selected = CHART_GENRES.find((item) => item.id === genre);
  const path = selected?.deezerId ? "/chart/" + selected.deezerId + "/tracks" : "/chart/0/tracks";
  const payload = await jsonpRequest<{ data?: DeezerRow[] }>(
    "https://api.deezer.com" + path + "?limit=" + limit,
  );
  return fromDeezer(payload?.data ?? []);
}

const CACHE_PREFIX = "openmusic:charts-v1:";
const CACHE_TTL_MS = 15 * 60 * 1000;

type CacheRecord = { at: number; feed: ChartFeed };

function cacheKey(scope: ChartScope, country: string, genre: string, limit: number): string {
  return CACHE_PREFIX + [scope, country, genre || "all", limit].join(":");
}

function readCache(key: string): ChartFeed | null {
  try {
    const raw = window.sessionStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheRecord;
    if (!parsed?.at || Date.now() - parsed.at > CACHE_TTL_MS) return null;
    return parsed.feed;
  } catch {
    return null;
  }
}

function writeCache(key: string, feed: ChartFeed): void {
  try {
    window.sessionStorage.setItem(key, JSON.stringify({ at: Date.now(), feed } satisfies CacheRecord));
  } catch {
    // Session storage is optional.
  }
}

function normalizeEntries(rows: unknown): ChartEntry[] {
  if (!Array.isArray(rows)) return [];
  return rows.map((row, index): ChartEntry => {
    const entry = row as Partial<ChartEntry>;
    return {
      id: typeof entry.id === "string" ? entry.id : "chart-" + index,
      rank: typeof entry.rank === "number" ? entry.rank : index + 1,
      title: typeof entry.title === "string" ? entry.title : "",
      artist: typeof entry.artist === "string" ? entry.artist : "",
      album: typeof entry.album === "string" ? entry.album : undefined,
      artworkUrl: typeof entry.artworkUrl === "string" ? entry.artworkUrl : null,
      previewUrl: typeof entry.previewUrl === "string" ? entry.previewUrl : null,
      durationMs: typeof entry.durationMs === "number" ? entry.durationMs : undefined,
      genres: Array.isArray(entry.genres) ? entry.genres.filter((genre): genre is string => typeof genre === "string") : [],
      source: entry.source === "apple" ? "apple" : "deezer",
      link: typeof entry.link === "string" ? entry.link : undefined,
    };
  }).filter((entry) => entry.title && entry.artist);
}

export function getCachedChartFeed(scope: ChartScope, country: string, genre = "", limit = 30): ChartFeed | null {
  return readCache(cacheKey(scope, country, genre, limit));
}

export async function fetchChartFeed(options: {
  scope: ChartScope;
  country: string;
  genre?: string;
  limit?: number;
}): Promise<ChartFeed> {
  const scope = options.scope;
  const country = options.country.toLowerCase();
  const genre = (options.genre ?? "").toLowerCase();
  const limit = options.limit ?? 30;
  const key = cacheKey(scope, country, genre, limit);

  const cached = readCache(key);
  if (cached) return cached;

  const url = new URL("/api/charts", window.location.origin);
  url.searchParams.set("scope", scope);
  url.searchParams.set("country", country);
  if (genre) url.searchParams.set("genre", genre);
  url.searchParams.set("limit", String(limit));

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(url.toString(), {
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });
    const payload = response.ok
      ? (await response.json()) as { source?: "deezer" | "apple"; tracks?: unknown }
      : { tracks: [] };
    let tracks = normalizeEntries(payload.tracks);
    if (!tracks.length) {
      // Endpoint missing or without upstream access: go straight to the source.
      tracks = await fetchChartsDirectly(scope, country, genre, limit);
    }
    const feed: ChartFeed = {
      scope,
      country,
      genre: genre || null,
      source: payload.source === "apple" ? "apple" : "deezer",
      tracks,
    };
    if (feed.tracks.length) writeCache(key, feed);
    return feed;
  } catch {
    const tracks = await fetchChartsDirectly(scope, country, genre, limit);
    return { scope, country, genre: genre || null, source: "deezer", tracks };
  } finally {
    window.clearTimeout(timer);
  }
}

/** Resolve the public 30-second preview for a row that has no audio attached. */
export async function resolvePreviewUrl(artist: string, title: string): Promise<string | null> {
  const url = new URL("/api/preview", window.location.origin);
  url.searchParams.set("artist", artist);
  url.searchParams.set("title", title);
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 6000);
  try {
    const response = await fetch(url.toString(), { signal: controller.signal, headers: { Accept: "application/json" } });
    if (!response.ok) return null;
    const payload = (await response.json()) as { previewUrl?: unknown };
    if (typeof payload.previewUrl === "string" && payload.previewUrl.startsWith("https://")) return payload.previewUrl;
  } catch {
    // Fall through to the direct iTunes lookup.
  } finally {
    window.clearTimeout(timer);
  }

  try {
    const search = new URLSearchParams({ term: artist + " " + title, entity: "song", limit: "5", media: "music" });
    const response = await fetch("https://itunes.apple.com/search?" + search.toString(), { headers: { Accept: "application/json" } });
    if (!response.ok) return null;
    const payload = (await response.json()) as { results?: Array<{ previewUrl?: string }> };
    const found = (payload.results ?? []).map((item) => item.previewUrl).find((value) => typeof value === "string" && value.startsWith("https://"));
    return found ?? null;
  } catch {
    return null;
  }
}
