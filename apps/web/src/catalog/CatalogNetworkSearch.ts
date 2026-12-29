import type { CatalogAggregatorService } from "./CatalogAggregatorService";
import type { ImportedTrack } from "./types";
import type { FullTrackResult } from "../providers";

const SEARCHABLE_SOURCE_IDS = [
  "mp3party", "vipmuz-net", "vipmuzic", "muzsky",
  "muzfrog", "muzbab", "mp3teka", "soundtivo", "audset", "tunemir", "hitmo", "muzfine", "zzz-fm", "zunor",
];

export type CatalogNetworkSearchResult = {
  tracks: FullTrackResult[];
  failures: Array<{ providerId: "catalog-site"; message: string }>;
};

export async function searchCatalogNetwork(
  query: string,
  aggregator: CatalogAggregatorService,
  signal?: AbortSignal,
): Promise<CatalogNetworkSearchResult> {
  const normalized = query.trim();
  if (normalized.length < 2) return { tracks: [], failures: [] };

  const settled = await Promise.allSettled(SEARCHABLE_SOURCE_IDS.map(async (sourceId) => {
    const url = new URL("/api/catalog-search", window.location.origin);
    url.searchParams.set("source", sourceId);
    url.searchParams.set("q", normalized);
    const response = await fetch(url, {
      method: "GET",
      signal,
      credentials: "same-origin",
      cache: "no-store",
      headers: { Accept: "application/json" },
    });
    if (response.status === 404) return { sourceId, tracks: [] as ImportedTrack[], skipped: true };
    const payload = await response.json() as { sourceId?: string; pageUrl?: string; html?: string; error?: string };
    if (!response.ok || !payload.html || !payload.pageUrl) {
      throw new Error(sourceId + ": " + (payload.error || "не удалось выполнить поиск"));
    }
    const collection = await aggregator.importFrom(sourceId, {
      kind: "html",
      value: payload.html,
      sourceUrl: payload.pageUrl,
      fileName: sourceId + "-search.html",
    }, { signal });
    return { sourceId, tracks: collection.tracks, skipped: false };
  }));

  const tracks: FullTrackResult[] = [];
  const failures: CatalogNetworkSearchResult["failures"] = [];
  let endpointMissing = false;
  settled.forEach((result, index) => {
    if (result.status === "fulfilled") {
      if (result.value.skipped) endpointMissing = true;
      for (const track of result.value.tracks.slice(0, 8)) {
        const source = track.sources.find((item) => item.platform === "mp3-archive");
        if (!source) continue;
        tracks.push({
          id: track.id + ":" + result.value.sourceId,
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
        });
      }
    } else if (!signal?.aborted) {
      failures.push({
        providerId: "catalog-site",
        message: result.reason instanceof Error ? result.reason.message : SEARCHABLE_SOURCE_IDS[index] + ": ошибка поиска",
      });
    }
  });
  if (endpointMissing && !tracks.length && !failures.length) {
    failures.push({ providerId: "catalog-site", message: "Каталожный API не установлен в текущем хостинге; доступен импорт публичной страницы или HTML." });
  }
  return { tracks, failures };
}
