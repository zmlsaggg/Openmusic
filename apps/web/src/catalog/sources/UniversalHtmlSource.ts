import type {
  ImportedTrack,
  IMetadataSource,
  SourceImportContext,
  SourceImportInput,
  SourceImportResult,
} from "../types";
import { isPermissiveLicense, makeImportedTrack, parseIsoDuration, safeHttpUrl } from "../normalization";

type JsonRecord = Record<string, unknown>;

function recordsFromJsonLd(value: unknown, output: JsonRecord[]): void {
  if (Array.isArray(value)) {
    value.forEach((item) => recordsFromJsonLd(item, output));
    return;
  }
  if (!value || typeof value !== "object") return;
  const record = value as JsonRecord;
  const type = record["@type"];
  const types = Array.isArray(type) ? type.map(String) : [String(type ?? "")];
  if (types.some((item) => ["MusicRecording", "AudioObject", "MusicAlbum", "MusicGroup"].includes(item))) {
    output.push(record);
  }
  if (Array.isArray(record["@graph"])) recordsFromJsonLd(record["@graph"], output);
  if (record.mainEntity) recordsFromJsonLd(record.mainEntity, output);
  if (record.track) recordsFromJsonLd(record.track, output);
  if (record.tracks) recordsFromJsonLd(record.tracks, output);
  if (record.itemListElement) recordsFromJsonLd(record.itemListElement, output);
  if (record.item) recordsFromJsonLd(record.item, output);
}

function nameOf(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (Array.isArray(value)) return value.map(nameOf).filter(Boolean).join(", ");
  if (value && typeof value === "object") return nameOf((value as JsonRecord).name);
  return "";
}

function sourceForTrack(platform: "html" | "mp3-archive" | "audio-com" | "mdundo", url: string, licenseUrl?: string) {
  return {
    id: url,
    platform,
    label: platform === "html" ? "HTML / OpenGraph" : platform === "mp3-archive" ? "Music archive metadata" : platform === "audio-com" ? "Audio.com metadata" : "Mdundo metadata",
    url,
    state: "active" as const,
    ...(licenseUrl ? { licenseUrl } : {}),
  };
}

export function parseMusicHtml(html: string, sourceUrl?: string): ImportedTrack[] {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, "text/html");
  const baseUrl = safeHttpUrl(sourceUrl) ?? doc.querySelector("base[href]")?.getAttribute("href") ?? undefined;
  const sourcePage = safeHttpUrl(sourceUrl) ?? safeHttpUrl(doc.querySelector('link[rel="canonical"]')?.getAttribute("href"), baseUrl) ?? baseUrl ?? "about:blank";
  const jsonRecords: JsonRecord[] = [];

  doc.querySelectorAll('script[type="application/ld+json"]').forEach((script) => {
    try {
      recordsFromJsonLd(JSON.parse(script.textContent ?? ""), jsonRecords);
    } catch {
      // Invalid structured data should not abort parsing the rest of the page.
    }
  });

  const tracks: ImportedTrack[] = [];
  for (const record of jsonRecords) {
    const title = nameOf(record.name ?? record.headline);
    const artist = nameOf(record.byArtist ?? record.author ?? record.creator);
    if (!title || !artist || !sourcePage) continue;
    const licenseUrl = safeHttpUrl(record.license, sourcePage);
    const audioObject = record.audio && typeof record.audio === "object"
      ? record.audio as JsonRecord
      : record;
    const declaredAudio = safeHttpUrl(
      audioObject.contentUrl ?? audioObject.contentURL ?? audioObject.url,
      sourcePage,
    );
    const mediaUrl = declaredAudio && isPermissiveLicense(licenseUrl) ? declaredAudio : undefined;
    const image = Array.isArray(record.image) ? record.image[0] : record.image;
    const artworkUrl = safeHttpUrl(typeof image === "string" ? image : (image as JsonRecord | undefined)?.url, sourcePage);
    tracks.push(makeImportedTrack({
      platform: "html",
      title,
      artist,
      album: nameOf(record.inAlbum ?? record.album),
      durationMs: parseIsoDuration(record.duration),
      artworkUrl,
      source: {
        ...sourceForTrack("html", safeHttpUrl(record.url, sourcePage) ?? sourcePage, licenseUrl),
        ...(mediaUrl ? { mediaUrl } : {}),
        ...(mediaUrl ? {} : { state: "degraded" as const, stateMessage: "Нет явно указанной CC/Public Domain лицензии; доступна только страница источника." }),
      },
    }));
  }

  if (tracks.length) return tracks;

  const title = doc.querySelector('meta[property="og:title"]')?.getAttribute("content")?.trim() ??
    doc.querySelector("title")?.textContent?.trim();
  const artist = doc.querySelector('meta[name="music:musician"]')?.getAttribute("content")?.trim() ??
    doc.querySelector('meta[property="music:musician"]')?.getAttribute("content")?.trim() ??
    doc.querySelector('meta[name="author"]')?.getAttribute("content")?.trim() ??
    doc.querySelector('meta[property="og:site_name"]')?.getAttribute("content")?.trim();

  if (!title || !artist) return [];
  const artworkUrl = safeHttpUrl(doc.querySelector('meta[property="og:image"]')?.getAttribute("content"), sourcePage);
  return [makeImportedTrack({
    platform: "html",
    title,
    artist,
    artworkUrl,
    source: {
      ...sourceForTrack("html", sourcePage),
      state: "degraded",
      stateMessage: "Извлечены только OpenGraph-метаданные; полной структурированной записи нет.",
    },
  })];
}

export class UniversalHtmlSource implements IMetadataSource {
  readonly id = "universal-html";
  readonly label = "Universal HTML / OpenGraph";

  canHandle(input: SourceImportInput): boolean {
    return input.kind === "html" || (input.kind === "file" && /\.html?$/i.test(input.fileName ?? ""));
  }

  async import(input: SourceImportInput, context: SourceImportContext): Promise<SourceImportResult> {
    if (context.signal?.aborted) throw new DOMException("Aborted", "AbortError");
    const tracks = parseMusicHtml(input.value, input.sourceUrl);
    if (!tracks.length) {
      throw new Error("Не нашёл MusicRecording, OpenGraph title/artist или schema.org разметку в HTML.");
    }
    return {
      name: input.fileName?.replace(/\.html?$/i, "") || "HTML import",
      platform: "html",
      tracks,
      notes: ["HTML разобран локально. Внешняя страница не скачивалась и mp3-ссылки не извлекались."],
    };
  }
}
