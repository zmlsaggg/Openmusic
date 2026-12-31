/**
 * Turning "a page on some catalogue" into sound inside OpenMusic.
 *
 * Catalogue search returns cards, not streams: their players forbid embedding
 * and direct files are not exposed. Instead of showing a dead panel, the track is
 * looked up once more across the providers that do hand out full-length audio
 * (Audius, Openverse, Internet Archive, ccMixter, Jamendo, connected servers,
 * YouTube when configured) and the best verified match is played by our player.
 *
 * The lookup is memoized: the wave resolves candidates ahead of the listener, so
 * the same artist/title must not be searched twice. Misses are cached briefly —
 * a catalogue page without audio should not cost a full provider round-trip
 * every time the wave passes it.
 */

import {
  filterAutoPlayableResults,
  findBestTrackMatchForQuery,
  searchFullTrackSources,
  type FullTrackResult,
  type ProviderSearchResult,
} from "./providers";

export type SourceResolution = {
  /** Verified playable stream, or null when the track exists only on its site. */
  track: FullTrackResult | null;
  /** Provider payload, so the player can fall back to another source mid-track. */
  results: ProviderSearchResult | null;
  /** `cache` means the outcome was reused, `network` means it was just resolved. */
  origin: "cache" | "network";
};

const HIT_TTL_MS = 15 * 60 * 1000;
const MISS_TTL_MS = 3 * 60 * 1000;
const MAX_ENTRIES = 240;

const cache = new Map<string, { at: number; entry: SourceResolution }>();
const inFlight = new Map<string, Promise<SourceResolution>>();

function cacheKey(artist: string, title: string): string {
  return (artist + "::" + title).toLocaleLowerCase().replace(/\s+/g, " ").trim();
}

function readCache(key: string): SourceResolution | null {
  const hit = cache.get(key);
  if (!hit) return null;
  const ttl = hit.entry.track ? HIT_TTL_MS : MISS_TTL_MS;
  if (Date.now() - hit.at > ttl) {
    cache.delete(key);
    return null;
  }
  return { ...hit.entry, origin: "cache" };
}

function writeCache(key: string, entry: SourceResolution): void {
  if (cache.size >= MAX_ENTRIES) {
    const oldest = [...cache.entries()].sort((first, second) => first[1].at - second[1].at)[0];
    if (oldest) cache.delete(oldest[0]);
  }
  cache.set(key, { at: Date.now(), entry });
}

/** Did the player already learn that this track has no playable stream? */
export function hasResolvedPlayableSource(artist: string, title: string): boolean {
  return Boolean(readCache(cacheKey(artist, title))?.track);
}

export async function resolvePlayableSource(
  artist: string,
  title: string,
  options: { signal?: AbortSignal; force?: boolean } = {},
): Promise<SourceResolution> {
  const key = cacheKey(artist, title);
  const term = (artist + " " + title).trim();

  if (!term || term.length < 3) {
    return { track: null, results: null, origin: "cache" };
  }

  if (!options.force) {
    const cached = readCache(key);
    if (cached) return cached;
    const pending = inFlight.get(key);
    if (pending) return pending;
  }

  const promise = (async (): Promise<SourceResolution> => {
    try {
      const results = await searchFullTrackSources(term, options.signal);
      const playable = filterAutoPlayableResults(results.tracks);
      const match = findBestTrackMatchForQuery(term, playable);
      const entry: SourceResolution = { track: match, results, origin: "network" };
      if (!options.signal?.aborted) writeCache(key, entry);
      return entry;
    } catch {
      // A provider outage is not a verdict: do not cache it as "unavailable".
      return { track: null, results: null, origin: "network" };
    } finally {
      inFlight.delete(key);
    }
  })();

  inFlight.set(key, promise);
  return promise;
}
