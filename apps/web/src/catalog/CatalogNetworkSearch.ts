import type { CatalogAggregatorService } from "./CatalogAggregatorService";
import type { ImportedTrack } from "./types";
import type { FullTrackResult } from "../providers";
import { scoreTrackMatch } from "./trackMatching";

const SEARCH_TIERS = [
  // The sources explicitly requested by the project owner are checked first.
  ["mp3party", "vipmuz-net", "vipmuzic", "muzsky"],
  // Broader catalogs are fallback-only, not part of every normal search.
  ["muzfrog", "muzbab", "mp3teka", "soundtivo", "audset"],
  ["tunemir", "hitmo", "muzfine", "zzz-fm", "zunor"],
] as const;

export type CatalogNetworkSearchResult = {
  tracks: FullTrackResult[];
  failures: Array<{ providerId: "catalog-site"; message: string }>;
};

type ParsedSourceResult = {
  sourceId: string;
  tracks: ImportedTrack[];
  skipped: boolean;
};

async function searchOneCatalog(
  sourceId: string,
  query: string,
  aggregator: CatalogAggregatorService,
  signal?: AbortSignal,
): Promise<ParsedSourceResult> {
  const url = new URL("/api/catalog-search", window.location.origin);
  url.searchParams.set("source", sourceId);
  url.searchParams.set("q", query);

  const response = await fetch(url, {
    method: "GET",
    signal,
    credentials: "same-origin",
    // The endpoint returns private, short-lived responses. Let the browser reuse
    // the same query during quick back-and-forth navigation instead of forcing no-store.
    cache: "default",
    headers: { Accept: "application/json" },
  });

  if (response.status === 404) return { sourceId, tracks: [], skipped: true };
  const payload = await response.json() as {
    sourceId?: string;
    pageUrl?: string;
    html?: string;
    error?: string;
  };
  if (!response.ok || !payload.html || !payload.pageUrl) {
    throw new Error(sourceId + ": " + (payload.error || "не удалось выполнить поиск"));
  }

  const collection = await aggregator.importFrom(sourceId, {
    kind: "html",
    value: payload.html,
    sourceUrl: payload.pageUrl,
    fileName: sourceId + "-search.html",
  }, { signal, skipValidation: true });

  return { sourceId, tracks: collection.tracks, skipped: false };
}

function toFullTrack(track: ImportedTrack, sourceId: string): FullTrackResult | null {
  const source = track.sources.find((item) => item.platform === "mp3-archive");
  if (!source) return null;

  return {
    id: track.id + ":" + sourceId,
    providerId: "catalog-site",
    providerName: source.label + " · оригинальный плеер",
    title: track.title,
    artist: track.artist,
    album: track.album,
    durationMs: track.durationMs ?? 0,
    artworkUrl: track.artworkUrl,
    sourceUrl: source.url,
    streamUrl: source.url,
    playbackKind: "site",
    tags: [],
    fullTrack: true,
  };
}

export async function searchCatalogNetwork(
  query: string,
  aggregator: CatalogAggregatorService,
  signal?: AbortSignal,
): Promise<CatalogNetworkSearchResult> {
  const normalized = query.trim();
  if (normalized.length < 2 || signal?.aborted) return { tracks: [], failures: [] };

  const ranked = new Map<string, { track: FullTrackResult; score: number }>();
  const failures: CatalogNetworkSearchResult["failures"] = [];
  let endpointMissing = false;

  for (const tier of SEARCH_TIERS) {
    if (signal?.aborted) break;

    const settled = await Promise.allSettled(
      tier.map((sourceId) => searchOneCatalog(sourceId, normalized, aggregator, signal)),
    );

    settled.forEach((result, index) => {
      const sourceId = tier[index];
      if (result.status === "rejected") {
        if (!signal?.aborted) {
          failures.push({
            providerId: "catalog-site",
            message: result.reason instanceof Error
              ? result.reason.message
              : sourceId + ": ошибка поиска",
          });
        }
        return;
      }

      endpointMissing ||= result.value.skipped;
      for (const imported of result.value.tracks.slice(0, 12)) {
        const track = toFullTrack(imported, sourceId);
        if (!track) continue;
        const score = scoreTrackMatch(normalized, track);
        // Keep plausible results visible for manual choice, but auto-play uses
        // the stricter shared 0.84 confidence threshold.
        if (score < 0.58) continue;
        const key = track.title.toLocaleLowerCase() + "::" + track.artist.toLocaleLowerCase();
        const previous = ranked.get(key);
        if (!previous || score > previous.score) ranked.set(key, { track, score });
      }
    });

    // A confident match from the preferred tier is enough. Do not interrogate
    // every remaining catalog after a good result has already been found.
    if ([...ranked.values()].some((item) => item.score >= 0.84)) break;
  }

  const tracks = [...ranked.values()]
    .sort((first, second) => second.score - first.score)
    .slice(0, 24)
    .map((item) => item.track);

  if (endpointMissing && !tracks.length && !failures.length) {
    failures.push({
      providerId: "catalog-site",
      message: "Каталожный API не установлен в текущем хостинге; доступен импорт публичной страницы или HTML.",
    });
  }

  return { tracks, failures };
}
