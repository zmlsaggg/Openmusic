import type {
  ImportedTrack,
  IMetadataSource,
  SourceImportContext,
  SourceImportInput,
  SourceImportResult,
} from "../types";
import { makeImportedTrack, parseIsoDuration, safeHttpUrl } from "../normalization";
import { parseMusicHtml } from "./UniversalHtmlSource";
import { extractAudioUrlFromElement, extractAudioUrlFromHtml } from "../declaredAudio";
import { adapterCardSelector, getCatalogAdapter, type CatalogSiteAdapter } from "../siteAdapters";

type SiteConfig = {
  id: string;
  label: string;
  host: string;
};

const CONFIGS: SiteConfig[] = [
  // User-provided catalogs
  { id: "mp3party", label: "MP3Party", host: "mp3party.net" },
  { id: "vipmuz-net", label: "VipMuz.net", host: "vipmuz.net" },
  { id: "vipmuzic", label: "VipMuzic.ru", host: "vipmuzic.ru" },
  { id: "muzsky", label: "MuzSky", host: "muzsky.net" },
  // First-priority catalog batch
  { id: "muzfrog", label: "Muzfrog", host: "muzfrog.com" },
  { id: "muzbab", label: "Muzbab", host: "muzbab.net" },
  { id: "mp3teka", label: "MP3teka", host: "mp3teka.com" },
  { id: "soundtivo", label: "Soundtivo", host: "soundtivo.com" },
  { id: "audset", label: "Audset", host: "audset.ru" },
  { id: "tunemir", label: "TuneMir", host: "tunemir.com" },
  { id: "hitmo", label: "Hitmo", host: "hitmo.club" },
  { id: "hitmo-net", label: "Hitmo (music)", host: "music.hitmo.net" },
  { id: "muzfine", label: "MuzFine", host: "muzfine.net" },
  { id: "zzz-fm", label: "zzz.FM", host: "zzz.fm" },
  { id: "zunor", label: "Zunor", host: "zunor.net" },
  // Additional catalog candidates
  { id: "zvyki", label: "Zvyki", host: "zvyki.com" },
  { id: "soundloud", label: "SoundLoud", host: "soundloud.net" },
  { id: "muzpops", label: "MuzPops", host: "muzpops.net" },
  { id: "muz-top", label: "MUZ-TOP", host: "muz-top.me" },
  { id: "trekua", label: "TreKua", host: "trekua.com" },
  { id: "muz-moscow", label: "MUZ.MOSCOW", host: "muz.moscow" },
  { id: "minatrix", label: "Minatrix", host: "minatrix.fm" },
  { id: "ezov", label: "EZOV", host: "ezov.net" },
  { id: "muzreload", label: "MuzReload", host: "muzreload.com" },
  // Independent, creator-uploaded and DJ libraries
  { id: "rivrox", label: "Rivrox", host: "rivrox.com" },
  { id: "mixfolder", label: "Mixfolder", host: "mixfolder.com" },
  { id: "showbiza", label: "Showbiza", host: "showbiza.com" },
  { id: "audiomack", label: "Audiomack", host: "audiomack.com" },
  { id: "hearthis", label: "HearThis", host: "hearthis.at" },
  { id: "mixcloud", label: "Mixcloud", host: "mixcloud.com" },
  { id: "hasenchat", label: "HasenChat Music", host: "hasenchat.com" },
  { id: "the-wave", label: "THE WAVE", host: "thewave-music.com" },
  { id: "dogmazic", label: "Dogmazic", host: "dogmazic.net" },

  // Additional user-provided catalogue candidates. Search defaults are managed separately.
  { id: "izvuch", label: "i.Zvuch", host: "i.zvuch.com" },
  { id: "muzmos", label: "Muzmos", host: "muzmos.org" },
  { id: "mp3uk", label: "MP3UK", host: "mp3uk.net" },
  { id: "mp3uk-platina", label: "MP3UK Platina", host: "platina.mp3uk.net" },
  { id: "musify-club", label: "Musify", host: "musify.club" },
  { id: "muzofond-fm", label: "Muzofond", host: "muzofond.fm" },
  { id: "vkmusic", label: "VKMusic", host: "vkmusic.me" },
  { id: "muzze", label: "Muzze", host: "muzze.net" },
  { id: "mp3phoenix", label: "MP3Phoenix", host: "mp3phoenix.net" },
  { id: "vol-az", label: "Vol.az", host: "vol.az" },
  { id: "mp3kino", label: "MP3Kino", host: "mp3kino.net" },
  { id: "mp3ru", label: "MP3.ru", host: "mp3.ru" },
  { id: "vip-music", label: "Vip-music", host: "vip-music.net" },
  { id: "top-hit-ua", label: "Top-hit.org.ua", host: "top-hit.org.ua" },
  { id: "allmp3", label: "Allmp3", host: "allmp3.in" },
  { id: "mp3mag", label: "MP3mag", host: "mp3mag.net" },
  { id: "free-music-ws", label: "Free-music.ws", host: "free-music.ws" },
  { id: "muzokey", label: "Muzokey", host: "muzokey.net" },
  { id: "mp3park", label: "MP3Park", host: "mp3park.net" },
  { id: "music-fc", label: "Music-fc", host: "music-fc.ru" },
  { id: "mp3-pm", label: "MP3.pm", host: "mp3.pm" },
  { id: "lyrics-pesni", label: "Lyrics-pesni artist pages", host: "lyrics-pesni.com" },
  { id: "muzub", label: "Muzub", host: "muzub.net" },
  { id: "drivemusic", label: "DriveMusic", host: "drivemusic.club" },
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
  return root.querySelector(selectors)?.textContent?.replace(/\s+/g, " ").trim() ?? "";
}

/**
 * Audio that the card publishes: `audio[src]`, `data-mp3`, `data-file`, an `.mp3`
 * anchor or a player URL. Sites that only link to a track page are resolved by
 * reading that page later, so a card without media is still useful.
 */
function extractDeclaredAudioUrl(card: HTMLElement, base: string): string | undefined {
  return extractAudioUrlFromElement(card, base) ?? extractAudioUrlFromHtml(card.outerHTML, base);
}

/**
 * Read a value from the site-specific `data-*` attributes of a card. Templates
 * put them either on the card itself or on a child node, so both are checked.
 */
function datasetValue(card: HTMLElement, attributes: string[]): string {
  const attrNames = attributes.map(
    (name) => "data-" + name.replace(/[A-Z]/g, (letter) => "-" + letter.toLowerCase()),
  );
  const holder = attrNames.length
    ? card.querySelector<HTMLElement>(attrNames.map((name) => "[" + name + "]").join(","))
    : null;

  for (const name of attributes) {
    const direct = (card.dataset as Record<string, string | undefined>)[name];
    if (direct && direct.trim()) return direct.trim();
  }
  for (const attrName of attrNames) {
    const own = card.getAttribute(attrName);
    if (own && own.trim()) return own.trim();
    const child = holder?.getAttribute(attrName);
    if (child && child.trim()) return child.trim();
  }
  return "";
}

/**
 * Many templates render search results as a bare list of links to track pages
 * (`<a href="/song/1299079">…</a>`) without any card class we could rely on.
 * Those anchors are turned into cards here, otherwise a whole site looks empty.
 */
const TRACK_PAGE_LINK =
  'a[href*="/song/"], a[href*="/songs/"], a[href*="/track/"], a[href*="/tracks/"], a[href*="/music/"], ' +
  'a[href*="/mp3/"], a[href*="/mp3-"], a[href*="/download/"], a[href*="/files/"], a[href*="/file/"], ' +
  'a[href*="/artist/"], a[href*="/artists/"], a[href*="/skachat"], a[href*="/get/"], a[href*="/audio/"], ' +
  'a[href*="/album/"], a[href*="?id="], a[href*="?mp3="], a[href*=".html"]';

const TITLE_HINTS = '[class*="title"], [class*="name"], [itemprop="name"], [data-title]';
const ARTIST_HINTS = '[class*="artist"], [class*="author"], [class*="performer"], [itemprop="byArtist"], [data-artist]';

function cleanCardText(value: string): string {
  return value
    .replace(/\s+/g, " ")
    .replace(/\b\d{1,2}:\d{2}\b/g, " ")
    .replace(/\b(19|20)\d{2}\b/g, " ")
    .replace(/\b\d{2,3}\s?kbps\b/gi, " ")
    .replace(/\b(mp3|flac|m4a)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function splitAnchorCard(anchor: HTMLAnchorElement): { title: string; artist: string } {
  const title = cleanCardText(anchor.querySelector<HTMLElement>(TITLE_HINTS)?.textContent ?? "");
  const artist = cleanCardText(anchor.querySelector<HTMLElement>(ARTIST_HINTS)?.textContent ?? "");
  if (title) return { title, artist };

  // No title/artist classes: use the visible lines of the card, longest first as
  // the title and the remaining line as the performer.
  const lines = cleanCardText(anchor.textContent ?? "")
    .split(/\s{2,}|\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (!lines.length) return { title: "", artist: "" };
  if (lines.length === 1) {
    const single = lines[0];
    const separator = single.indexOf(" - ");
    if (separator > 0) {
      return {
        title: single.slice(separator + 3).trim(),
        artist: single.slice(0, separator).trim(),
      };
    }
    return { title: single, artist: "" };
  }
  return { title: lines[0], artist: lines.slice(1).join(" ") };
}

function anchorCards(doc: Document, cardSelector: string): HTMLAnchorElement[] {
  const anchors = [...doc.querySelectorAll<HTMLAnchorElement>(TRACK_PAGE_LINK)];
  const seen = new Set<string>();
  return anchors.filter((anchor) => {
    const href = anchor.getAttribute("href") ?? "";
    if (!href || href === "#" || seen.has(href)) return false;
    // Rows already covered by the card selectors are parsed there.
    if (cardSelector && anchor.closest(cardSelector)) return false;
    if (anchor.closest("nav, header, footer")) return false;
    seen.add(href);
    return true;
  });
}

function parseSiteCards(
  html: string,
  sourceUrl: string,
  platformLabel: string,
  adapter: CatalogSiteAdapter,
): ImportedTrack[] {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const cardSelector = adapterCardSelector(adapter);
  const tracks: ImportedTrack[] = [];
  const seen = new Set<string>();

  const rows: Array<{ card: HTMLElement; split?: { title: string; artist: string } }> = [
    ...[...doc.querySelectorAll<HTMLElement>(cardSelector)].map((card) => ({ card })),
    ...anchorCards(doc, cardSelector).map((anchor) => ({ card: anchor, split: splitAnchorCard(anchor) })),
  ];

  if (!rows.length) {
    // Unknown template: use plausible track links instead of giving up on the
    // source. Every candidate is still verified against its own page later.
    const seenHrefs = new Set<string>();
    for (const anchor of doc.querySelectorAll<HTMLAnchorElement>("a[href]")) {
      if (rows.length >= 40) break;
      const href = anchor.getAttribute("href") ?? "";
      if (!href || href.startsWith("#") || /^(?:javascript|mailto):/i.test(href)) continue;
      if (anchor.closest("nav, header, footer, aside")) continue;
      const text = cleanCardText(anchor.textContent ?? "");
      if (text.length < 6 || text.length > 160) continue;
      const absolute = safeHttpUrl(href, sourceUrl);
      if (!absolute) continue;
      try {
        if (new URL(absolute).pathname.replace(/\/+$/, "").split("/").filter(Boolean).length < 2) continue;
      } catch {
        continue;
      }
      if (seenHrefs.has(absolute)) continue;
      seenHrefs.add(absolute);
      rows.push({ card: anchor, split: splitAnchorCard(anchor) });
    }
  }

  for (const { card, split } of rows) {
    const title = split
      ? split.title
      : datasetValue(card, adapter.titleAttributes) ||
        textOf(card, '[itemprop="name"], .track-title, .song-title, .music-title, .title, h2, h3, h4');
    const artist = split
      ? split.artist
      : datasetValue(card, adapter.artistAttributes) ||
        textOf(card, '[itemprop="byArtist"], .track-artist, .song-artist, .artist, .author, .performer');
    if (!title || title.length > 180 || artist.length > 180) continue;
    // A performer is optional for anchors: the track page itself is verified later.
    if (!artist && !split) continue;

    // The card itself can be the anchor (bare link lists), so check it first:
    // `querySelector` only looks at descendants.
    const link = card.tagName === "A"
      ? (card as HTMLAnchorElement)
      : card.querySelector<HTMLAnchorElement>('a[href*="/track"], a[href*="/song"], a[href*="/music"], a[href]');
    // Any catalogue template that publishes a file URL gets it used: that is the
    // difference between "card metadata" and a track that actually plays.
    const declaredMedia = extractDeclaredAudioUrl(card, sourceUrl);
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
        state: declaredMedia ? "active" : "degraded",
        stateMessage: declaredMedia
          ? "Страница каталога публикует прямую аудиоссылку — трек играет в плеере OpenMusic."
          : "Импортирована карточка каталога без аудиоссылки во вёрстке: играет только на сайте-источнике.",
        ...(declaredMedia ? { mediaUrl: declaredMedia } : {}),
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
    const isHtml = input.kind === "html" || (input.kind === "file" && /\.html?$/i.test(input.fileName ?? ""));
    return hostMatches(candidate, this.config.host) ||
      (isHtml && hostMatches(input.fileName, this.config.host));
  }

  async import(input: SourceImportInput, context: SourceImportContext): Promise<SourceImportResult> {
    if (context.signal?.aborted) throw new DOMException("Aborted", "AbortError");
    const url = input.sourceUrl ?? (input.kind === "url" ? input.value : "");
    let html = input.value;
    if (input.kind === "url" && !input.value.trim().startsWith("<")) {
      try {
        const response = await fetch(input.value, {
          method: "GET",
          signal: context.signal,
          credentials: "omit",
          redirect: "follow",
          headers: { Accept: "text/html" },
        });
        if (!response.ok) throw new Error("HTTP " + response.status);
        const contentType = response.headers.get("content-type") ?? "";
        if (contentType && !contentType.includes("text/html")) {
          throw new Error("Источник вернул не HTML");
        }
        html = await response.text();
      } catch (error) {
        const reason = error instanceof Error ? error.message : "CORS/сетевой отказ";
        throw new Error(
          this.label + ": не удалось прочитать публичную страницу (" + reason + "). Браузер не обходит CORS или антибот-защиту. Сохрани страницу как HTML и загрузи файл вместе с исходным URL.",
        );
      }
    }
    const adapter = getCatalogAdapter(this.config.id, this.config.host, this.config.label);
    const structured = parseMusicHtml(html, url);
    const cards = parseSiteCards(html, url || "https://" + this.config.host, this.label, adapter);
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
      name: input.fileName?.replace(/\.html?$/i, "") || this.label + " catalog",
      platform: "mp3-archive",
      sourceUrl: url || undefined,
      tracks,
      notes: [
        "Источник: " + this.label + ". Импортированы метаданные карточек, ссылки на страницы, обложки и опубликованные счётчики.",
        "Поток воспроизводится через оригинальный плеер страницы, если сайт разрешает встраивание. Скрытые MP3 URL, обходы ограничений и копирование файлов не используются.",
      ],
    };
  }
}

export const mp3CatalogSources: IMetadataSource[] = CONFIGS.map((config) => new Mp3CatalogSiteSource(config));
