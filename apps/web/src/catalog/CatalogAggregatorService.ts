import type {
  ImportedCollection,
  ImportedTrack,
  ImportedTrackSource,
  IMetadataSource,
  SourceImportContext,
  SourceImportInput,
  SourceImportResult,
  SourceState,
} from "./types";
import { canonicalTrackKey, isPermissiveLicense, statusFromHttp } from "./normalization";
import { PopularityEngine } from "./PopularityEngine";
import { SpotifyExportSource } from "./sources/SpotifyExportSource";
import { YandexPlaylistSource } from "./sources/YandexPlaylistSource";
import { SoundCloudEmbedSource } from "./sources/SoundCloudEmbedSource";
import { YouTubePlaylistSource } from "./sources/YouTubePlaylistSource";
import { UniversalHtmlSource } from "./sources/UniversalHtmlSource";
import { Mp3ArchiveSource } from "./sources/Mp3ArchiveSource";
import { AudioComMdundoSource } from "./sources/AudioComMdundoSource";
import { mp3CatalogSources } from "./sources/Mp3CatalogSiteSource";

export class CatalogAggregatorService {
  private readonly sources: IMetadataSource[];
  private readonly popularity = new PopularityEngine();
  private readonly sourceHealth = new Map<string, { state: SourceState; message: string; checkedAt: number }>();

  constructor(sources?: IMetadataSource[]) {
    this.sources = sources ?? [
      new SpotifyExportSource(),
      new YandexPlaylistSource(),
      new SoundCloudEmbedSource(),
      new YouTubePlaylistSource(),
      ...mp3CatalogSources,
      new Mp3ArchiveSource(),
      new AudioComMdundoSource(),
      new UniversalHtmlSource(),
    ];
  }

  listSources(): Array<{ id: string; label: string; state: SourceState; message?: string; checkedAt?: number }> {
    return this.sources.map((source) => {
      const health = this.sourceHealth.get(source.id);
      return {
        id: source.id,
        label: source.label,
        state: health?.state ?? "active",
        message: health?.message,
        checkedAt: health?.checkedAt,
      };
    });
  }

  async import(input: SourceImportInput, context: SourceImportContext = {}): Promise<ImportedCollection> {
    const source = this.sources.find((candidate) => candidate.canHandle(input));
    if (!source) throw new Error("Не нашёл адаптер для этого файла или ссылки.");
    return this.importFrom(source.id, input, context);
  }

  async importFrom(sourceId: string, input: SourceImportInput, context: SourceImportContext = {}): Promise<ImportedCollection> {
    const source = this.sources.find((candidate) => candidate.id === sourceId);
    if (!source) throw new Error("Неизвестный тип источника: " + sourceId);

    try {
      const result = await source.import(input, context);
      if (!result.tracks.length) throw new Error("Источник не вернул ни одного трека.");
      const validated = context.skipValidation
        ? result
        : await this.validateResult(result, context.signal);
      const tracks = this.dedupeTracks(validated.tracks);
      const scored = this.popularity.rank(tracks);
      this.sourceHealth.set(source.id, {
        state: tracks.some((track) => track.sources.some((item) => item.state === "active")) ? "active" : "degraded",
        message: validated.notes.join(" "),
        checkedAt: Date.now(),
      });
      return {
        id: "import-" + crypto.randomUUID(),
        name: validated.name,
        platform: validated.platform,
        sourceUrl: validated.sourceUrl,
        importedAt: Date.now(),
        tracks: scored,
        notes: validated.notes,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : "Ошибка источника.";
      const state: SourceState = /401|403|404|410|429|500|502|503|504|not found|пуст|нет треков/i.test(message) ? "inactive" : "degraded";
      this.sourceHealth.set(source.id, { state, message, checkedAt: Date.now() });
      throw error;
    }
  }

  async importMany(inputs: SourceImportInput[], context: SourceImportContext = {}): Promise<ImportedTrack[]> {
    const results = await Promise.allSettled(inputs.map((input) => this.import(input, context)));
    const collections = results
      .filter((result): result is PromiseFulfilledResult<ImportedCollection> => result.status === "fulfilled")
      .map((result) => result.value);
    if (!collections.length) {
      const firstFailure = results.find((result): result is PromiseRejectedResult => result.status === "rejected");
      throw new Error(firstFailure?.reason instanceof Error ? firstFailure.reason.message : "Ни один источник не вернул треки.");
    }
    return this.dedupeTracks(collections.flatMap((collection) => collection.tracks));
  }

  async validateResult(result: SourceImportResult, signal?: AbortSignal): Promise<SourceImportResult> {
    const tracks = await Promise.all(result.tracks.map(async (track) => {
      const sources = await Promise.all(track.sources.map(async (source) => {
        if (signal?.aborted) return { ...source, state: "degraded" as const, stateMessage: "Проверка отменена." };
        if (source.mediaUrl) {
          if (!isPermissiveLicense(source.licenseUrl)) {
            return {
              ...source,
              mediaUrl: undefined,
              state: "degraded" as const,
              stateMessage: "Прямой поток закрыт: нет явной Creative Commons/Public Domain лицензии.",
            };
          }
          return this.validateMediaSource(source, signal);
        }
        if (source.url && /^https?:\/\//i.test(source.url) && source.platform !== "spotify" && source.platform !== "soundcloud" && source.platform !== "youtube" && source.platform !== "yandex") {
          return this.validatePageSource(source, signal);
        }
        return source;
      }));
      return { ...track, sources };
    }));
    return { ...result, tracks };
  }

  private async validatePageSource(source: ImportedTrackSource, signal?: AbortSignal): Promise<ImportedTrackSource> {
    try {
      const response = await fetch(source.url, { method: "HEAD", signal, cache: "no-store" });
      const state = statusFromHttp(response.status);
      return {
        ...source,
        state: state === "active" && source.state === "degraded" ? "degraded" : state,
        stateMessage: state === "active" ? source.stateMessage : "Страница ответила HTTP " + response.status,
      };
    } catch {
      return {
        ...source,
        state: source.state === "inactive" ? "inactive" : "degraded",
        stateMessage: "Страница не разрешила cross-origin проверку. Оставлена ссылка на оригинал.",
      };
    }
  }

  private async validateMediaSource(source: ImportedTrackSource, signal?: AbortSignal): Promise<ImportedTrackSource> {
    if (!source.mediaUrl) return source;
    try {
      let response = await fetch(source.mediaUrl, {
        method: "HEAD",
        signal,
        cache: "no-store",
      });
      if (response.status === 405 || response.status === 501) {
        response = await fetch(source.mediaUrl, {
          method: "GET",
          headers: { Range: "bytes=0-0" },
          signal,
          cache: "no-store",
        });
      }
      const length = Number(
        response.headers.get("content-length") ??
        response.headers.get("content-range")?.split("/").at(-1) ??
        "0",
      );
      const state = response.ok && length > 0 ? "active" : statusFromHttp(response.status) === "inactive" ? "inactive" : "degraded";
      return {
        ...source,
        state,
        stateMessage: state === "active" ? undefined : "Поток не подтвердил HTTP 200/206 и ненулевой размер.",
      };
    } catch {
      return {
        ...source,
        state: "degraded",
        stateMessage: "CORS/сеть не позволили проверить файл. Скрытый MP3 URL не используется автоматически.",
      };
    }
  }

  private dedupeTracks(tracks: ImportedTrack[]): ImportedTrack[] {
    const map = new Map<string, ImportedTrack>();
    for (const track of tracks) {
      const key = canonicalTrackKey(track.artist, track.title);
      const existing = map.get(key);
      if (!existing) {
        map.set(key, track);
        continue;
      }
      const sources = [...existing.sources];
      for (const source of track.sources) {
        if (!sources.some((candidate) => candidate.id === source.id && candidate.platform === source.platform)) {
          sources.push(source);
        }
      }
      const preferred = (track.artworkUrl && !existing.artworkUrl) ? track : existing;
      map.set(key, {
        ...preferred,
        sources,
        durationMs: existing.durationMs ?? track.durationMs,
      });
    }
    return [...map.values()];
  }
}
