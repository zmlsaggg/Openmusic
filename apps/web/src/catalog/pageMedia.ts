/**
 * Getting the file out of a track page — hard.
 *
 * Catalogue templates hide the audio in the player markup, in an inline player
 * config, or behind a second request (`/download/123`, `/play/123`, a JSON player
 * API, a redirect to a CDN). This collects every file a page can hand over, in
 * the order worth trying, so the resolver probes real streams instead of stopping
 * at the title it scraped from the card.
 */

import { probeCatalogMedia } from "./catalogPage";
import { extractAudioCandidates, extractPlaybackEndpoints } from "./declaredAudio";

export const MAX_FILES_PER_PAGE = 3;
const MAX_ENDPOINTS_PER_PAGE = 3;

export function looksLikeFileUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return /\.(mp3|m4a|aac|ogg|oga|opus|flac)(?:$|\?)/i.test(parsed.pathname + parsed.search);
  } catch {
    return false;
  }
}

export async function filesFromTrackPage(
  html: string,
  pageUrl: string,
  signal?: AbortSignal,
): Promise<string[]> {
  const files: string[] = [];
  const add = (value: string | null | undefined) => {
    if (!value || files.length >= MAX_FILES_PER_PAGE) return;
    if (!/^https?:\/\//i.test(value)) return;
    if (!looksLikeFileUrl(value)) return;
    if (!files.includes(value)) files.push(value);
  };

  for (const candidate of extractAudioCandidates(html, pageUrl)) add(candidate);
  if (files.length >= MAX_FILES_PER_PAGE) return files;

  let host = "";
  try {
    host = new URL(pageUrl).hostname;
  } catch {
    return files;
  }

  const endpoints = extractPlaybackEndpoints(html, pageUrl, host).slice(0, MAX_ENDPOINTS_PER_PAGE);
  if (!endpoints.length) return files;

  const probes = await Promise.all(
    endpoints.map((endpoint) => probeCatalogMedia(endpoint, signal).catch(() => null)),
  );
  for (const probe of probes) {
    if (!probe) continue;
    if (probe.kind === "media") {
      add(probe.mediaUrl);
      continue;
    }
    // JSON player API or a nested page: take the file URL out of the body.
    for (const candidate of extractAudioCandidates(probe.body, probe.url || pageUrl)) add(candidate);
  }

  return files;
}
