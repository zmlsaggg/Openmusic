/**
 * Keyless YouTube search.
 *
 * Copying the exact search query into the YouTube search page and taking the
 * video ids out of it needs no API key, and playback stays the official
 * `youtube-nocookie.com` embed the app already uses. It is the only keyless path
 * that reliably has mainstream releases: the CC providers (Audius, Openverse,
 * ccMixter, Internet Archive) simply do not carry them, and catalogues can be
 * blocked by anti-bot protection.
 *
 * Only a video id, a title, a channel and a duration are taken from the page.
 */

import { invoke, isTauri } from "@tauri-apps/api/core";
import type { FullTrackResult } from "./providers";
import { scoreTrackMatch } from "./catalog/trackMatching";

export type YoutubeHit = {
  videoId: string;
  title: string;
  channel: string;
  durationMs: number;
};

const MIN_DURATION_MS = 90_000;

async function readSearchHtml(query: string, signal?: AbortSignal): Promise<string | null> {
  if (isTauri()) {
    const html = await invoke<string>("search_youtube_html", { query });
    return typeof html === "string" && html.length > 200 ? html : null;
  }

  const endpoint = new URL("/api/youtube-search", window.location.origin);
  endpoint.searchParams.set("q", query);
  const response = await fetch(endpoint.toString(), {
    signal,
    headers: { Accept: "application/json" },
  });
  if (!response.ok) return null;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return null;
  const data = (await response.json()) as { html?: unknown };
  return typeof data.html === "string" && data.html.length > 200 ? data.html : null;
}

function decodeJsonString(value: string): string {
  try {
    return JSON.parse('"' + value.replace(/\\u0026/g, "\\u0026") + '"') as string;
  } catch {
    return value.replace(/\\"/g, '"').replace(/\\u0026/g, "&").replace(/\\n/g, " ");
  }
}

function parseDuration(text: string): number {
  const parts = text.trim().split(":").map((part) => Number(part));
  if (parts.some((part) => !Number.isFinite(part))) return 0;
  return parts.reduce((total, part) => total * 60 + part, 0) * 1000;
}

/**
 * Pull `videoRenderer` entries out of the initial data blob. The page is one big
 * JSON object, so each renderer block is read for its id, title, channel and
 * length — the only fields the player needs.
 */
export function parseYoutubeSearchHtml(html: string): YoutubeHit[] {
  const hits: YoutubeHit[] = [];
  const blocks = html.split('"videoRenderer"').slice(1);

  for (const block of blocks) {
    const slice = block.slice(0, 12_000);

    const videoId = slice.match(/"videoId":"([\w-]{11})"/)?.[1];
    if (!videoId) continue;

    const titleRaw = slice.match(/"title":\{"runs":\[\{"text":"((?:[^"\\]|\\.)*)"/)?.[1];
    if (!titleRaw) continue;
    const title = decodeJsonString(titleRaw).trim();
    if (!title) continue;

    const channelRaw =
      slice.match(/"ownerText":\{"runs":\[\{"text":"((?:[^"\\]|\\.)*)"/)?.[1] ??
      slice.match(/"longBylineText":\{"runs":\[\{"text":"((?:[^"\\]|\\.)*)"/)?.[1] ??
      "";
    const channel = decodeJsonString(channelRaw).trim();

    const lengthBlock = slice.split('"lengthText"')[1] ?? "";
    const lengthText =
      lengthBlock.slice(0, 400).match(/"simpleText":"(\d+:\d+(?::\d+)?)"/)?.[1] ??
      lengthBlock.slice(0, 400).match(/"label":"(\d+:\d+(?::\d+)?)/)?.[1] ??
      "";
    const durationMs = parseDuration(lengthText);
    // Shorts, clips and live placeholders are not the track the listener asked for.
    if (durationMs && durationMs < MIN_DURATION_MS) continue;
    if (/"(?:isLive|LIVE)":?true/i.test(slice)) continue;

    hits.push({ videoId, title, channel, durationMs });
    if (hits.length >= 24) break;
  }

  return hits;
}

function cleanChannel(channel: string): string {
  return channel
    .replace(/\s*-\s*Topic\s*$/i, "")
    .replace(/\s*VEVO\s*$/i, "")
    .replace(/\s*Official\s*(?:Music\s*)?(?:Video|Channel|Audio)?\s*$/i, "")
    .trim();
}

function channelBonus(channel: string): number {
  if (/\s-\sTopic$/i.test(channel)) return 0.22; // label-provided art tracks: always embeds
  if (/vevo|official|records|music$/i.test(channel)) return 0.1;
  return 0;
}

/** Best matching hits, best first. */
export function rankYoutubeHits(query: string, hits: YoutubeHit[], limit = 2): YoutubeHit[] {
  const scored = hits
    .map((hit) => {
      const artist = cleanChannel(hit.channel);
      const base = scoreTrackMatch(query, {
        artist: artist || hit.channel,
        title: hit.title,
      });
      if (base <= 0) return null;
      const score = Math.min(1.2, base + channelBonus(hit.channel));
      return { hit, score, artist };
    })
    .filter((item): item is { hit: YoutubeHit; score: number; artist: string } => Boolean(item))
    .filter((item) => item.score >= 0.55)
    .sort((first, second) => second.score - first.score);

  return scored.slice(0, limit).map((item) => item.hit);
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Upload titles carry the artist again ("Artist - Title") and a quality suffix
 * ("(Official Audio)", "[Remastered 2011]"). The player shows the clean name; the
 * raw title is still what matching used.
 */
function cleanTitle(title: string, artist: string): string {
  let value = title;
  if (artist) {
    value = value.replace(
      new RegExp("^\\s*" + escapeRegExp(artist) + "\\s*[-–—:|]\\s*", "i"),
      "",
    );
  }
  value = value.replace(
    /\s*[\(\[](?:official\s*(?:music\s*)?(?:video|audio|lyrics?|visuali[sz]er)|(?:official\s*)?audio|lyric[s]?|visuali[sz]er|hq|hd|explicit|remaster(?:ed)?(?:\s*\d{4})?)[\)\]]\s*$/gi,
    "",
  );
  const cleaned = value.replace(/\s+/g, " ").trim();
  return cleaned || title;
}

export function toFullTrack(hit: YoutubeHit): FullTrackResult {
  const artist = cleanChannel(hit.channel) || "YouTube";
  return {
    id: hit.videoId,
    providerId: "youtube",
    providerName: "YouTube · официальный плеер",
    title: cleanTitle(hit.title, artist),
    artist,
    durationMs: hit.durationMs,
    artworkUrl: "https://i.ytimg.com/vi/" + hit.videoId + "/hqdefault.jpg",
    sourceUrl: "https://www.youtube.com/watch?v=" + encodeURIComponent(hit.videoId),
    streamUrl: "https://www.youtube.com/watch?v=" + encodeURIComponent(hit.videoId),
    playbackKind: "youtube",
    youtubeVideoId: hit.videoId,
    tags: ["keyless"],
    fullTrack: true,
  };
}

/** Keyless full-track candidates for a query; empty when YouTube is unreachable. */
export async function searchYouTubeKeyless(
  query: string,
  signal?: AbortSignal,
): Promise<FullTrackResult[]> {
  const normalized = query.trim();
  if (normalized.length < 2) return [];
  try {
    const html = await readSearchHtml(normalized, signal);
    if (!html) return [];
    const hits = parseYoutubeSearchHtml(html);
    if (!hits.length) return [];
    return rankYoutubeHits(normalized, hits).map(toFullTrack);
  } catch {
    return [];
  }
}
