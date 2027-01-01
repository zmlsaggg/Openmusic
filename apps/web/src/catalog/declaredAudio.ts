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
