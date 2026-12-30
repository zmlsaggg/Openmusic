import type { FullTrackResult } from "./providers";
import type { RecommendationCandidate } from "./recommendations";

/**
 * Live, keyless radio pool from Audius's official trending endpoint.
 * Provides real artwork, genre/mood/tags/BPM metadata and playable full-track
 * streams so the Wave is not limited to the built-in demo catalogue.
 */

const AUDIUS_TRENDING = "https://api.audius.co/v1/tracks/trending";
const CACHE_KEY = "openmusic:live-radio-cache-v1";
const CACHE_TTL_MS = 20 * 60 * 1000;

export type LiveRadioTrack = RecommendationCandidate & {
  fullTrack: FullTrackResult;
  sourceLabel: string;
};

type AudiusTrendingItem = {
  id?: string;
  title?: string;
  genre?: string;
  mood?: string;
  tags?: string;
  duration?: number;
  play_count?: number;
  favorite_count?: number;
  repost_count?: number;
  bpm?: number;
  release_date?: string;
  is_streamable?: boolean;
  is_available?: boolean;
  permalink?: string;
  artwork?: Record<string, string> | null;
  user?: { name?: string; handle?: string } | null;
};

let memoryCache: { at: number; tracks: LiveRadioTrack[] } | null = null;
let inFlight: Promise<LiveRadioTrack[]> | null = null;

function safeUrl(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" ? parsed.toString() : undefined;
  } catch {
    return undefined;
  }
}

function splitTags(value: string | undefined): string[] {
  return [...new Set(
    (value ?? "")
      .split(/[;,]/)
      .map((part) => part.trim().toLocaleLowerCase())
      .filter((part) => part.length > 1 && part.length < 36),
  )];
}

function moodFromText(value: string): string[] {
  const text = value.toLocaleLowerCase();
  const moods: string[] = [];
  if (/calm|chill|relax|peaceful|dream|ambient|sleep|mellow|soft/.test(text)) moods.push("calm", "dreamy");
  if (/night|dark|nocturnal|midnight/.test(text)) moods.push("night");
  if (/energetic|rowdy|upbeat|dance|party|energetic|powerful|intense|exciting/.test(text)) moods.push("energetic");
  if (/melanchol|sad|emotional|lonely|heartbreak|somber/.test(text)) moods.push("melancholic");
  return [...new Set(moods)];
}

function popularityOf(item: AudiusTrendingItem): number {
  const plays = Math.max(0, Number(item.play_count ?? 0));
  const favourites = Math.max(0, Number(item.favorite_count ?? 0));
  const reposts = Math.max(0, Number(item.repost_count ?? 0));
  return Math.max(18, Math.min(96, Math.round(18 + Math.log10(1 + plays + favourites * 6 + reposts * 10) * 24)));
}

function normalize(item: AudiusTrendingItem): LiveRadioTrack | null {
  const id = item.id?.trim();
  const title = item.title?.trim();
  const artist = item.user?.name?.trim() || item.user?.handle?.trim();
  if (!id || !title || !artist || item.is_streamable !== true || item.is_available === false) return null;
  if (!safeUrl(item.artwork?.["480x480"] ?? item.artwork?.["1000x1000"])) return null;

  const genre = splitTags(item.genre);
  const tags = splitTags(item.tags);
  const moodTags = splitTags(item.mood);
  const fullTrack: FullTrackResult = {
    id: "audius:" + id,
    providerId: "audius",
    providerName: "Audius · trending",
    title,
    artist,
    durationMs: Math.max(0, Number(item.duration ?? 0)) * 1000,
    artworkUrl: safeUrl(item.artwork?.["480x480"] ?? item.artwork?.["1000x1000"]),
    sourceUrl: safeUrl(item.permalink) ?? "https://audius.co",
    streamUrl: "https://api.audius.co/v1/tracks/" + encodeURIComponent(id) + "/stream?app_name=OpenMusic",
    playbackKind: "audio",
    tags: [...new Set([...genre, ...tags, ...moodTags])],
    fullTrack: true,
  };

  return {
    id: fullTrack.id,
    title,
    artist,
    tags: [...new Set([...genre, ...tags, ...moodTags])],
    moods: moodFromText([item.mood, item.genre, item.tags].filter(Boolean).join(" ")),
    genres: genre,
    popularity: popularityOf(item),
    year: item.release_date ? Number(item.release_date.slice(0, 4)) || undefined : undefined,
    bpm: Number(item.bpm) > 40 ? Number(item.bpm) : undefined,
    artworkUrl: fullTrack.artworkUrl,
    fullTrack,
    sourceLabel: "Audius",
  };
}

function readCache(): LiveRadioTrack[] | null {
  if (memoryCache && Date.now() - memoryCache.at < CACHE_TTL_MS) return memoryCache.tracks;
  try {
    const raw = window.sessionStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { at: number; tracks: LiveRadioTrack[] };
    if (!parsed?.at || Date.now() - parsed.at > CACHE_TTL_MS || !Array.isArray(parsed.tracks)) return null;
    memoryCache = parsed;
    return parsed.tracks;
  } catch {
    return null;
  }
}

function writeCache(tracks: LiveRadioTrack[]): void {
  memoryCache = { at: Date.now(), tracks };
  try {
    window.sessionStorage.setItem(CACHE_KEY, JSON.stringify(memoryCache));
  } catch {
    // Session storage is optional.
  }
}

export function getCachedLiveRadioTracks(): LiveRadioTrack[] {
  return readCache() ?? [];
}

export async function fetchLiveRadioTracks(limit = 36): Promise<LiveRadioTrack[]> {
  const cached = readCache();
  if (cached?.length) return cached;
  if (inFlight) return inFlight;

  inFlight = (async () => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 8000);
    try {
      const url = new URL(AUDIUS_TRENDING);
      url.searchParams.set("limit", String(Math.min(50, Math.max(12, limit))));
      url.searchParams.set("app_name", "OpenMusic");
      const response = await fetch(url.toString(), {
        signal: controller.signal,
        headers: { Accept: "application/json" },
      });
      if (!response.ok) return [];
      const data = (await response.json()) as { data?: AudiusTrendingItem[] };
      const tracks = (data.data ?? [])
        .map(normalize)
        .filter((track): track is LiveRadioTrack => Boolean(track))
        .slice(0, limit);
      if (tracks.length) writeCache(tracks);
      return tracks;
    } catch {
      return readCache() ?? [];
    } finally {
      window.clearTimeout(timer);
      inFlight = null;
    }
  })();

  return inFlight;
}
