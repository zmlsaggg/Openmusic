import type {
  ImportedTrack,
  IMetadataSource,
  SourceImportContext,
  SourceImportInput,
  SourceImportResult,
} from "../types";
import { isPermissiveLicense, makeImportedTrack, parseIsoDuration, safeHttpUrl } from "../normalization";
import { parseMusicHtml } from "./UniversalHtmlSource";

type DataTrack = {
  title?: string;
  artist?: string;
  album?: string;
  duration?: string | number;
  downloads?: string | number;
  license?: string;
  url?: string;
  image?: string;
};

function extractTrackCards(html: string, sourceUrl?: string): ImportedTrack[] {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const root = doc.querySelectorAll<HTMLElement>("[data-track], [data-track-title], [data-song-title]");
  const tracks: ImportedTrack[] = [];

  for (const card of root) {
    let json: DataTrack = {};
    const raw = card.getAttribute("data-track");
    if (raw) {
      try { json = JSON.parse(raw) as DataTrack; } catch { /* use data attributes below */ }
    }

    const title = json.title ?? card.dataset.trackTitle ?? card.dataset.songTitle ?? card.querySelector("[itemprop=name], .track-title, .song-title")?.textContent ?? "";
    const artist = json.artist ?? card.dataset.artist ?? card.querySelector("[itemprop=byArtist], .artist, .track-artist")?.textContent ?? "";
    if (!title.trim() || !artist.trim()) continue;

    const license = json.license ?? card.dataset.license ?? card.querySelector("[itemprop=license]")?.getAttribute("href") ?? "";
    const declaredMedia = json.url ?? card.querySelector('a[itemprop="contentUrl"]')?.getAttribute("href") ?? "";
    const mediaUrl = isPermissiveLicense(license) ? safeHttpUrl(declaredMedia, sourceUrl) : undefined;
    const pageUrl = safeHttpUrl(card.querySelector('a[itemprop=url], a.track-link, a.song-link')?.getAttribute("href"), sourceUrl) ?? safeHttpUrl(sourceUrl);
    if (!pageUrl) continue;

    const duration = json.duration ?? card.dataset.duration ?? card.querySelector("[itemprop=duration]")?.getAttribute("content");
    const downloadsRaw = json.downloads ?? card.dataset.downloads ?? card.querySelector("[data-download-count]")?.getAttribute("data-download-count");
    const downloadCount = Number(downloadsRaw ?? 0);

    tracks.push(makeImportedTrack({
      platform: "mp3-archive",
      title: title.trim(),
      artist: artist.trim(),
      album: json.album,
      durationMs: parseIsoDuration(duration),
      artworkUrl: safeHttpUrl(json.image, sourceUrl),
      source: {
        id: pageUrl,
        platform: "mp3-archive",
        label: "Archive metadata",
        url: pageUrl,
        state: mediaUrl ? "active" : "degraded",
        stateMessage: mediaUrl ? undefined : "Метаданные доступны; поток не извлечён без явной CC/Public Domain лицензии.",
        ...(license ? { licenseUrl: safeHttpUrl(license, sourceUrl) } : {}),
        ...(mediaUrl ? { mediaUrl } : {}),
        ...(Number.isFinite(downloadCount) && downloadCount > 0 ? { metrics: { downloadCount } } : {}),
      },
    }));
  }

  return tracks;
}

export class Mp3ArchiveSource implements IMetadataSource {
  readonly id = "mp3-archive-metadata";
  readonly label = "Music archive HTML metadata";

  canHandle(input: SourceImportInput): boolean {
    const htmlInput = input.kind === "html" || (input.kind === "file" && /\.html?$/i.test(input.fileName ?? ""));
    const identity = (input.sourceUrl ?? input.fileName ?? "").toLocaleLowerCase();
    return (htmlInput && /(?:data-track|data-song-title|track-card|song-item)/i.test(input.value)) ||
      (input.kind === "text" && /data-track|data-song-title/i.test(input.value)) ||
      (/(?:mp3party|vipmuz|muzsky)/i.test(identity) && /(?:track|song|music)/i.test(input.value));
  }

  async import(input: SourceImportInput, _context: SourceImportContext): Promise<SourceImportResult> {
    const schemaTracks = parseMusicHtml(input.value, input.sourceUrl);
    const cards = extractTrackCards(input.value, input.sourceUrl);
    const tracks = [...schemaTracks, ...cards];
    if (!tracks.length) {
      throw new Error("Архивная страница не содержит распознаваемые карточки треков. Нужны data-track или schema.org MusicRecording.");
    }
    return {
      name: input.fileName?.replace(/\.html?$/i, "") || "Music archive",
      platform: "mp3-archive",
      tracks,
      notes: [
        "Извлечены только метаданные карточек и счётчики, если они опубликованы.",
        "Прямая ссылка на аудио допускается только при явной Creative Commons/Public Domain лицензии. Произвольные MP3-файлы с MP3Party/VipMuz/MuzSky не скачиваются и не проксируются.",
      ],
    };
  }
}
