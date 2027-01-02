import { useCallback, useEffect, useState } from "react";

/**
 * Keyless album artwork resolution.
 *
 * Primary source: Apple/iTunes Search API (CORS-enabled, no key, no quota signup).
 * Cover URLs are served by Apple's image CDN and can be upscaled from 100x100
 * to 600x600 by editing the path segment, so a single lookup yields crisp art
 * for every tile size in the app.
 *
 * Fallback: same-origin /api/artwork Cloudflare Pages Function, which queries
 * iTunes and Deezer server-side with long-lived edge caching.
 *
 * Results are persisted in localStorage so returning visitors make zero
 * network requests for known tracks.
 */

const CACHE_KEY = "openmusic:artwork-cache-v1";
const CACHE_TTL_MS = 90 * 24 * 60 * 60 * 1000;
const NEGATIVE_TTL_MS = 30 * 60 * 1000;
const MAX_CACHE_ENTRIES = 600;
const ITUNES_ENDPOINT = "https://itunes.apple.com/search";

type CacheEntry = { url: string | null; at: number };
type ItunesResult = {
  artistName?: string;
  collectionName?: string;
  trackName?: string;
  artworkUrl100?: string;
};

const memoryCache = new Map<string, CacheEntry>();
const inFlight = new Map<string, Promise<string | null>>();
const listeners = new Map<string, Set<() => void>>();

function readPersistedCache(): void {
  if (memoryCache.size > 0) return;
  try {
    const raw = window.localStorage.getItem(CACHE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, CacheEntry>;
    for (const [key, value] of Object.entries(parsed)) {
      if (value && typeof value.at === "number") memoryCache.set(key, value);
    }
  } catch {
    // Storage is optional in restricted WebViews.
  }
}

function persistCache(): void {
  try {
    const now = Date.now();
    const entries = [...memoryCache.entries()]
      .filter(([, value]) => now - value.at < CACHE_TTL_MS)
      .sort((first, second) => second[1].at - first[1].at)
      .slice(0, MAX_CACHE_ENTRIES);
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // Ignore quota errors; in-memory cache still works for this session.
  }
}

export function normalizeArtworkText(value: string): string {
  return value
    .normalize("NFKD")
    .toLocaleLowerCase()
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[’'`]/g, "")
    .replace(/[^a-z0-9а-яё]+/gi, " ")
    .trim()
    .replace(/\s+/g, " ");
}

export function artworkKey(artist: string, title: string, album = ""): string {
  const cleanArtist = normalizeArtworkText(artist).replace(/\b(feat|ft|with)\b.*$/, "").trim();
  const cleanTitle = normalizeArtworkText(title)
    .replace(/\((?:feat|ft|with)[^)]*\)/gi, "")
    .replace(/\[[^\]]*\]/g, "")
    .replace(/\b(official\s*(?:music\s*)?video|album\s*version|single\s*version|remastered(?:\s*\d{4})?)\b/g, "")
    .trim();
  return [cleanArtist, cleanTitle, normalizeArtworkText(album)].join("|");
}

export function upscaleArtworkUrl(url: string, size = 600): string {
  return url.replace(/\/(\d+)x\1bb\.(jpg|png|webp)$/i, `/${size}x${size}bb.$2`);
}

const BLOCKED_ARTWORK_HOSTS = /(?:google-analytics|googletagmanager|doubleclick|facebook|vk\.com\/rtrg|mc\.yandex|top-fwz1|adriver)/i;
const IMAGE_PATH = /\.(?:jpe?g|png|webp|avif)(?:$|[?#])/i;
const KNOWN_ARTWORK_HOSTS = /mzstatic\.com|dzcdn\.net|audiusindex\.org|open-audio-validator\.com|archive\.org|scdn\.co|sndcdn\.com|ytimg\.com|ggpht\.com|i\.ytimg|lastfm|musicbrainz|coverartarchive/i;

/**
 * A cover does not have to come from Apple: a site's own CDN is often the only
 * artwork that exists for a niche release. Anything that is an https image URL
 * and is not a tracking pixel is accepted.
 */
function isValidArtworkUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return false;
    if (BLOCKED_ARTWORK_HOSTS.test(url.hostname)) return false;
    if (KNOWN_ARTWORK_HOSTS.test(url.hostname)) return true;
    return IMAGE_PATH.test(url.pathname + url.search);
  } catch {
    return false;
  }
}

function tokens(value: string): string[] {
  return normalizeArtworkText(value).split(" ").filter(Boolean);
}

function similarityScore(
  result: { title: string; artist: string; album: string },
  wanted: { title: string; artist: string; album: string },
): number {
  const wantedArtist = tokens(wanted.artist);
  const resultArtist = tokens(result.artist);
  const wantedTitle = tokens(wanted.title);
  const resultTitle = tokens(result.title);

  if (!wantedArtist.length || !wantedTitle.length || !resultArtist.length || !resultTitle.length) return -1;

  const overlap = (a: string[], b: string[]) => a.filter((token) => b.includes(token)).length;
  const artistOverlap = overlap(resultArtist, wantedArtist) / Math.max(1, wantedArtist.length);
  const titleOverlap = overlap(resultTitle, wantedTitle) / Math.max(1, wantedTitle.length);
  const artistExact = result.artist === wanted.artist ? 1 : 0;
  const titleExact = result.title === wanted.title ? 1 : 0;
  const titleContained = result.title.includes(wanted.title) || wanted.title.includes(result.title) ? 1 : 0;
  const albumBonus = wanted.album && result.album.includes(wanted.album) ? 0.45 : 0;
  const remixPenalty = /remix|cover|karaoke|slowed|sped up|tribute|instrumental|piano version|live at/i.test(result.title) ? 0.65 : 0;

  const score =
    artistOverlap * 2.1 +
    artistExact * 1.1 +
    titleOverlap * 2.3 +
    titleExact * 1.4 +
    titleContained * 0.55 +
    albumBonus -
    remixPenalty;

  if (artistOverlap < 0.5 || titleOverlap < 0.5) return score - 2;
  return score;
}

function pickBestItunesResult(
  results: ItunesResult[],
  wanted: { artist: string; title: string; album: string },
): string | null {
  let bestUrl: string | null = null;
  let bestScore = 1.45;

  for (const result of results) {
    if (!isValidArtworkUrl(result.artworkUrl100)) continue;
    const candidate = {
      title: normalizeArtworkText(result.trackName ?? ""),
      artist: normalizeArtworkText(result.artistName ?? ""),
      album: normalizeArtworkText(result.collectionName ?? ""),
    };
    const score = similarityScore(candidate, wanted);
    if (score > bestScore) {
      bestScore = score;
      bestUrl = upscaleArtworkUrl(result.artworkUrl100);
    }
  }
  return bestUrl;
}

function notify(key: string): void {
  const callbacks = listeners.get(key);
  if (callbacks) for (const callback of callbacks) callback();
}

function remember(key: string, url: string | null): string | null {
  const entry: CacheEntry = { url, at: Date.now() };
  memoryCache.set(key, entry);
  if (url) persistCache();
  notify(key);
  return url;
}

// Simple concurrency limiter so bursts of imports/search results never hammer
// Apple's keyless endpoint or Deezer's fallback.
const MAX_CONCURRENT = 3;
const MIN_GAP_MS = 180;
let activeRequests = 0;
let lastRequestAt = 0;
const waitQueue: Array<() => void> = [];

function releaseSlot(): void {
  activeRequests = Math.max(0, activeRequests - 1);
  const next = waitQueue.shift();
  if (next) next();
}

async function withSlot<T>(run: () => Promise<T>): Promise<T> {
  await new Promise<void>((resolve) => {
    const enter = () => {
      if (activeRequests < MAX_CONCURRENT) {
        activeRequests += 1;
        resolve();
      } else {
        waitQueue.push(enter);
      }
    };
    enter();
  });

  try {
    const gap = MIN_GAP_MS - (Date.now() - lastRequestAt);
    if (gap > 0) await new Promise((resolve) => window.setTimeout(resolve, gap));
    lastRequestAt = Date.now();
    return await run();
  } finally {
    releaseSlot();
  }
}

async function fetchJson<T>(url: string, timeoutMs = 6500): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { signal: controller.signal, headers: { Accept: "application/json" } });
    if (!response.ok) throw new Error("Artwork lookup HTTP " + response.status);
    return (await response.json()) as T;
  } finally {
    window.clearTimeout(timer);
  }
}

async function lookupItunesOnce(
  term: string,
  country: string,
  wanted: { artist: string; title: string; album: string },
): Promise<string | null> {
  if (term.length < 3) return null;
  const url = new URL(ITUNES_ENDPOINT);
  url.searchParams.set("term", term);
  url.searchParams.set("entity", "song");
  url.searchParams.set("limit", "12");
  url.searchParams.set("country", country);
  const data = await fetchJson<{ results?: ItunesResult[] }>(url.toString());
  return pickBestItunesResult(data.results ?? [], wanted);
}

async function lookupItunes(wanted: { artist: string; title: string; album: string }): Promise<string | null> {
  const full = [wanted.artist, wanted.title].filter(Boolean).join(" ").trim();
  if (full.length < 3) return null;

  // Russian/Ukrainian releases are frequently missing from the US storefront,
  // which is why covers silently disappeared for some catalogue tracks.
  const attempts: Array<{ term: string; country: string }> = [
    { term: full, country: "RU" },
    { term: full, country: "US" },
  ];

  // Looser retry: the artist alone plus the first words of the title, which
  // survives "Song (feat. X) [Remastered 2011]" style naming.
  const shortTitle = wanted.title.split(/\s+/).slice(0, 4).join(" ");
  const shortArtist = wanted.artist.split(/\s+/).slice(0, 2).join(" ");
  if (shortTitle && shortArtist && (shortTitle !== wanted.title || shortArtist !== wanted.artist)) {
    attempts.push({ term: (shortArtist + " " + shortTitle).trim(), country: "RU" });
  }

  for (const attempt of attempts) {
    try {
      const found = await lookupItunesOnce(attempt.term, attempt.country, wanted);
      if (found) return found;
    } catch {
      // Try the next storefront / query shape.
    }
  }
  return null;
}

async function lookupSameOrigin(wanted: { artist: string; title: string; album: string }): Promise<string | null> {
  // Only available on Cloudflare Pages deployments (functions/api/artwork.ts).
  const url = new URL("/api/artwork", window.location.origin);
  url.searchParams.set("artist", wanted.artist);
  url.searchParams.set("title", wanted.title);
  if (wanted.album) url.searchParams.set("album", wanted.album);

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 6000);
  try {
    const response = await fetch(url.toString(), {
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });
    const contentType = response.headers.get("content-type") ?? "";
    if (!response.ok || !contentType.includes("application/json")) return null;
    const data = (await response.json()) as { artworkUrl?: unknown };
    return isValidArtworkUrl(data.artworkUrl) ? data.artworkUrl : null;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

async function resolveArtworkRequest(key: string): Promise<string | null> {
  const [artist, title, album] = key.split("|");
  if (!artist && !title) return remember(key, null);
  const wanted = { artist, title, album };

  return withSlot(async () => {
    try {
      const direct = await lookupItunes(wanted);
      if (direct) return remember(key, direct);
    } catch {
      // Try the same-origin edge fallback below.
    }

    const fallback = await lookupSameOrigin(wanted);
    return remember(key, fallback);
  });
}

export function getCachedArtwork(artist: string, title: string, album = ""): string | undefined {
  readPersistedCache();
  const key = artworkKey(artist, title, album);
  const cached = memoryCache.get(key);
  if (!cached) return undefined;
  const ttl = cached.url ? CACHE_TTL_MS : NEGATIVE_TTL_MS;
  if (Date.now() - cached.at > ttl) {
    memoryCache.delete(key);
    return undefined;
  }
  return cached.url ?? undefined;
}

export function requestArtwork(artist: string, title: string, album = ""): Promise<string | null> {
  readPersistedCache();
  const key = artworkKey(artist, title, album);
  const cached = getCachedArtwork(artist, title, album);
  if (cached) return Promise.resolve(cached);
  const existing = inFlight.get(key);
  if (existing) return existing;

  const promise = resolveArtworkRequest(key).finally(() => inFlight.delete(key));
  inFlight.set(key, promise);
  return promise;
}

/** Subscribe to artwork resolution for a known track key. */
export function subscribeArtwork(
  artist: string,
  title: string,
  album: string,
  listener: () => void,
): () => void {
  const key = artworkKey(artist, title, album);
  const set = listeners.get(key) ?? new Set<() => void>();
  set.add(listener);
  listeners.set(key, set);
  return () => {
    set.delete(listener);
    if (!set.size) listeners.delete(key);
  };
}

/**
 * Resolve artwork for a track, preferring a URL already attached to metadata.
 * If that attached URL turns out to be dead, `onError` reports it and the hook
 * falls back to a live lookup instead of showing an empty cover.
 */
export function useArtwork(
  artist: string,
  title: string,
  album = "",
  knownUrl?: string,
): { url: string | undefined; onError: () => void } {
  const [cachedUrl, setCachedUrl] = useState<string | undefined>(() => getCachedArtwork(artist, title, album));
  const [brokenKnownUrl, setBrokenKnownUrl] = useState(false);

  useEffect(() => {
    setBrokenKnownUrl(false);
    setCachedUrl(getCachedArtwork(artist, title, album));
    const unsubscribe = subscribeArtwork(artist, title, album, () => {
      setCachedUrl(getCachedArtwork(artist, title, album));
    });
    if (!knownUrl && !getCachedArtwork(artist, title, album)) {
      void requestArtwork(artist, title, album);
    }
    return unsubscribe;
  }, [artist, title, album, knownUrl]);

  const onError = useCallback(() => {
    setBrokenKnownUrl(true);
    void requestArtwork(artist, title, album);
  }, [artist, title, album]);

  const url = knownUrl && !brokenKnownUrl ? knownUrl : cachedUrl;
  return { url, onError };
}

/** Warm the cache for a small batch of visible tracks. */
export function preloadArtwork(
  entries: Array<{ artist: string; title: string; album?: string; artworkUrl?: string }>,
): void {
  let scheduled = 0;
  for (const entry of entries) {
    if (entry.artworkUrl || scheduled >= 12) continue;
    if (getCachedArtwork(entry.artist, entry.title, entry.album ?? "")) continue;
    scheduled += 1;
    void requestArtwork(entry.artist, entry.title, entry.album ?? "");
  }
}
