import { siteForUrl, type CatalogSite } from "./_catalog-sites";

/**
 * Read one catalogue page (a track/song page, not a search results page) so the
 * client can pull the audio file that the search results only link to.
 *
 * Safety rules are the same as for the search proxy: allowlisted hosts only,
 * robots.txt respected, same-host redirects only, bounded size and timeouts.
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

  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal.aborted) controller.abort();
  else signal.addEventListener("abort", abort, { once: true });
  const timeout = setTimeout(() => controller.abort(), 1800);
  try {
    const response = await fetch(site.origin + "/robots.txt", {
      headers: { "User-Agent": "OpenMusicCatalogSearch/0.1 (+https://github.com/zmlsaggg/Openmusic)" },
      redirect: "follow",
      signal: controller.signal,
    });
    const text = response.ok ? (await response.text()).slice(0, 100_000) : "";
    ROBOTS_CACHE.set(site.id, { expiresAt: Date.now() + 10 * 60_000, text });
    return text;
  } catch {
    return cached?.text ?? "";
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener("abort", abort);
  }
}

export const onRequest = async ({ request }: { request: Request }): Promise<Response> => {
  const requestUrl = new URL(request.url);
  const target = (requestUrl.searchParams.get("url") ?? "").trim();
  if (!target) return json({ error: "Параметр url обязателен." }, 400);

  const site = siteForUrl(target);
  if (!site) return json({ error: "Этот хост не входит в список источников." }, 404);

  const parsed = new URL(target);
  if (!robotsAllows(await robotsFor(site, request.signal), parsed.pathname)) {
    return json({ error: "Страница запрещена правилами robots.txt этого сайта." }, 403);
  }

  const controller = new AbortController();
  const abortRequest = () => controller.abort();
  if (request.signal.aborted) controller.abort();
  else request.signal.addEventListener("abort", abortRequest, { once: true });
  const timeout = setTimeout(() => controller.abort(), 7000);

  try {
    const response = await fetch(parsed.toString(), {
      redirect: "follow",
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0 Safari/537.36 OpenMusic/0.1",
        Accept: "text/html,application/xhtml+xml",
        "Accept-Language": "ru,en;q=0.8",
      },
      signal: controller.signal,
    });

    if (!response.ok) return json({ error: "Сайт ответил HTTP " + response.status }, 502);

    const finalUrl = new URL(response.url || parsed.toString());
    if (finalUrl.hostname !== parsed.hostname && !finalUrl.hostname.endsWith("." + parsed.hostname)) {
      return json({ error: "Редирект на другой домен заблокирован." }, 502);
    }

    const contentType = response.headers.get("content-type") ?? "";
    if (contentType && !/text\/html|application\/xhtml\+xml/i.test(contentType)) {
      return json({ error: "Страница не является HTML." }, 502);
    }

    const declaredLength = Number(response.headers.get("content-length") ?? 0);
    if (declaredLength > 2_500_000) return json({ error: "Страница слишком большая." }, 502);
    const html = await response.text();
    if (html.length > 2_500_000) return json({ error: "Страница слишком большая." }, 502);

    return json({ pageUrl: finalUrl.toString(), html });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Сайт недоступен." }, 502);
  } finally {
    clearTimeout(timeout);
    request.signal.removeEventListener("abort", abortRequest);
  }
};

