import { CATALOG_SITES } from "./_catalog-sites";

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "private, max-age=30",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

function attr(tag: string, name: string): string {
  const expression = new RegExp(name + "\\s*=\\s*([\"'])(.*?)\\1", "i");
  return tag.match(expression)?.[2] ?? "";
}

function decodeEntities(value: string): string {
  return value
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">");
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

async function fetchText(
  url: string,
  init: RequestInit = {},
  parentSignal?: AbortSignal,
  timeoutMs = 3000,
): Promise<{ response: Response; text: string }> {
  const controller = new AbortController();
  const abortFromParent = () => controller.abort();
  if (parentSignal?.aborted) controller.abort();
  else parentSignal?.addEventListener("abort", abortFromParent, { once: true });
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      ...init,
      redirect: "follow",
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0 Safari/537.36",
        "Accept": "text/html,application/xhtml+xml",
        "Accept-Language": "ru,en;q=0.8",
        ...(init.headers ?? {}),
      },
      signal: controller.signal,
    });
    const text = await response.text();
    return { response, text };
  } finally {
    clearTimeout(timeout);
    parentSignal?.removeEventListener("abort", abortFromParent);
  }
}

async function readText(
  url: string,
  init: RequestInit = {},
  parentSignal?: AbortSignal,
  timeoutMs = 3500,
): Promise<{ response: Response; text: string }> {
  const { response, text } = await fetchText(url, init, parentSignal, timeoutMs);
  if (!response.ok) throw new Error("HTTP " + response.status);
  const finalUrl = new URL(response.url || url);
  const requestedUrl = new URL(url);
  if (finalUrl.hostname !== requestedUrl.hostname && !finalUrl.hostname.endsWith("." + requestedUrl.hostname)) {
    throw new Error("Редирект на другой домен заблокирован");
  }
  const type = response.headers.get("content-type") ?? "";
  if (type && !/text\/html|application\/xhtml\+xml/i.test(type)) throw new Error("Источник вернул не HTML");
  const declaredLength = Number(response.headers.get("content-length") ?? 0);
  if (declaredLength > 2_500_000 || text.length > 2_500_000) throw new Error("Страница слишком большая");
  return { response, text };
}

type CachedPreflight = {
  expiresAt: number;
  robotsText: string;
  homeHtml: string;
};

const PREFLIGHT_CACHE = new Map<string, CachedPreflight>();
const SEARCH_CACHE = new Map<string, { expiresAt: number; pageUrl: string; html: string }>();

function rememberSearch(key: string, value: { pageUrl: string; html: string }): void {
  // Avoid retaining unusually large pages in a warm edge isolate.
  if (value.html.length > 400_000) return;
  SEARCH_CACHE.set(key, { ...value, expiresAt: Date.now() + 30_000 });
  while (SEARCH_CACHE.size > 20) {
    const oldest = SEARCH_CACHE.keys().next().value;
    if (!oldest) break;
    SEARCH_CACHE.delete(oldest);
  }
}

function buildFormRequest(html: string, base: string, query: string): { url: string; init: RequestInit } | null {
  const forms = [...html.matchAll(/<form\b[^>]*>[\s\S]*?<\/form>/gi)];
  let best: { score: number; url: string; init: RequestInit } | null = null;

  for (const match of forms) {
    const formHtml = match[0];
    const formTag = formHtml.match(/<form\b[^>]*>/i)?.[0] ?? "";
    const formHint = (attr(formTag, "class") + " " + attr(formTag, "id") + " " + attr(formTag, "role")).toLowerCase();
    const inputs = [...formHtml.matchAll(/<input\b[^>]*>/gi)].map((item) => item[0]);
    const candidates = inputs.map((input) => ({
      input,
      name: attr(input, "name"),
      type: (attr(input, "type") || "text").toLowerCase(),
      hint: (attr(input, "placeholder") + " " + attr(input, "aria-label") + " " + attr(input, "name")).toLowerCase(),
    })).filter((item) => item.name && !["hidden", "submit", "button", "checkbox", "radio"].includes(item.type));
    if (!candidates.length) continue;

    const queryInput = candidates.sort((first, second) => {
      const score = (item: typeof first) =>
        (item.type === "search" ? 10 : 0) +
        (/search|query|song|track|music|story|(^|[^a-z])q($|[^a-z])|(^|[^a-z])s($|[^a-z])/.test(item.hint) ? 5 : 0);
      return score(second) - score(first);
    })[0];
    const queryScore = (queryInput.type === "search" ? 10 : 0) +
      (/search|query|song|track|music|story|(^|[^a-z])q($|[^a-z])|(^|[^a-z])s($|[^a-z])/.test(queryInput.hint) ? 5 : 0);
    if (queryScore === 0 && !/search/i.test(formHint)) continue;

    const method = (attr(formTag, "method") || "get").toUpperCase();
    const action = decodeEntities(attr(formTag, "action") || base);
    let target: URL;
    try { target = new URL(action, base); } catch { continue; }
    const baseHost = new URL(base).hostname;
    if (target.hostname !== baseHost && !target.hostname.endsWith("." + baseHost)) continue;

    const params = new URLSearchParams();
    for (const input of inputs) {
      const name = attr(input, "name");
      const type = (attr(input, "type") || "text").toLowerCase();
      const value = attr(input, "value");
      if (name && type === "hidden") params.set(name, decodeEntities(value));
    }
    params.set(queryInput.name, query);

    const init: RequestInit = method === "POST"
      ? { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: params.toString() }
      : { method: "GET" };
    if (method !== "POST") params.forEach((value, key) => target.searchParams.set(key, value));
    const score = queryScore + (/search/i.test(formHint) ? 2 : 0);
    if (!best || score > best.score) best = { score, url: target.toString(), init };
  }
  return best ? { url: best.url, init: best.init } : null;
}

/**
 * Search URLs worth trying, best guess first. Most of these engines accept
 * `/search?q=`, so a generic list is tried in order and the first page that looks
 * like a result list wins. Homepage form discovery is only the last resort.
 */
const GENERIC_SEARCH_PATHS = [
  "/search?q={q}",
  "/search/?q={q}",
  "/poisk?q={q}",
  "/find?q={q}",
  "/search?text={q}",
  "/search?search={q}",
];

function searchPaths(site: { id: string; searchUrl?: string }): string[] {
  const paths: string[] = [];
  if (site.searchUrl) paths.push(site.searchUrl);
  for (const path of GENERIC_SEARCH_PATHS) {
    if (!paths.includes(path)) paths.push(path);
  }
  return paths;
}

/**
 * A 404 or a homepage has no track links and no media, a real result list has
 * plenty. Used to tell a working template from a lucky 200 response.
 */
function searchPageScore(html: string): number {
  const lower = html.toLowerCase();
  let score = 0;
  for (const needle of ["/song/", "/track/", "/music/", "/mp3/", "data-mp3", "<audio", ".mp3", "duration"]) {
    let index = lower.indexOf(needle);
    let count = 0;
    while (index >= 0 && count < 25) {
      count += 1;
      index = lower.indexOf(needle, index + needle.length);
    }
    score += count;
  }
  return score;
}

export const onRequest = async ({ request }: { request: Request }): Promise<Response> => {
  const url = new URL(request.url);
  const sourceId = url.searchParams.get("source") ?? "";
  const query = (url.searchParams.get("q") ?? "").trim().slice(0, 120);
  const site = CATALOG_SITES.find((item) => item.id === sourceId);
  if (!site) return json({ error: "Unknown or unsupported catalog source." }, 404);
  if (query.length < 2) return json({ error: "Search query must contain at least two characters." }, 400);

  const cacheKey = sourceId + "::" + query.toLocaleLowerCase();
  const cachedSearch = SEARCH_CACHE.get(cacheKey);
  if (cachedSearch && cachedSearch.expiresAt > Date.now()) {
    return json({ sourceId, pageUrl: cachedSearch.pageUrl, html: cachedSearch.html });
  }
  if (cachedSearch) SEARCH_CACHE.delete(cacheKey);

  const requestController = new AbortController();
  const abortRequest = () => requestController.abort();
  if (request.signal.aborted) requestController.abort();
  else request.signal.addEventListener("abort", abortRequest, { once: true });

  try {
    const origin = new URL(site.origin);
    let preflight = PREFLIGHT_CACHE.get(sourceId);
    if (!preflight || preflight.expiresAt <= Date.now()) {
      // robots.txt and the search form are independent. Fetch them concurrently
      // once per warm Worker isolate rather than paying both round trips on every keystroke.
      // Neither robots.txt nor the homepage may take a whole source down: a
      // blocked robots file means "no rules", a broken homepage only costs the
      // form fallback (the search template does not need it).
      const [robotsResult, home] = await Promise.all([
        fetchText(origin.origin + "/robots.txt", {
          headers: { "Accept": "text/plain,*/*;q=0.5" },
        }, requestController.signal, 1800).catch(() => null),
        readText(site.origin + "/", {}, requestController.signal, 2600).catch(() => null),
      ]);

      let robotsText = "";
      if (robotsResult?.response.ok) {
        const robotsUrl = new URL(robotsResult.response.url || origin.origin + "/robots.txt");
        const sameHost = robotsUrl.hostname === origin.hostname || robotsUrl.hostname.endsWith("." + origin.hostname);
        if (sameHost) robotsText = robotsResult.text.slice(0, 100_000);
      }

      preflight = {
        expiresAt: Date.now() + 5 * 60_000,
        robotsText,
        homeHtml: home?.text ?? "",
      };
      PREFLIGHT_CACHE.set(sourceId, preflight);
      while (PREFLIGHT_CACHE.size > 40) {
        const oldest = PREFLIGHT_CACHE.keys().next().value;
        if (!oldest) break;
        PREFLIGHT_CACHE.delete(oldest);
      }
    }

    // 1) A known search URL template is the fastest and most reliable path — no
    //    form scraping, no guessing of parameter names.
    let templateError: string | null = null;
    let best: { score: number; pageUrl: string; html: string } | null = null;

    const started = Date.now();
    const deadline = started + 5000;
    for (const path of searchPaths(site)) {
      if (Date.now() > deadline) break;
      const candidate = new URL(path.replace("{q}", encodeURIComponent(query)), site.origin + "/");
      if (!robotsAllows(preflight.robotsText, candidate.pathname)) continue;
      try {
        const direct = await readText(candidate.toString(), {}, requestController.signal, 4000);
        const pageUrl = direct.response.url || candidate.toString();
        if (direct.text.length < 400 || pageUrl === site.origin + "/") continue;
        const score = searchPageScore(direct.text);
        if (score >= 3) {
          rememberSearch(cacheKey, { pageUrl, html: direct.text });
          return json({ sourceId, pageUrl, html: direct.text });
        }
        if (!best || score > best.score) best = { score, pageUrl, html: direct.text };
      } catch (error) {
        templateError = error instanceof Error ? error.message : "поиск недоступен";
        // Try the next path, then the form below.
      }
    }

    if (best) {
      rememberSearch(cacheKey, { pageUrl: best.pageUrl, html: best.html });
      return json({ sourceId, pageUrl: best.pageUrl, html: best.html });
    }

    // 2) Fall back to discovering the site's own search form — but a source that
    //    already burned its budget must not make the whole sweep wait for it.
    if (Date.now() - started > 7000) {
      return json({ sourceId, error: "Источник не ответил вовремя." }, 504);
    }
    const form = buildFormRequest(preflight.homeHtml, site.origin + "/", query);
    if (!form) {
      return json({
        sourceId,
        error: templateError
          ? "Источник недоступен: " + templateError
          : "Не удалось обнаружить доступную HTML-форму поиска на сайте.",
      }, 422);
    }
    const searchPath = new URL(form.url).pathname;
    if (!robotsAllows(preflight.robotsText, searchPath)) {
      return json({ sourceId, error: "Путь поиска запрещён правилами robots.txt этого сайта." }, 403);
    }

    const search = await readText(form.url, form.init, requestController.signal, 3500);
    const pageUrl = search.response.url || form.url;
    rememberSearch(cacheKey, { pageUrl, html: search.text });
    return json({ sourceId, pageUrl, html: search.text });
  } catch (error) {
    return json({
      sourceId,
      error: error instanceof Error ? error.message : "Каталог временно недоступен.",
    }, 502);
  } finally {
    request.signal.removeEventListener("abort", abortRequest);
  }
};