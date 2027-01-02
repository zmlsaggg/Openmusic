import { invoke, isTauri } from "@tauri-apps/api/core";
import type { CatalogAggregatorService } from "./CatalogAggregatorService";
import type { ImportedTrack } from "./types";
import type { FullTrackResult } from "../providers";
import { scoreTrackMatch } from "./trackMatching";
import { getCatalogAdapter, probeCatalogAudio } from "./siteAdapters";

export type CatalogSearchSource = {
  id: string;
  name: string;
  host: string;
  verified: boolean;
  defaultEnabled: boolean;
};

export const CATALOG_SEARCH_SOURCES: CatalogSearchSource[] = [
  { id: "mp3party", name: "MP3Party", host: "mp3party.net", verified: true, defaultEnabled: true },
  { id: "vipmuz-net", name: "VipMuz", host: "vipmuz.net", verified: true, defaultEnabled: true },
  { id: "vipmuzic", name: "VipMuzic", host: "vipmuzic.ru", verified: true, defaultEnabled: true },
  { id: "muzsky", name: "MuzSky", host: "muzsky.net", verified: true, defaultEnabled: true },
  { id: "muzfrog", name: "Muzfrog", host: "muzfrog.com", verified: false, defaultEnabled: true },
  { id: "muzbab", name: "Muzbab", host: "muzbab.net", verified: false, defaultEnabled: true },
  { id: "mp3teka", name: "MP3teka", host: "mp3teka.com", verified: false, defaultEnabled: true },
  { id: "soundtivo", name: "Soundtivo", host: "soundtivo.com", verified: false, defaultEnabled: true },
  { id: "audset", name: "Audset", host: "audset.ru", verified: false, defaultEnabled: true },
  { id: "tunemir", name: "TuneMir", host: "tunemir.com", verified: false, defaultEnabled: true },
  { id: "hitmo", name: "Hitmo", host: "hitmo.club", verified: false, defaultEnabled: true },
  { id: "hitmo-net", name: "Hitmo (music)", host: "music.hitmo.net", verified: false, defaultEnabled: true },
  { id: "muzfine", name: "MuzFine", host: "muzfine.net", verified: false, defaultEnabled: true },
  { id: "zzz-fm", name: "zzz.FM", host: "zzz.fm", verified: false, defaultEnabled: true },
  { id: "zunor", name: "Zunor", host: "zunor.net", verified: false, defaultEnabled: true },
  { id: "musify-club", name: "Musify", host: "musify.club", verified: true, defaultEnabled: true },
  { id: "mp3uk", name: "MP3UK", host: "mp3uk.net", verified: true, defaultEnabled: true },
  { id: "mp3uk-platina", name: "MP3UK Platina", host: "platina.mp3uk.net", verified: false, defaultEnabled: true },
  { id: "muzze", name: "Muzze", host: "muzze.net", verified: true, defaultEnabled: true },
  { id: "mp3phoenix", name: "MP3Phoenix", host: "mp3phoenix.net", verified: true, defaultEnabled: true },
  { id: "vol-az", name: "Vol.az", host: "vol.az", verified: true, defaultEnabled: true },
  { id: "muzokey", name: "Muzokey", host: "muzokey.net", verified: true, defaultEnabled: true },
  { id: "mp3-pm", name: "MP3.pm", host: "mp3.pm", verified: true, defaultEnabled: true },
  { id: "muzub", name: "Muzub", host: "muzub.net", verified: true, defaultEnabled: true },

  { id: "zvyki", name: "Zvyki", host: "zvyki.com", verified: false, defaultEnabled: true },
  { id: "soundloud", name: "SoundLoud", host: "soundloud.net", verified: false, defaultEnabled: true },
  { id: "muzpops", name: "MuzPops", host: "muzpops.net", verified: false, defaultEnabled: true },
  { id: "muz-top", name: "MUZ-TOP", host: "muz-top.me", verified: false, defaultEnabled: true },
  { id: "trekua", name: "TreKua", host: "trekua.com", verified: false, defaultEnabled: true },
  { id: "muz-moscow", name: "MUZ.MOSCOW", host: "muz.moscow", verified: false, defaultEnabled: true },
  { id: "minatrix", name: "Minatrix", host: "minatrix.fm", verified: false, defaultEnabled: true },
  { id: "ezov", name: "EZOV", host: "ezov.net", verified: false, defaultEnabled: true },
  { id: "muzreload", name: "MuzReload", host: "muzreload.com", verified: false, defaultEnabled: true },
  { id: "rivrox", name: "Rivrox", host: "rivrox.com", verified: false, defaultEnabled: true },
  { id: "mixfolder", name: "Mixfolder", host: "mixfolder.com", verified: false, defaultEnabled: true },
  { id: "showbiza", name: "Showbiza", host: "showbiza.com", verified: false, defaultEnabled: true },
  { id: "audiomack", name: "Audiomack", host: "audiomack.com", verified: false, defaultEnabled: true },
  { id: "hearthis", name: "HearThis", host: "hearthis.at", verified: false, defaultEnabled: true },
  { id: "mixcloud", name: "Mixcloud", host: "mixcloud.com", verified: false, defaultEnabled: true },
  { id: "hasenchat", name: "HasenChat Music", host: "hasenchat.com", verified: false, defaultEnabled: true },
  { id: "the-wave", name: "THE WAVE", host: "thewave-music.com", verified: false, defaultEnabled: true },
  { id: "dogmazic", name: "Dogmazic", host: "dogmazic.net", verified: false, defaultEnabled: true },

  { id: "izvuch", name: "i.Zvuch", host: "i.zvuch.com", verified: false, defaultEnabled: true },
  { id: "muzmos", name: "Muzmos", host: "muzmos.org", verified: false, defaultEnabled: true },
  { id: "muzofond-fm", name: "Muzofond", host: "muzofond.fm", verified: false, defaultEnabled: true },
  { id: "vkmusic", name: "VKMusic", host: "vkmusic.me", verified: false, defaultEnabled: true },
  { id: "mp3kino", name: "MP3Kino", host: "mp3kino.net", verified: false, defaultEnabled: true },
  { id: "mp3ru", name: "MP3.ru", host: "mp3.ru", verified: false, defaultEnabled: true },
  { id: "vip-music", name: "Vip-music", host: "vip-music.net", verified: false, defaultEnabled: true },
  { id: "top-hit-ua", name: "Top-hit.org.ua", host: "top-hit.org.ua", verified: false, defaultEnabled: true },
  { id: "allmp3", name: "Allmp3", host: "allmp3.in", verified: false, defaultEnabled: true },
  { id: "mp3mag", name: "MP3mag", host: "mp3mag.net", verified: false, defaultEnabled: true },
  { id: "free-music-ws", name: "Free-music.ws", host: "free-music.ws", verified: false, defaultEnabled: true },
  { id: "mp3park", name: "MP3Park", host: "mp3park.net", verified: false, defaultEnabled: true },
  { id: "music-fc", name: "Music-fc", host: "music-fc.ru", verified: false, defaultEnabled: true },
  { id: "lyrics-pesni", name: "Lyrics-pesni (artist subdomains)", host: "lyrics-pesni.com", verified: false, defaultEnabled: true },
  { id: "drivemusic", name: "DriveMusic", host: "drivemusic.club", verified: false, defaultEnabled: true },
];

export const DEFAULT_ENABLED_CATALOG_SOURCE_IDS = CATALOG_SEARCH_SOURCES
  .filter((source) => source.defaultEnabled)
  .map((source) => source.id);

export type CatalogNetworkSearchResult = {
  tracks: FullTrackResult[];
  failures: Array<{ providerId: "catalog-site"; message: string }>;
};

export type ParsedSourceResult = {
  sourceId: string;
  tracks: ImportedTrack[];
  skipped: boolean;
  /** Set when the source answered but could not produce any sound. */
  silent?: boolean;
  reason?: string;
};

type CatalogPayload = {
  sourceId?: string;
  pageUrl?: string;
  html?: string;
  error?: string;
};

export async function searchOneCatalog(
  sourceId: string,
  query: string,
  aggregator: CatalogAggregatorService,
  signal?: AbortSignal,
): Promise<ParsedSourceResult> {
  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");

  let payload: CatalogPayload;
  if (isTauri()) {
    payload = await invoke<CatalogPayload>("search_catalog", { sourceId, query });
  } else {
    const url = new URL("/api/catalog-search", window.location.origin);
    url.searchParams.set("source", sourceId);
    url.searchParams.set("q", query);

    const response = await fetch(url, {
      method: "GET",
      signal,
      credentials: "same-origin",
      cache: "default",
      headers: { Accept: "application/json" },
    });

    if (response.status === 404) return { sourceId, tracks: [], skipped: true };
    const contentType = response.headers.get("content-type") ?? "";
    if (!contentType.toLowerCase().includes("application/json")) {
      const body = (await response.text()).slice(0, 100).trim();
      throw new Error(body.startsWith("<") || /<!doctype|<html/i.test(body)
        ? "Каталожный API не развернут на этом адресе."
        : "Каталожный API вернул неожиданный формат ответа.");
    }
    payload = await response.json() as CatalogPayload;
    if (!response.ok) throw new Error(payload.error || "Каталожный источник недоступен.");
  }

  if (!payload.html || !payload.pageUrl) {
    if (payload.error) throw new Error(payload.error);
    return { sourceId, tracks: [], skipped: true };
  }

  const collection = await aggregator.importFrom(sourceId, {
    kind: "html",
    value: payload.html,
    sourceUrl: payload.pageUrl,
    fileName: sourceId + "-search.html",
  }, { signal, skipValidation: true });

  // Per-site audio check: a page that parsed into cards but exposes no player,
  // no media links and no licensed file would only produce silent tracks.
  // Exception: pages that link to their own track pages. Those files are read one
  // hop later (see `resolvePlayableSource`), so the search result is only a link
  // until then — but it is a real path to sound, not a dead end.
  const adapter = getCatalogAdapter(
    sourceId,
    safeHost(payload.pageUrl),
    sourceId,
  );
  const licensedAudioCount = collection.tracks.filter((track) =>
    track.sources.some((source) => Boolean(source.mediaUrl)),
  ).length;
  const probe = probeCatalogAudio(payload.html, adapter, licensedAudioCount);
  if (!probe.playable && !hasTrackPageLinks(collection.tracks)) {
    return { sourceId, tracks: [], skipped: false, silent: true, reason: probe.reason };
  }

  return {
    sourceId,
    tracks: withQueryArtist(collection.tracks, query),
    skipped: false,
  };
}

const TRACK_PAGE_PATH = /\/(song|songs|track|tracks|music|mp3|audio|download|downloads|files|skachat)\//i;

/** Does any parsed card point at a track page on its own site? */
function hasTrackPageLinks(tracks: ImportedTrack[]): boolean {
  return tracks.some((track) =>
    track.sources.some(
      (source) => Boolean(source.url && /^https?:\/\//i.test(source.url) && TRACK_PAGE_PATH.test(source.url)),
    ),
  );
}

/**
 * A results row that lists only "505" already matched the site's own search for
 * "Arctic Monkeys 505", so the performer that is missing from the markup can be
 * taken from the query instead of dropping the row.
 */
function withQueryArtist(tracks: ImportedTrack[], query: string): ImportedTrack[] {
  const lowered = query.toLocaleLowerCase();
  return tracks.map((track) => {
    if (track.artist.trim()) return track;
    const titleLowered = track.title.toLocaleLowerCase();
    const index = lowered.indexOf(titleLowered);
    if (index < 0) return track;
    const rest = (query.slice(0, index) + " " + query.slice(index + track.title.length))
      .replace(/\s+/g, " ")
      .replace(/^[\s\-–—|,·]+|[\s\-–—|,·]+$/g, "")
      .trim();
    if (!rest || rest.length > 90) return track;
    return { ...track, artist: rest };
  });
}

function safeHost(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return "unknown";
  }
}

function toFullTrack(track: ImportedTrack, sourceId: string): FullTrackResult | null {
  // A licensed direct file plays in the player; everything else keeps the
  // original site player as an embed.
  const licensed = track.sources.find((item) => item.mediaUrl && /^https?:\/\//i.test(item.mediaUrl));
  if (licensed?.mediaUrl) {
    return {
      id: track.id + ":" + sourceId,
      providerId: "catalog-site",
      providerName: licensed.label + " · прямой поток",
      title: track.title,
      artist: track.artist,
      album: track.album,
      durationMs: track.durationMs ?? 0,
      artworkUrl: track.artworkUrl,
      sourceUrl: licensed.url,
      streamUrl: licensed.mediaUrl,
      playbackKind: "audio",
      licenseUrl: licensed.licenseUrl,
      tags: [],
      fullTrack: true,
    };
  }

  const source = track.sources.find((item) => item.platform === "mp3-archive" && item.url);
  if (!source || !/^https?:\/\//i.test(source.url)) return null;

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

async function settleWithConcurrency<T>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<ParsedSourceResult>,
  signal?: AbortSignal,
  /** Called the moment a single source settles, so callers can act early. */
  onSettled?: (settled: PromiseSettledResult<ParsedSourceResult>, index: number) => void,
): Promise<Array<PromiseSettledResult<ParsedSourceResult>>> {
  const results: Array<PromiseSettledResult<ParsedSourceResult>> = new Array(items.length);
  let cursor = 0;
  const count = Math.min(Math.max(1, concurrency), items.length);

  await Promise.all(Array.from({ length: count }, async () => {
    while (!signal?.aborted) {
      const index = cursor++;
      if (index >= items.length) return;
      try {
        results[index] = { status: "fulfilled", value: await worker(items[index]) };
      } catch (reason) {
        results[index] = { status: "rejected", reason };
      }
      onSettled?.(results[index], index);
    }
  }));

  return results;
}

/** Normalised "artist::title" key used to fold the same song from many sites. */
function rankingKey(track: FullTrackResult): string {
  return track.artist.normalize("NFKC").toLocaleLowerCase().replace(/\s+/g, " ").trim() +
    "::" + track.title.normalize("NFKC").toLocaleLowerCase().replace(/\s+/g, " ").trim();
}

type CatalogSearchRun = {
  query: string;
  aggregator: CatalogAggregatorService;
  signal?: AbortSignal;
  enabledSourceIds: string[];
  /** Receives the tracks of every site the moment it answers. */
  onChunk?: (tracks: FullTrackResult[]) => void;
};

async function runCatalogSearch(run: CatalogSearchRun): Promise<CatalogNetworkSearchResult> {
  const normalized = run.query.trim();
  if (normalized.length < 2 || run.signal?.aborted) return { tracks: [], failures: [] };

  const enabled = new Set(run.enabledSourceIds);
  const sources = CATALOG_SEARCH_SOURCES.filter((source) => enabled.has(source.id));
  if (!sources.length) return { tracks: [], failures: [] };

  const ranked = new Map<string, { track: FullTrackResult; score: number }>();
  let failedCount = 0;
  let silentCount = 0;

  const absorb = (settled: PromiseSettledResult<ParsedSourceResult>) => {
    if (settled.status === "rejected") {
      failedCount += 1;
      return;
    }
    if (settled.value.silent) {
      silentCount += 1;
      return;
    }

    // Only the tracks this site actually improves on get passed downstream, so a
    // late duplicate never replaces a better match that already plays.
    const fresh: Array<{ track: FullTrackResult; score: number }> = [];
    for (const imported of settled.value.tracks.slice(0, 16)) {
      const track = toFullTrack(imported, settled.value.sourceId);
      if (!track) continue;
      const score = scoreTrackMatch(normalized, track);
      if (score < 0.52) continue;

      const key = rankingKey(track);
      const previous = ranked.get(key);
      if (previous && previous.score >= score) continue;
      ranked.set(key, { track, score });
      fresh.push({ track, score });
    }

    if (fresh.length && run.onChunk) {
      fresh.sort((first, second) => second.score - first.score);
      run.onChunk(fresh.map((item) => item.track));
    }
  };

  await settleWithConcurrency(
    sources,
    10,
    (source) => searchOneCatalog(source.id, normalized, run.aggregator, run.signal),
    run.signal,
    (settled) => absorb(settled),
  );

  const tracks = [...ranked.values()]
    .sort((first, second) => second.score - first.score)
    .slice(0, 36)
    .map((item) => item.track);

  const failures: CatalogNetworkSearchResult["failures"] = [];
  if (!run.signal?.aborted && failedCount === sources.length && !tracks.length) {
    failures.push({
      providerId: "catalog-site",
      message: "Каталоги временно не ответили. Проверь подключение источников в настройках.",
    });
  } else if (!run.signal?.aborted && silentCount > 0 && silentCount === sources.length - failedCount && !tracks.length) {
    failures.push({
      providerId: "catalog-site",
      message: "Каталоги ответили, но без доступного плеера или аудиоссылок — такие результаты скрыты.",
    });
  }

  return { tracks, failures };
}

/**
 * Same search, but the caller gets each site's hits while the rest are still
 * loading. Playback uses this so a declared MP3 can start before the slowest
 * catalogue in the list has answered.
 */
export function streamCatalogNetwork(
  query: string,
  aggregator: CatalogAggregatorService,
  onChunk: (tracks: FullTrackResult[]) => void,
  signal?: AbortSignal,
  enabledSourceIds: string[] = DEFAULT_ENABLED_CATALOG_SOURCE_IDS,
): Promise<CatalogNetworkSearchResult> {
  return runCatalogSearch({ query, aggregator, signal, enabledSourceIds, onChunk });
}

export async function searchCatalogNetwork(
  query: string,
  aggregator: CatalogAggregatorService,
  signal?: AbortSignal,
  enabledSourceIds: string[] = DEFAULT_ENABLED_CATALOG_SOURCE_IDS,
): Promise<CatalogNetworkSearchResult> {
  return runCatalogSearch({ query, aggregator, signal, enabledSourceIds });
}
