/**
 * Turning "a page on some catalogue" into sound inside OpenMusic — fast.
 *
 * Two sweeps run at the same time:
 *   1. the audio providers (Audius, Openverse, Internet Archive, ccMixter,
 *      Jamendo, connected servers, YouTube when configured);
 *   2. the catalogue network — every enabled site is searched and its markup
 *      parsed for a publicly declared audio file.
 *
 * Candidates are matched, verified with a muted metadata probe and the first one
 * that actually opens is returned immediately. The listener never waits for the
 * slowest source: the wave gets its track as soon as anything verifies.
 *
 * Only URLs that a page publishes itself are used. Nothing is guessed,
 * decrypted, or fetched from behind an auth wall or a bot check.
 */

import {
  filterAutoPlayableResults,
  searchFullTrackSources,
  type FullTrackResult,
  type ProviderSearchResult,
} from "./providers";
import { scoreTrackMatch } from "./catalog/trackMatching";
import { searchCatalogNetwork } from "./catalog/CatalogNetworkSearch";
import type { CatalogAggregatorService } from "./catalog/CatalogAggregatorService";
import { markAudioDead, probeAudioUrl } from "./playability";

export type ResolveOptions = {
  signal?: AbortSignal;
  /** Enables the catalogue sweep; without it only providers are searched. */
  aggregator?: CatalogAggregatorService;
  /** Enabled catalogue ids; defaults to the built-in default set. */
  catalogSourceIds?: string[];
  /** Bypass the memoized outcome. */
  force?: boolean;
};

export type SourceResolution = {
  /** Verified playable stream, or null when the track exists only on its site. */
  track: FullTrackResult | null;
  /** Everything that matched, so the player can swap sources mid-track. */
  results: ProviderSearchResult | null;
  origin: "cache" | "network";
  stats: {
    catalogCandidates: number;
    providerCandidates: number;
    probed: number;
    elapsedMs: number;
  };
};

const HIT_TTL_MS = 20 * 60 * 1000;
const MISS_TTL_MS = 3 * 60 * 1000;
const MAX_ENTRIES = 200;
/** Catalogue cards are site-ranked, so a slightly softer score is fine there. */
const CATALOG_MATCH_THRESHOLD = 0.62;
const PROVIDER_MATCH_THRESHOLD = 0.74;
const PROBE_BATCH = 4;
const MAX_PROBES = 10;
const MAX_POOL = 24;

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

type Candidate = {
  track: FullTrackResult;
  /** Lower is better: 0 = file we can probe, 1 = embed that always plays. */
  priority: number;
  needsProbe: boolean;
};

function isEmbed(track: FullTrackResult): boolean {
  return track.playbackKind === "youtube" || track.playbackKind === "soundcloud";
}

function describeCandidate(track: FullTrackResult, priority: number): Candidate | null {
  if (!track.streamUrl && !track.youtubeVideoId) return null;
  if (isEmbed(track)) {
    if (track.playbackKind === "youtube" && !track.youtubeVideoId) return null;
    return { track, priority: priority + 1, needsProbe: false };
  }
  if (!/^https?:/i.test(track.streamUrl ?? "")) return null;
  return { track, priority, needsProbe: true };
}

function uniqueByStream(tracks: FullTrackResult[]): FullTrackResult[] {
  const seen = new Set<string>();
  const output: FullTrackResult[] = [];
  for (const track of tracks) {
    const key = (track.streamUrl || track.youtubeVideoId || track.id) + "::" + track.artist.toLocaleLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    output.push(track);
  }
  return output;
}

/**
 * Resolve a track into a playable stream.
 *
 * Returns as soon as one candidate is verified: the two sweeps feed a shared
 * queue and probing happens in small parallel batches.
 */
export async function resolvePlayableSource(
  artist: string,
  title: string,
  options: ResolveOptions = {},
): Promise<SourceResolution> {
  const startedAt = Date.now();
  const term = (artist + " " + title).trim();
  const key = cacheKey(artist, title);

  const empty: SourceResolution = {
    track: null,
    results: null,
    origin: "network",
    stats: { catalogCandidates: 0, providerCandidates: 0, probed: 0, elapsedMs: 0 },
  };

  if (!term || term.length < 3) return empty;

  if (!options.force) {
    const cached = readCache(key);
    if (cached) return cached;
    const pending = inFlight.get(key);
    if (pending) return pending;
  }

  const promise = (async (): Promise<SourceResolution> => {
    const queue: Candidate[] = [];
    const pool: FullTrackResult[] = [];
    let providerResults: ProviderSearchResult | null = null;
    let catalogCandidates = 0;
    let providerCandidates = 0;
    let openSweeps = 1 + (options.aggregator ? 1 : 0);
    let wakeConsumer: (() => void) | null = null;

    const notify = () => {
      const wake = wakeConsumer;
      wakeConsumer = null;
      wake?.();
    };

    const push = (candidates: Candidate[]) => {
      for (const candidate of candidates) {
        queue.push(candidate);
        pool.push(candidate.track);
      }
      queue.sort((first, second) => first.priority - second.priority);
      notify();
    };

    const sweepProviders = searchFullTrackSources(term, options.signal)
      .then((results) => {
        providerResults = results;
        const playable = filterAutoPlayableResults(results.tracks);
        const matched = playable.filter(
          (track) => scoreTrackMatch(term, track) >= PROVIDER_MATCH_THRESHOLD,
        );
        providerCandidates = matched.length;
        push(
          matched
            .map((track) => describeCandidate(track, isEmbed(track) ? 1 : 0))
            .filter((candidate): candidate is Candidate => Boolean(candidate)),
        );
      })
      .catch(() => undefined)
      .finally(() => {
        openSweeps -= 1;
        notify();
      });

    const sweepCatalogues = options.aggregator
      ? searchCatalogNetwork(
          term,
          options.aggregator,
          options.signal,
          options.catalogSourceIds,
        )
        .then((result) => {
          const matched = result.tracks
            .filter((track) => (track.playbackKind ?? "audio") !== "site")
            .filter((track) => scoreTrackMatch(term, track) >= CATALOG_MATCH_THRESHOLD)
            .sort((first, second) => scoreTrackMatch(term, second) - scoreTrackMatch(term, first));
          catalogCandidates = matched.length;
          push(
            matched
              .map((track) => describeCandidate(track, isEmbed(track) ? 1 : 0))
              .filter((candidate): candidate is Candidate => Boolean(candidate)),
          );
        })
        .catch(() => undefined)
        .finally(() => {
          openSweeps -= 1;
          notify();
        })
      : null;

    void sweepProviders;
    void sweepCatalogues;

    let probed = 0;
    const triedStreams = new Set<string>();

    const buildResolution = (track: FullTrackResult | null): SourceResolution => {
      const tracks = uniqueByStream(pool).slice(0, MAX_POOL);
      const results: ProviderSearchResult | null = providerResults
        ? { ...providerResults, tracks: uniqueByStream([...tracks, ...providerResults.tracks]).slice(0, MAX_POOL) }
        : { tracks, failures: [] };
      return {
        track,
        results,
        origin: "network",
        stats: { catalogCandidates, providerCandidates, probed, elapsedMs: Date.now() - startedAt },
      };
    };

    while (true) {
      if (options.signal?.aborted) break;

      // Take a batch of the best remaining candidates.
      const batch: Candidate[] = [];
      while (batch.length < PROBE_BATCH && queue.length) {
        const candidate = queue.shift();
        if (!candidate) break;
        const streamKey = candidate.track.streamUrl || candidate.track.youtubeVideoId || candidate.track.id;
        if (triedStreams.has(streamKey)) continue;
        triedStreams.add(streamKey);
        batch.push(candidate);
      }

      if (!batch.length) {
        if (openSweeps === 0) break;
        await new Promise<void>((resolve) => {
          wakeConsumer = resolve;
        });
        continue;
      }

      const verdicts = await Promise.all(
        batch.map(async (candidate) => {
          if (!candidate.needsProbe) return { candidate, ok: true };
          if (probed >= MAX_PROBES) return { candidate, ok: false };
          probed += 1;
          const status = await probeAudioUrl(candidate.track.streamUrl);
          if (status === "dead") markAudioDead(candidate.track.streamUrl);
          // "unknown" is a timeout, not a verdict: keep it as a last resort.
          return { candidate, ok: status !== "dead", unsure: status === "unknown" };
        }),
      );

      const winner = verdicts.find((verdict) => verdict.ok && !verdict.unsure) ??
        verdicts.find((verdict) => verdict.ok);
      if (winner) {
        const resolution = buildResolution(winner.candidate.track);
        writeCache(key, resolution);
        return resolution;
      }
    }

    const resolution = buildResolution(null);
    writeCache(key, resolution);
    return resolution;
  })().finally(() => {
    inFlight.delete(key);
  });

  inFlight.set(key, promise);
  return promise;
}

/** Cached knowledge that this track has a playable stream. */
export function hasResolvedPlayableSource(artist: string, title: string): boolean {
  return Boolean(readCache(cacheKey(artist, title))?.track);
}

/** Prefetch a candidate while another track plays. */
export function prefetchPlayableSource(
  artist: string,
  title: string,
  options: ResolveOptions = {},
): void {
  const cached = readCache(cacheKey(artist, title));
  if (cached) return;
  void resolvePlayableSource(artist, title, options).catch(() => undefined);
}
