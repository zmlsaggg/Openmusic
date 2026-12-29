import type {
  ImportedTrack,
  IMetadataSource,
  SourceImportContext,
  SourceImportInput,
  SourceImportResult,
} from "../types";
import { makeImportedTrack, parseIsoDuration, safeHttpUrl } from "../normalization";
import { parseMusicHtml } from "./UniversalHtmlSource";

type SiteConfig = {
  id: string;
  label: string;
  host: string;
};

const CONFIGS: SiteConfig[] = [
  { id: "mp3party", label: "MP3Party", host: "mp3party.net" },
  { id: "vipmuz-net", label: "VipMuz.net", host: "vipmuz.net" },
  { id: "vipmuzic", label: "VipMuzic.ru", host: "vipmuzic.ru" },
  { id: "muzsky", label: "MuzSky", host: "muzsky.net" },
];

function hostMatches(url: string | undefined, host: string): boolean {
  if (!url) return false;
  try {
    const hostname = new URL(url).hostname.toLowerCase();
    return hostname === host || hostname.endsWith("." + host);
  } catch {
    return false;
  }
}

function textOf(root: ParentNode, selectors: string): string {
  return root.querySelector(selectors)?.textContent?.replace(/\\s+/g, " ").trim() ?? "";
}

function parseSiteCards(html: string, sourceUrl: string, platformLabel: string): ImportedTrack[] {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const selectors = [
    "[data-track]", "[data-song]", "[data-track-id]", "[data-song-id]",
    ".track-item", ".track-card", ".song-item", ".song-card",
    ".music-item", ".music-card", ".track", ".song",
    "article",
  ].join(",");
  const cards = [...doc.querySelectorAll<HTMLElement>(selectors)];
  const tracks: ImportedTrack[] = [];
  const seen = new Set<string>();

  for (const card of cards) {
    const title = card.dataset.trackTitle || card.dataset.songTitle ||
      card.dataset.title || textOf(card, '[itemprop="name"], .track-title, .song-title, .music-title, .title, h2, h3, h4');
    const artist = card.dataset.artist || card.dataset.author ||
      textOf(card, '[itemprop="byArtist"], .track-artist, .song-artist, .artist, .author, .performer');
    if (!title || !artist || title.length > 180 || artist.length > 180) continue;

    const link = card.querySelector<HTMLAnchorElement>('a[href*="/track"], a[href*="/song"], a[href*="/music"], a[href]');
    const pageUrl = safeHttpUrl(link?.getAttribute("href"), sourceUrl) ?? safeHttpUrl(sourceUrl);
    if (!pageUrl) continue;
    const key = (artist + "::" + title).toLocaleLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    const duration = card.dataset.duration || textOf(card, "[data-duration], .duration, .track-duration, .song-duration");
    const durationMs = parseIsoDuration(duration || undefined);
    const image = card.querySelector<HTMLImageElement>("img")?.getAttribute("src") ??
      card.querySelector<HTMLImageElement>("img")?.getAttribute("data-src");
    const metricsRaw = card.dataset.downloads || card.dataset.plays ||
      card.querySelector<HTMLElement>("[data-download-count]")?.dataset.downloadCount;
    const metric = Number(metricsRaw ?? 0);
    tracks.push(makeImportedTrack({
      platform: "mp3-archive",
      title,
      artist,
      durationMs,
      artworkUrl: safeHttpUrl(image, sourceUrl),
      source: {
        id: pageUrl,
        platform: "mp3-archive",
        label: platformLabel,
        url: pageUrl,
        state: "degraded",
        stateMessage: "Импортирована карточка каталога. Воспроизведение доступно на исходной странице; прямой MP3 URL не извлекается.",
        ...(Number.isFinite(metric) && metric > 0 ? { metrics: { downloadCount: metric } } : {}),
      },
    }));
  }
  return tracks;
}

export class Mp3CatalogSiteSource implements IMetadataSource {
  readonly id: string;
  readonly label: string;
  private readonly config: SiteConfig;

  constructor(config: SiteConfig) {
    this.config = config;
    this.id = config.id;
    this.label = config.label;
  }

  canHandle(input: SourceImportInput): boolean {
    const candidate = input.sourceUrl ?? (input.kind === "url" ? input.value : undefined);
    const isHtml = input.kind === "html" || (input.kind === "file" && /\\.html?$/i.test(input.fileName ?? ""));
    return hostMatches(candidate, this.config.host) ||
      (isHtml && hostMatches(input.fileName, this.config.host));
  }

  async import(input: SourceImportInput, context: SourceImportContext): Promise<SourceImportResult> {
    if (context.signal?.aborted) throw new DOMException("Aborted", "AbortError");
    const url = input.sourceUrl ?? (input.kind === "url" ? input.value : "");
    if (input.kind === "url" && !input.value.trim().startsWith("<")) {
      throw new Error(
        this.label + ": браузер не может гарантированно читать HTML сайта из-за CORS. Открой страницу каталога, сохрани её как HTML и загрузи файл сюда; либо используй публичную страницу через внешний браузер.",
      );
    }
    const html = input.value;
    const structured = parseMusicHtml(html, url);
    const cards = parseSiteCards(html, url || "https://" + this.config.host, this.label);
    const map = new Map<string, ImportedTrack>();
    for (const track of [...structured, ...cards]) {
      const key = (track.artist + "::" + track.title).toLocaleLowerCase();
      const previous = map.get(key);
      if (!previous) map.set(key, track);
      else map.set(key, { ...previous, sources: [...previous.sources, ...track.sources] });
    }
    const tracks = [...map.values()];
    if (!tracks.length) {
      throw new Error(this.label + ": не удалось распознать карточки. Нужен сохранённый HTML каталога с названиями и исполнителями.");
    }
    return {
      name: input.fileName?.replace(/\\.html?$/i, "") || this.label + " catalog",
      platform: "mp3-archive",
      sourceUrl: url || undefined,
      tracks,
      notes: [
        "Источник: " + this.label + ". Импортированы метаданные карточек, ссылки на страницы, обложки и опубликованные счётчики.",
        "Скрытые/произвольные MP3-потоки не извлекаются. Оригинальные страницы открываются напрямую.",
      ],
    };
  }
}

export const mp3CatalogSources: IMetadataSource[] = CONFIGS.map((config) => new Mp3CatalogSiteSource(config));
