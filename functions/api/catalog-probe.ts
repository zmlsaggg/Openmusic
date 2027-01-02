import { siteForUrl, type CatalogSite } from "./_catalog-sites";

/**
 * Look at what a catalogue URL really returns, for the web build.
 *
 * Track pages on these templates hand the file over through a second request —
 * `/download/123`, `/play/123`, a player API that answers JSON, or a redirect to
 * a CDN. The response is classified instead of downloaded: an audio answer is
 * reported as a media URL (the client probes it), JSON/HTML bodies come back for
 * one more level of parsing.
 */

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "private, max-age=60",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

function robotsAllows(robots: string, path: string): boolean {
  const lines = robots.split(/\r?\n/).map((line) => line.split("#")[0].trim()).filter(Boolean);
  let active = false;
  let matchedRule: { length: number; allow: boolean } | null = null;
  for (const line of lines) {
    const separator = line.indexOf(":");
    if (separator < 0) continue;
    const directive = line.slice(0, separator).trim().toLowerCase();
    const value = line.slice(separator + 1).trim();
    if (directive === "user-agent") {
      active = value === "*" || value.toLowerCase().includes("openmusic");
      continue;
    }
    if (!active || (directive !== "allow" && directive !== "disallow") || !value) continue;
    if (path.startsWith(value) && (!matchedRule || value.length > matchedRule.length)) {
      matchedRule = { length: value.length, allow: directive === "allow" };
    }
  }
  return matchedRule?.allow ?? !matchedRule;
}

const ROBOTS_CACHE = new Map<string, { expiresAt: number; text: string }>();

async function robotsFor(site: CatalogSite, signal: AbortSignal): Promise<string> {
  const cached = ROBOTS_CACHE.get(site.id);
  if (cached && cached.expiresAt > Date.now()) return cached.text;

  try {
    const response = await fetch(site.origin + "/robots.txt", {
      headers: { Accept: "text/plain,*/*;q=0.5" },
      signal,
    });
    const text = response.ok ? (await response.text()).slice(0, 100_000) : "";
    ROBOTS_CACHE.set(site.id, { expiresAt: Date.now() + 10 * 60_000, text });
    return text;
  } catch {
    return cached?.text ?? "";
  }
}

export const onRequest = async ({ request }: { request: Request }): Promise<Response> => {
  const requestUrl = new URL(request.url);
  const target = (requestUrl.searchParams.get("url") ?? "").trim();
  if (!target) return json({ error: "Параметр url обязателен." }, 400);

  const site = siteForUrl(target);
  if (!site) return json({ error: "Этот хост не входит в список источников." }, 404);

  const parsed = new URL(target);
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (request.signal.aborted) controller.abort();
  else request.signal.addEventListener("abort", abort, { once: true });
  const timeout = setTimeout(() => controller.abort(), 9000);

  try {
    const robots = await robotsFor(site, controller.signal);
    if (!robotsAllows(robots, parsed.pathname)) {
      return json({ error: "Страница запрещена правилами robots.txt этого сайта." }, 403);
    }

    const response = await fetch(parsed.toString(), {
      redirect: "manual",
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0 Safari/537.36",
        Accept: "*/*",
        Referer: site.origin + "/",
      },
      signal: controller.signal,
    });

    const contentType = (response.headers.get("content-type") ?? "").toLowerCase();

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (location) {
        const resolved = new URL(location, parsed).toString();
        if (/^https?:/i.test(resolved)) {
          return json({ kind: "media", url: parsed.toString(), contentType, mediaUrl: resolved, body: "" });
        }
      }
      return json({ error: "Источник ответил редиректом " + response.status }, 502);
    }

    if (!response.ok) return json({ error: "Источник ответил HTTP " + response.status }, 502);

    const mediaLike =
      contentType.startsWith("audio/") ||
      contentType.startsWith("video/") ||
      contentType.includes("application/octet-stream") ||
      contentType.includes("mpegurl");

    if (mediaLike) {
      return json({ kind: "media", url: response.url || parsed.toString(), contentType, mediaUrl: parsed.toString(), body: "" });
    }

    const limit = contentType.includes("json") ? 300_000 : 2_500_000;
    const body = (await response.text()).slice(0, limit);

    return json({
      kind: contentType.includes("json") ? "json" : "html",
      url: response.url || parsed.toString(),
      contentType,
      mediaUrl: null,
      body,
    });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Источник недоступен." }, 502);
  } finally {
    clearTimeout(timeout);
    request.signal.removeEventListener("abort", abort);
  }
};
