/**
 * Turning "a page on some catalogue" into sound inside OpenMusic — fast.
 *
 * Two sweeps run at the same time:
 *   1. the audio providers (Audius, Openverse, Internet Archive, ccMixter,
 *      Jamendo, connected servers, YouTube when configured);
 *   2. the catalogue network — every enabled site is searched and its markup
 *      parsed for a publicly declared audio file;
 *   3. the track pages that a catalogue only links to, read for the file their
 *      own player uses (verified against the requested artist and title).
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
import { streamCatalogNetwork } from "./catalog/CatalogNetworkSearch";
import type { CatalogAggregatorService } from "./catalog/CatalogAggregatorService";
import { markAudioDead, probeAudioUrl } from "./playability";
import { fetchCatalogPage } from "./catalog/catalogPage";
import { pagePlainText } from "./catalog/declaredAudio";
import { filesFromTrackPage } from "./catalog/pageMedia";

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
/** A miss is only remembered briefly: the next tap should really try again. */
const MISS_TTL_MS = 45 * 1000;
const MAX_ENTRIES = 200;
/** Catalogue cards are site-ranked, so a slightly softer score is fine there. */
const CATALOG_MATCH_THRESHOLD = 0.62;
const PROVIDER_MATCH_THRESHOLD = 0.74;
const PROBE_BATCH = 6;
/**
 * How long an embed-only queue waits for a real audio file. Catalogue search
 * takes a few round trips; an MP3 in our own player is preferred over a YouTube
 * embed, but only by a moment — never longer than this.
 */
const EMBED_GRACE_MS = 1200;
const MAX_PROBES = 16;
/**
 * A declared file on one of the catalogue sites is what the listener actually
 * asked for, so a generic provider stream that verifies first waits briefly for
 * a site to answer instead of taking the track over immediately.
 */
const CATALOG_PREFERENCE_MS = 1400;
const MAX_POOL = 24;
/** Track pages worth opening per query; the top matches only. */
const MAX_PAGE_CANDIDATES = 6;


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

function foldText(value: string): string {
  return value
    .toLocaleLowerCase()
    .replace(/ё/g, "е")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * A track page must look like the requested track before its file is used: the
 * search result that linked here may be a cover, a remix or unrelated noise.
 */
function pageMatchesRequest(pageText: string, artist: string, title: string): boolean {
  const haystack = foldText(pageText);
  const titleTokens = foldText(title).split(" ").filter((token) => token.length > 1);
  if (!titleTokens.length) return false;
  if (titleTokens.some((token) => !haystack.includes(token))) return false;

  const artistTokens = foldText(artist).split(" ").filter((token) => token.length > 1);
  if (!artistTokens.length) return true;
  const hits = artistTokens.filter((token) => haystack.includes(token)).length;
  return hits / artistTokens.length >= 0.6;
}

type Candidate = {
  track: FullTrackResult;
  /**
   * Lower is better: 0 = file published by a catalogue site we were asked to
   * search, 0.5 = generic provider stream, 1.5+ = embed that always plays.
   */
  priority: number;
  needsProbe: boolean;
  /** True when the file came out of the catalogue network, not a provider API. */
  fromCatalog: boolean;
};

function isEmbed(track: FullTrackResult): boolean {
  return track.playbackKind === "youtube" || track.playbackKind === "soundcloud";
}

function describeCandidate(
  track: FullTrackResult,
  priority: number,
  fromCatalog = false,
): Candidate | null {
  if (!track.streamUrl && !track.youtubeVideoId) return null;
  if (isEmbed(track)) {
    if (track.playbackKind === "youtube" && !track.youtubeVideoId) return null;
    return { track, priority: priority + 1, needsProbe: false, fromCatalog: false };
  }
  if (!/^https?:/i.test(track.streamUrl ?? "")) return null;
  return { track, priority, needsProbe: true, fromCatalog };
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
    /** Catalogue sweep (plus the page reads it spawns) is still running. */
    let openCatalogSweeps = 0;
    let openedPages = 0;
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
            .map((track) => describeCandidate(track, isEmbed(track) ? 1.5 : 0.5))
            .filter((candidate): candidate is Candidate => Boolean(candidate)),
        );
      })
      .catch(() => undefined)
      .finally(() => {
        openSweeps -= 1;
        notify();
      });

    const sweepTrackPages = async (pages: FullTrackResult[]): Promise<void> => {
      const perPage = await Promise.all(
        pages.map(async (track): Promise<FullTrackResult[]> => {
          const pageUrl = track.sourceUrl || track.streamUrl;
          if (!pageUrl) return [];
          const page = await fetchCatalogPage(pageUrl, options.signal);
          if (!page) return [];
          // The page must be about the requested track before its files are used.
          if (!pageMatchesRequest(pagePlainText(page.html), artist, title)) return [];
          const files = await filesFromTrackPage(page.html, page.pageUrl, options.signal);
          return files.map((file, index) => ({
            ...track,
            id: track.id + ":file:" + index,
            providerName: track.providerName.replace("оригинальный плеер", "прямой поток"),
            streamUrl: file,
            playbackKind: "audio" as const,
            sourceUrl: page.pageUrl,
            tags: [...track.tags, "catalog-page"],
          }));
        }),
      );
      push(
        perPage
          .flat()
          .map((track) => describeCandidate(track, 0, true))
          .filter((candidate): candidate is Candidate => Boolean(candidate)),
      );
    };

    /**
     * Catalogue candidates arrive site by site. Each site that answers pushes
     * its own files into the queue immediately, so a declared MP3 can start
     * playing while the slower sites in the list are still being fetched. Only
     * the first page-linked card per site is opened, so the network is not
     * hammered for a list of dead pages.
     */
    const sweepCatalogues = options.aggregator
      ? streamCatalogNetwork(
          term,
          options.aggregator,
          (tracks) => {
            const matched = tracks.filter(
              (track) => scoreTrackMatch(term, track) >= CATALOG_MATCH_THRESHOLD,
            );
            if (!matched.length) return;

            const audio = matched.filter((track) => (track.playbackKind ?? "audio") !== "site");
            catalogCandidates += audio.length;
            push(
              audio
                .map((track) => describeCandidate(track, isEmbed(track) ? 1.4 : 0.05, true))
                .filter((candidate): candidate is Candidate => Boolean(candidate)),
            );

            // Cards that only link to a track page: read the page and take the
            // file its own player publishes.
            const pages = matched
              .filter((track) => track.playbackKind === "site")
              .slice(0, 2);
            if (!pages.length || openedPages >= MAX_PAGE_CANDIDATES) return;
            openedPages += pages.length;
            openCatalogSweeps += 1;
            openSweeps += 1;
            void sweepTrackPages(pages).finally(() => {
              openSweeps -= 1;
              openCatalogSweeps -= 1;
              notify();
            });
          },
          options.signal,
          options.catalogSourceIds,
        )
        .catch(() => undefined)
        .finally(() => {
          openCatalogSweeps -= 1;
          openSweeps -= 1;
          notify();
        })
      : null;
    if (sweepCatalogues) openCatalogSweeps += 1;

    void sweepProviders;
    void sweepCatalogues;

    let probed = 0;
    const triedStreams = new Set<string>();
    /** A verified provider stream that is waiting for the catalogues to answer. */
    let heldTrack: FullTrackResult | null = null;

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

      // Only embeds are ready while the catalogue sweep is still running: give a
      // declared audio file a moment to arrive before starting the embed.
      if (queue.length > 0 && !queue.some((candidate) => !isEmbed(candidate.track)) && openSweeps > 0) {
        const remaining = EMBED_GRACE_MS - (Date.now() - startedAt);
        if (remaining > 0) {
          await new Promise<void>((resolve) => {
            let timer = 0;
            const finish = () => {
              window.clearTimeout(timer);
              if (wakeConsumer === finish) wakeConsumer = null;
              resolve();
            };
            wakeConsumer = finish;
            timer = window.setTimeout(finish, remaining);
          });
          continue;
        }
      }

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
        // A provider stream is already verified: wait for the catalogues only
        // until the preference window closes, then settle for that stream.
        const graceLeft = heldTrack ? CATALOG_PREFERENCE_MS - (Date.now() - startedAt) : 0;
        if (heldTrack && graceLeft <= 0) break;
        if (openSweeps === 0) break;
        await new Promise<void>((resolve) => {
          let timer = 0;
          const finish = () => {
            window.clearTimeout(timer);
            if (wakeConsumer === finish) wakeConsumer = null;
            resolve();
          };
          wakeConsumer = finish;
          if (graceLeft > 0) timer = window.setTimeout(finish, graceLeft);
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
        if (winner.candidate.fromCatalog) {
          const resolution = buildResolution(winner.candidate.track);
          writeCache(key, resolution);
          return resolution;
        }

        // A generic provider stream won the race. Catalogues were explicitly
        // asked for, so give them a moment before settling for the provider.
        const elapsed = Date.now() - startedAt;
        if (openCatalogSweeps > 0 && elapsed < CATALOG_PREFERENCE_MS) {
          heldTrack = heldTrack ?? winner.candidate.track;
          continue;
        }

        const resolution = buildResolution(heldTrack ?? winner.candidate.track);
        writeCache(key, resolution);
        return resolution;
      }
    }

    const resolution = buildResolution(heldTrack);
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
