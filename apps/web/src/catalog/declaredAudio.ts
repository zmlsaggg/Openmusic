/**
 * Finding the audio file a catalogue page publishes for itself.
 *
 * Templates put the playable file in different places — an `<audio>` element, a
 * `<source>`, a `data-mp3` / `data-file` / `data-audio` / `data-url` attribute on
 * the card or on a child player node, an `.mp3` download link, or a player config
 * embedded in a script. All of them are read here.
 *
 * Only URLs that the page itself publishes are used: nothing is decompiled,
 * decrypted, guessed or requested from behind an auth wall or a bot check.
 */

import { safeHttpUrl } from "./normalization";

// The extension must end at a delimiter, otherwise a host such as
// cdn.mp3party.net would match on its ".mp3" prefix and cut the URL in half.
export const DECLARED_AUDIO_URL =
  /(?:https?:)?\/\/[^\s"'<>()\\]+?\.(?:mp3|m4a|aac|ogg|oga|opus|flac)(?=[?#\s"'<>),\\]|$)/i;

const AUDIO_FILE_TEST = /\.(mp3|m4a|aac|ogg|oga|opus|flac)(\?|$)/i;

export const MEDIA_ATTRIBUTES = [
  "data-mp3",
  "data-mp3-url",
  "data-file",
  "data-audio",
  "data-audio-url",
  "data-url",
  "data-src",
  "data-stream",
  "data-download",
  "data-track-url",
  "data-song-url",
  "data-play",
];

function normalize(raw: string | null | undefined, base?: string): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === "#" || trimmed.startsWith("javascript:")) return undefined;
  const absolute = trimmed.startsWith("//") ? "https:" + trimmed : trimmed;
  const url = safeHttpUrl(absolute, base);
  if (!url || !AUDIO_FILE_TEST.test(url)) return undefined;
  return url;
}

/** Audio URL declared by a single card element. */
export function extractAudioUrlFromElement(element: Element, base: string): string | undefined {
  const direct = [
    element.querySelector("audio[src]")?.getAttribute("src"),
    element.querySelector("audio source[src]")?.getAttribute("src"),
    element.querySelector("source[src]")?.getAttribute("src"),
    element.querySelector('a[href$=".mp3"], a[href$=".ogg"], a[href$=".m4a"], a[href$=".flac"]')?.getAttribute("href"),
    element.querySelector('a[download][href^="http"]')?.getAttribute("href"),
  ];

  for (const raw of direct) {
    const url = normalize(raw, base);
    if (url) return url;
  }

  const holders: Element[] = [element, ...Array.from(element.querySelectorAll(MEDIA_ATTRIBUTES.map((name) => "[" + name + "]").join(",")))];
  for (const holder of holders) {
    for (const name of MEDIA_ATTRIBUTES) {
      const url = normalize(holder.getAttribute(name), base);
      if (url) return url;
    }
  }

  return normalize(element.outerHTML.match(DECLARED_AUDIO_URL)?.[0], base);
}

/**
 * Audio URL somewhere in a whole page. Used for track pages, where the player is
 * often far away from the metadata block.
 */
export function extractAudioUrlFromHtml(html: string, base?: string): string | undefined {
  // Absolute/relative URLs in audio attributes and players come first: they are
  // the most reliable signal.
  const attributePatterns = [
    /<audio\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi,
    /<source\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi,
    /\bdata-(?:mp3|mp3-url|file|audio|audio-url|url|src|stream|download|track-url|song-url|play)\s*=\s*["']([^"']+)["']/gi,
  ];
  for (const pattern of attributePatterns) {
    for (const match of html.matchAll(pattern)) {
      const url = normalize(match[1], base);
      if (url) return url;
    }
  }

  // Then any literal file reference in the markup or in an inline player config.
  for (const match of html.matchAll(new RegExp(DECLARED_AUDIO_URL.source, "gi"))) {
    const url = normalize(match[0], base);
    if (url) return url;
  }

  return undefined;
}


/** JSON/JS escapes and HTML entities that hide a URL from a naive regex. */
function unescapeMarkup(value: string): string {
  return value
    .replace(/\\\//g, "/")
    .replace(/\\u002[fF]/g, "/")
    .replace(/\\u0026/gi, "&")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'");
}

/**
 * Every audio file a page publishes, best first.
 *
 * Catalogue templates hide the file in a dozen places: player attributes, inline
 * player config (`"file": "…mp3"`), escaped JSON, download endpoints that answer
 * with a redirect. Everything visible in the markup is collected here; the order
 * is "most likely to be the real track" first, and duplicates are dropped.
 */
export function extractAudioCandidates(html: string, base?: string): string[] {
  const found: string[] = [];
  const push = (raw: string | null | undefined) => {
    if (!raw) return;
    const url = normalize(unescapeMarkup(raw), base);
    if (url && !found.includes(url)) found.push(url);
  };

  for (const match of html.matchAll(/<(?:audio|video|source)\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi)) {
    push(match[1]);
  }
  for (const match of html.matchAll(
    /\bdata-(?:mp3|mp3-url|file|audio|audio-url|url|src|stream|download|track-url|song-url|play|href|source)\s*=\s*["']([^"']+)["']/gi,
  )) {
    push(match[1]);
  }
  for (const match of html.matchAll(/<a\b[^>]*\bhref\s*=\s*["']([^"']+\.(?:mp3|m4a|aac|ogg|oga|opus|flac)[^"']*)["']/gi)) {
    push(match[1]);
  }
  // Inline player config: jPlayer/JW/`new Audio(...)`, plain objects, JSON blobs.
  for (const match of html.matchAll(
    /["'](?:file|files|mp3|mp3_url|mp3Url|audio|audio_url|audioUrl|audioFile|audio_src|audioSrc|track|track_url|trackUrl|stream|stream_url|streamUrl|listen_url|listenUrl|download_url|downloadUrl|download|play_url|playUrl|src|source|url|media|filename|path)["']\s*[:=]\s*["']([^"']{6,600})["']/gi,
  )) {
    push(match[1]);
  }
  // A CDN URL handed over as a query parameter, usually base64-free but escaped.
  for (const match of html.matchAll(/[?&](?:file|url|mp3|audio|src|link)=([^&"'\s]{8,600})/gi)) {
    let value = match[1];
    try {
      value = decodeURIComponent(value);
    } catch {
      // Leave it encoded when it is not valid percent-encoding.
    }
    if (/^https?:\/\//i.test(value)) push(value);
  }
  // Last resort: any literal file reference in the markup or inline scripts.
  for (const match of html.matchAll(new RegExp(DECLARED_AUDIO_URL.source, "gi"))) {
    push(match[0]);
  }

  return found;
}

/**
 * Endpoints a template uses to hand the file over: `/download/123`,
 * `/play/123`, an AJAX handler in an `onclick`, a form action. They are fetched
 * with `probe_catalog_media`, which reports a media URL, JSON or another page.
 */
export function extractPlaybackEndpoints(html: string, base: string, host: string): string[] {
  const endpoints: string[] = [];
  const add = (raw: string | null | undefined) => {
    if (!raw) return;
    const absolute = safeHttpUrl(unescapeMarkup(raw), base);
    if (!absolute) return;
    let parsed: URL;
    try {
      parsed = new URL(absolute);
    } catch {
      return;
    }
    const sameHost = parsed.hostname === host || parsed.hostname.endsWith("." + host);
    if (!sameHost) return;
    if (!PLAYBACK_ENDPOINT_TEST.test(parsed.pathname + parsed.search)) return;
    if (/\.(?:css|js|png|jpe?g|gif|svg|webp|ico)(?:$|\?)/i.test(parsed.pathname)) return;
    const value = parsed.toString();
    if (!endpoints.includes(value)) endpoints.push(value);
  };

  for (const match of html.matchAll(/<a\b[^>]*\bhref\s*=\s*["']([^"']+)["']/gi)) add(match[1]);
  for (const match of html.matchAll(/<form\b[^>]*\baction\s*=\s*["']([^"']+)["']/gi)) add(match[1]);
  for (const match of html.matchAll(/\bdata-(?:url|href|action|endpoint|link)\s*=\s*["']([^"']+)["']/gi)) add(match[1]);
  // Handlers written into the markup: onclick="play('/download/123')".
  for (const match of html.matchAll(/["'](\/[\w\-./]*(?:download|play|stream|get|dl|skachat)[\w\-./?=&]*)["']/gi)) {
    add(match[1]);
  }

  return endpoints.slice(0, 4);
}

const PLAYBACK_ENDPOINT_TEST =
  /(?:^|\/)(?:download|down|dl|play|player|stream|listen|get|skachat|audio|mp3|file|files|media|api|ajax|json|track|song|music|load)(?:\/|\?|$|=)/i;

/** Plain text of a page, used to verify that a track page is the right track. */
export function pagePlainText(html: string, limit = 400_000): string {
  return html
    .slice(0, limit)
    .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}
