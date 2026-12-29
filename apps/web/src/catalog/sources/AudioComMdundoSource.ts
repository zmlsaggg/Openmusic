import type {
  IMetadataSource,
  SourceImportContext,
  SourceImportInput,
  SourceImportResult,
} from "../types";
import { makeImportedTrack, safeHttpUrl, parseIsoDuration } from "../normalization";
import { parseMusicHtml } from "./UniversalHtmlSource";

function detectPlatform(sourceUrl?: string): "audio-com" | "mdundo" {
  if (!sourceUrl) return "mdundo";
  try {
    return new URL(sourceUrl).hostname.toLocaleLowerCase().includes("audio.com") ? "audio-com" : "mdundo";
  } catch {
    return "mdundo";
  }
}

export class AudioComMdundoSource implements IMetadataSource {
  readonly id = "artist-catalog-html";
  readonly label = "Audio.com / Mdundo style artist pages";

  canHandle(input: SourceImportInput): boolean {
    const identity = (input.sourceUrl ?? input.fileName ?? "").toLocaleLowerCase();
    return /(?:audio\.com|mdundo\.com)/i.test(identity) ||
      ((input.kind === "html" || (input.kind === "file" && /\.html?$/i.test(input.fileName ?? ""))) &&
        /(?:artist-name|data-artist-name|track-card|song-item)/i.test(input.value));
  }

  async import(input: SourceImportInput, _context: SourceImportContext): Promise<SourceImportResult> {
    const platform = detectPlatform(input.sourceUrl ?? input.fileName);
    const parsed = parseMusicHtml(input.value, input.sourceUrl);
    const doc = new DOMParser().parseFromString(input.value, "text/html");
    const sourceUrl = safeHttpUrl(input.sourceUrl) ?? safeHttpUrl(doc.querySelector('link[rel="canonical"]')?.getAttribute("href"));
    const artist = doc.querySelector('[itemprop="name"][itemtype*="MusicGroup"], .artist-name, [data-artist-name]')?.textContent?.trim() ??
      doc.querySelector('meta[name="author"]')?.getAttribute("content")?.trim();

    const cards = [...doc.querySelectorAll<HTMLElement>("[data-track-title], [data-song-title], .track-card, .song-item")].flatMap((card) => {
      const title = card.dataset.trackTitle ?? card.dataset.songTitle ??
        card.querySelector(".track-title, .song-title, [itemprop=name]")?.textContent?.trim();
      const currentArtist = card.dataset.artist ?? card.querySelector(".artist, .track-artist")?.textContent?.trim() ?? artist;
      if (!title || !currentArtist) return [];
      const pageUrl = safeHttpUrl(card.querySelector("a[href]")?.getAttribute("href"), sourceUrl) ?? sourceUrl;
      if (!pageUrl) return [];
      return [makeImportedTrack({
        platform,
        title,
        artist: currentArtist,
        durationMs: parseIsoDuration(card.dataset.duration ?? card.querySelector("[itemprop=duration]")?.getAttribute("content")),
        artworkUrl: safeHttpUrl(card.querySelector("img")?.getAttribute("src"), sourceUrl),
        source: {
          id: pageUrl,
          platform,
          label: platform === "audio-com" ? "Audio.com page" : "Mdundo page",
          url: pageUrl,
          state: "degraded",
          stateMessage: "Доступна страница исполнителя; источник не выдаёт подтверждённый прямой поток.",
        },
      })];
    });

    const tracks = [...parsed, ...cards];
    if (!tracks.length) throw new Error("Не удалось найти треки исполнителя в schema.org или HTML-карточках.");
    return {
      name: artist || input.fileName?.replace(/\.html?$/i, "") || "Artist catalogue",
      platform,
      sourceUrl,
      tracks,
      notes: ["Парсер собирает карточки артиста и метаданные. Воспроизведение остаётся на странице источника, если нет явной лицензии на прямой поток."],
    };
  }
}
