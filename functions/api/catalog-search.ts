type CatalogSite = { id: string; origin: string; host: string };

const SITES: CatalogSite[] = [
  { id: "mp3party", origin: "https://mp3party.net", host: "mp3party.net" },
  { id: "vipmuz-net", origin: "https://vipmuz.net", host: "vipmuz.net" },
  { id: "vipmuzic", origin: "https://vipmuzic.ru", host: "vipmuzic.ru" },
  { id: "muzsky", origin: "https://muzsky.net", host: "muzsky.net" },
  { id: "muzfrog", origin: "https://one.muzfrog.com", host: "muzfrog.com" },
  { id: "muzbab", origin: "https://one.muzbab.net", host: "muzbab.net" },
  { id: "mp3teka", origin: "https://mp3teka.com", host: "mp3teka.com" },
  { id: "soundtivo", origin: "https://soundtivo.com", host: "soundtivo.com" },
  { id: "audset", origin: "https://audset.ru", host: "audset.ru" },
  { id: "tunemir", origin: "https://tunemir.com", host: "tunemir.com" },
  { id: "hitmo", origin: "https://hitmo.club", host: "hitmo.club" },
  { id: "muzfine", origin: "https://muzfine.net", host: "muzfine.net" },
  { id: "zzz-fm", origin: "https://zzz.fm", host: "zzz.fm" },
  { id: "zunor", origin: "https://zunor.net", host: "zunor.net" },
  { id: "musify-club", origin: "https://musify.club", host: "musify.club" },
  { id: "mp3uk", origin: "https://mp3uk.net", host: "mp3uk.net" },
  { id: "muzze", origin: "https://muzze.net", host: "muzze.net" },
  { id: "mp3phoenix", origin: "https://mp3phoenix.net", host: "mp3phoenix.net" },
  { id: "vol-az", origin: "https://vol.az", host: "vol.az" },
  { id: "muzokey", origin: "https://muzokey.net", host: "muzokey.net" },
  { id: "mp3-pm", origin: "https://mp3.pm", host: "mp3.pm" },
  { id: "muzub", origin: "https://muzub.net", host: "muzub.net" },

  { id: "zvyki", origin: "https://zvyki.com", host: "zvyki.com" },
  { id: "soundloud", origin: "https://soundloud.net", host: "soundloud.net" },
  { id: "muzpops", origin: "https://muzpops.net", host: "muzpops.net" },
  { id: "muz-top", origin: "https://muz-top.me", host: "muz-top.me" },
  { id: "trekua", origin: "https://trekua.com", host: "trekua.com" },
  { id: "muz-moscow", origin: "https://muz.moscow", host: "muz.moscow" },
  { id: "minatrix", origin: "https://minatrix.fm", host: "minatrix.fm" },
  { id: "ezov", origin: "https://ezov.net", host: "ezov.net" },
  { id: "muzreload", origin: "https://muzreload.com", host: "muzreload.com" },
  { id: "rivrox", origin: "https://rivrox.com", host: "rivrox.com" },
  { id: "mixfolder", origin: "https://mixfolder.com", host: "mixfolder.com" },
  { id: "showbiza", origin: "https://showbiza.com", host: "showbiza.com" },
  { id: "audiomack", origin: "https://audiomack.com", host: "audiomack.com" },
  { id: "hearthis", origin: "https://hearthis.at", host: "hearthis.at" },
  { id: "mixcloud", origin: "https://mixcloud.com", host: "mixcloud.com" },
  { id: "hasenchat", origin: "https://hasenchat.com", host: "hasenchat.com" },
  { id: "the-wave", origin: "https://thewave-music.com", host: "thewave-music.com" },
  { id: "dogmazic", origin: "https://dogmazic.net", host: "dogmazic.net" },

  { id: "izvuch", origin: "https://i.zvuch.com", host: "i.zvuch.com" },
  { id: "muzmos", origin: "https://muzmos.org", host: "muzmos.org" },
  { id: "muzofond-fm", origin: "https://muzofond.fm", host: "muzofond.fm" },
  { id: "vkmusic", origin: "https://vkmusic.me", host: "vkmusic.me" },
  { id: "mp3kino", origin: "https://mp3kino.net", host: "mp3kino.net" },
  { id: "mp3ru", origin: "https://mp3.ru", host: "mp3.ru" },
  { id: "vip-music", origin: "https://vip-music.net", host: "vip-music.net" },
  { id: "top-hit-ua", origin: "https://top-hit.org.ua", host: "top-hit.org.ua" },
  { id: "allmp3", origin: "https://allmp3.in", host: "allmp3.in" },
  { id: "mp3mag", origin: "https://mp3mag.net", host: "mp3mag.net" },
  { id: "free-music-ws", origin: "https://free-music.ws", host: "free-music.ws" },
  { id: "mp3park", origin: "https://mp3park.net", host: "mp3park.net" },
  { id: "music-fc", origin: "https://music-fc.ru", host: "music-fc.ru" },
  { id: "mp3-pm", origin: "https://mp3.pm", host: "mp3.pm" },
  { id: "lyrics-pesni", origin: "https://lyrics-pesni.com", host: "lyrics-pesni.com" },
  { id: "drivemusic", origin: "https://drivemusic.club", host: "drivemusic.club" },
];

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
        "User-Agent": "OpenMusicCatalogSearch/0.1 (+https://github.com/zmlsaggg/Openmusic)",
        "Accept": "text/html,application/xhtml+xml",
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
  if (declaredLength > 1_500_000 || text.length > 1_500_000) throw new Error("Страница слишком большая");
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

export const onRequest = async ({ request }: { request: Request }): Promise<Response> => {
  const url = new URL(request.url);
  const sourceId = url.searchParams.get("source") ?? "";
  const query = (url.searchParams.get("q") ?? "").trim().slice(0, 120);
  const site = SITES.find((item) => item.id === sourceId);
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
      const [robotsResult, home] = await Promise.all([
        fetchText(origin.origin + "/robots.txt", {
          headers: { "User-Agent": "OpenMusicCatalogSearch/0.1 (+https://github.com/zmlsaggg/Openmusic)" },
        }, requestController.signal, 1800),
        readText(site.origin + "/", {}, requestController.signal, 2600),
      ]);

      let robotsText = "";
      if (robotsResult.response.ok) {
        const robotsUrl = new URL(robotsResult.response.url || origin.origin + "/robots.txt");
        if (robotsUrl.hostname !== origin.hostname && !robotsUrl.hostname.endsWith("." + origin.hostname)) {
          throw new Error("Редирект robots.txt на другой домен заблокирован");
        }
        robotsText = robotsResult.text.slice(0, 100_000);
      } else if (robotsResult.response.status !== 404 && robotsResult.response.status !== 410) {
        throw new Error("Не удалось проверить robots.txt; источник пропущен.");
      }

      preflight = {
        expiresAt: Date.now() + 5 * 60_000,
        robotsText,
        homeHtml: home.text,
      };
      PREFLIGHT_CACHE.set(sourceId, preflight);
      while (PREFLIGHT_CACHE.size > 40) {
        const oldest = PREFLIGHT_CACHE.keys().next().value;
        if (!oldest) break;
        PREFLIGHT_CACHE.delete(oldest);
      }
    }

    const form = buildFormRequest(preflight.homeHtml, site.origin + "/", query);
    if (!form) {
      return json({ sourceId, error: "Не удалось обнаружить доступную HTML-форму поиска на сайте." }, 422);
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