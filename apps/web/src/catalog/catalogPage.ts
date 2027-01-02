/**
 * Reading a single catalogue page.
 *
 * Search results only link to track pages, so the audio file usually lives one
 * hop away. The same transports as the search proxy are used: the native command
 * in packaged builds, the Pages Function on the web. Both enforce an allowlist of
 * catalogue hosts, robots.txt, same-host redirects and a size cap — this module
 * never becomes a general fetch proxy.
 */

import { invoke, isTauri } from "@tauri-apps/api/core";

export type CatalogPagePayload = {
  pageUrl: string;
  html: string;
};

const cache = new Map<string, { at: number; payload: CatalogPagePayload | null }>();
const inFlight = new Map<string, Promise<CatalogPagePayload | null>>();
const CACHE_TTL_MS = 10 * 60 * 1000;
const MAX_ENTRIES = 60;

function remember(url: string, payload: CatalogPagePayload | null): void {
  if (cache.size >= MAX_ENTRIES) {
    const oldest = [...cache.entries()].sort((first, second) => first[1].at - second[1].at)[0];
    if (oldest) cache.delete(oldest[0]);
  }
  cache.set(url, { at: Date.now(), payload });
}

export async function fetchCatalogPage(
  url: string,
  signal?: AbortSignal,
): Promise<CatalogPagePayload | null> {
  if (!/^https?:\/\//i.test(url)) return null;

  const cached = cache.get(url);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.payload;
  const pending = inFlight.get(url);
  if (pending) return pending;

  const promise = (async (): Promise<CatalogPagePayload | null> => {
    try {
      if (isTauri()) {
        const payload = await invoke<CatalogPagePayload>("fetch_catalog_page", { url });
        const value = payload?.html ? payload : null;
        remember(url, value);
        return value;
      }

      const endpoint = new URL("/api/catalog-page", window.location.origin);
      endpoint.searchParams.set("url", url);
      const controller = new AbortController();
      const abortParent = () => controller.abort();
      if (signal?.aborted) controller.abort();
      else signal?.addEventListener("abort", abortParent, { once: true });
      const timeout = window.setTimeout(() => controller.abort(), 9000);

      try {
        const response = await fetch(endpoint.toString(), {
          signal: controller.signal,
          headers: { Accept: "application/json" },
        });
        const contentType = response.headers.get("content-type") ?? "";
        if (!response.ok || !contentType.includes("application/json")) {
          remember(url, null);
          return null;
        }
        const data = (await response.json()) as { pageUrl?: unknown; html?: unknown };
        if (typeof data.html !== "string" || !data.html) {
          remember(url, null);
          return null;
        }
        const value = {
          pageUrl: typeof data.pageUrl === "string" ? data.pageUrl : url,
          html: data.html,
        };
        remember(url, value);
        return value;
      } finally {
        window.clearTimeout(timeout);
        signal?.removeEventListener("abort", abortParent);
      }
    } catch {
      // A failed page read is not fatal: other candidates may still work.
      return null;
    } finally {
      inFlight.delete(url);
    }
  })();

  inFlight.set(url, promise);
  return promise;
}

export type CatalogProbe =
  | { kind: "media"; url: string; mediaUrl: string; contentType: string }
  | { kind: "json" | "html"; url: string; body: string; contentType: string };

type RawProbePayload = {
  kind?: unknown;
  url?: unknown;
  contentType?: unknown;
  mediaUrl?: unknown;
  body?: unknown;
};

function toProbe(data: RawProbePayload | null): CatalogProbe | null {
  if (!data || typeof data.kind !== "string") return null;
  const url = typeof data.url === "string" ? data.url : "";
  const contentType = typeof data.contentType === "string" ? data.contentType : "";
  if (data.kind === "media") {
    const mediaUrl = typeof data.mediaUrl === "string" ? data.mediaUrl : "";
    if (!/^https?:\/\//i.test(mediaUrl)) return null;
    return { kind: "media", url: url || mediaUrl, mediaUrl, contentType };
  }
  if (data.kind === "json" || data.kind === "html") {
    const body = typeof data.body === "string" ? data.body : "";
    if (!body) return null;
    return { kind: data.kind, url: url, body, contentType };
  }
  return null;
}

/**
 * Inspect one catalogue URL without downloading the media: does it answer with
 * audio, with a player API (JSON) or with another page? Used for the download /
 * play endpoints that track pages expose.
 */
export async function probeCatalogMedia(
  url: string,
  signal?: AbortSignal,
): Promise<CatalogProbe | null> {
  if (!/^https?:\/\//i.test(url)) return null;

  try {
    if (isTauri()) {
      const payload = await invoke<RawProbePayload>("probe_catalog_media", { url });
      return toProbe(payload);
    }

    const endpoint = new URL("/api/catalog-probe", window.location.origin);
    endpoint.searchParams.set("url", url);
    const controller = new AbortController();
    const abortParent = () => controller.abort();
    if (signal?.aborted) controller.abort();
    else signal?.addEventListener("abort", abortParent, { once: true });
    const timeout = window.setTimeout(() => controller.abort(), 9000);

    try {
      const response = await fetch(endpoint.toString(), {
        signal: controller.signal,
        headers: { Accept: "application/json" },
      });
      const contentType = response.headers.get("content-type") ?? "";
      if (!contentType.includes("application/json")) return null;
      const data = (await response.json()) as RawProbePayload;
      if (!response.ok) return null;
      return toProbe(data);
    } finally {
      window.clearTimeout(timeout);
      signal?.removeEventListener("abort", abortParent);
    }
  } catch {
    return null;
  }
}
