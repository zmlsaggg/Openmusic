/**
 * Keyless 30-second preview resolver.
 *
 * Chart entries that come from Apple's storefront feed have no audio attached.
 * When a full track cannot be found in any source, the player falls back to the
 * public iTunes preview so a click still produces sound.
 */

type PagesContext = { request: Request };

const CACHE = new Map<string, { expiresAt: number; previewUrl: string | null }>();
const MAX_ENTRIES = 400;

function json(data: unknown, status = 200, cacheSeconds = 0): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": `public, max-age=${cacheSeconds}, s-maxage=${cacheSeconds}`,
      "X-Content-Type-Options": "nosniff",
    },
  });
}

function httpsUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

export const onRequestGet = async ({ request }: PagesContext): Promise<Response> => {
  const url = new URL(request.url);
  const artist = (url.searchParams.get("artist") ?? "").trim().slice(0, 140);
  const title = (url.searchParams.get("title") ?? "").trim().slice(0, 180);
  const term = [artist, title].filter(Boolean).join(" ");
  if (term.length < 2) return json({ previewUrl: null }, 400, 0);

  const cached = CACHE.get(term);
  if (cached && cached.expiresAt > Date.now()) {
    return json({ previewUrl: cached.previewUrl }, 200, 86400);
  }

  let previewUrl: string | null = null;
  try {
    const search = new URLSearchParams({ term, entity: "song", limit: "5", media: "music" });
    const response = await fetch("https://itunes.apple.com/search?" + search.toString(), {
      headers: { Accept: "application/json", "User-Agent": "OpenMusic/1.0 (+preview)" },
    });
    if (response.ok) {
      const payload = (await response.json()) as { results?: Array<{ previewUrl?: string }> };
      previewUrl = (payload.results ?? []).map((item) => httpsUrl(item.previewUrl)).find(Boolean) ?? null;
    }
  } catch {
    previewUrl = null;
  }

  if (CACHE.size >= MAX_ENTRIES) CACHE.clear();
  CACHE.set(term, { expiresAt: Date.now() + 24 * 60 * 60 * 1000, previewUrl });
  return json({ previewUrl }, 200, 86400);
};
