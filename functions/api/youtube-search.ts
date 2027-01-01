/**
 * Keyless YouTube search for the web build.
 *
 * The browser cannot read `youtube.com/results` itself (CORS), so this proxy
 * fetches the public search page and returns its HTML. The client only takes
 * video ids, titles, channels and durations out of it, and playback stays the
 * official `youtube-nocookie.com` embed.
 *
 * Fixed host, fixed path: the only variable is the query, so this is not a proxy
 * for arbitrary URLs.
 */

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "private, max-age=120",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

const MAX_HTML = 2_500_000;

export const onRequest = async ({ request }: { request: Request }): Promise<Response> => {
  const url = new URL(request.url);
  const query = (url.searchParams.get("q") ?? "").trim().slice(0, 120);
  if (query.length < 2) return json({ error: "Параметр q обязателен." }, 400);

  const controller = new AbortController();
  const abort = () => controller.abort();
  if (request.signal.aborted) controller.abort();
  else request.signal.addEventListener("abort", abort, { once: true });
  const timeout = setTimeout(() => controller.abort(), 9000);

  try {
    const target = new URL("https://www.youtube.com/results");
    target.searchParams.set("search_query", query);
    target.searchParams.set("hl", "en");
    target.searchParams.set("gl", "US");

    const response = await fetch(target.toString(), {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml",
        "Accept-Language": "en-US,en;q=0.9",
      },
      signal: controller.signal,
    });

    if (!response.ok) return json({ error: "YouTube ответил HTTP " + response.status }, 502);

    const contentType = response.headers.get("content-type") ?? "";
    if (contentType && !/text\/html/i.test(contentType)) {
      return json({ error: "YouTube вернул не HTML." }, 502);
    }

    const html = await response.text();
    if (!html || html.length > MAX_HTML) return json({ error: "Ответ YouTube слишком большой." }, 502);
    return json({ html });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "YouTube недоступен." }, 502);
  } finally {
    clearTimeout(timeout);
    request.signal.removeEventListener("abort", abort);
  }
};
