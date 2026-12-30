export const onRequest = async ({ request }: { request: Request }): Promise<Response> => {
  const requestUrl = new URL(request.url);
  const query = (requestUrl.searchParams.get("q") ?? "").trim().slice(0, 120);
  if (query.length < 2) {
    return new Response(JSON.stringify({ error: "Search query must contain at least two characters." }), {
      status: 400,
      headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
    });
  }

  const target = new URL("https://ccmixter.org/api/query");
  target.searchParams.set("f", "rss");
  target.searchParams.set("search", query);
  target.searchParams.set("search_type", "all");
  target.searchParams.set("lic", "by");
  target.searchParams.set("limit", "12");

  const controller = new AbortController();
  const abortParent = () => controller.abort();
  if (request.signal.aborted) controller.abort();
  else request.signal.addEventListener("abort", abortParent, { once: true });
  const timeout = setTimeout(() => controller.abort(), 6500);

  try {
    const response = await fetch(target, {
      method: "GET",
      redirect: "follow",
      headers: {
        "User-Agent": "OpenMusic/0.1 (+https://github.com/zmlsaggg/Openmusic)",
        Accept: "application/rss+xml,application/xml,text/xml;q=0.9",
      },
      signal: controller.signal,
    });

    if (!response.ok) {
      return new Response(JSON.stringify({ error: "ccMixter returned HTTP " + response.status }), {
        status: 502,
        headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
      });
    }
    const finalUrl = new URL(response.url || target.toString());
    if (finalUrl.hostname !== "ccmixter.org" && !finalUrl.hostname.endsWith(".ccmixter.org")) {
      return new Response(JSON.stringify({ error: "ccMixter redirected to an unsupported host." }), {
        status: 502,
        headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
      });
    }

    const xml = await response.text();
    if (xml.length > 1_000_000) {
      return new Response(JSON.stringify({ error: "ccMixter response is too large." }), {
        status: 502,
        headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
      });
    }
    const type = response.headers.get("content-type") ?? "";
    if (type && !/xml|rss/i.test(type)) {
      return new Response(JSON.stringify({ error: "ccMixter returned an unexpected response type." }), {
        status: 502,
        headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
      });
    }

    return new Response(xml, {
      status: 200,
      headers: {
        "Content-Type": "application/rss+xml; charset=utf-8",
        "Cache-Control": "private, max-age=30",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return new Response(JSON.stringify({ error: error instanceof Error ? error.message : "ccMixter is temporarily unavailable." }), {
      status: 502,
      headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
    });
  } finally {
    clearTimeout(timeout);
    request.signal.removeEventListener("abort", abortParent);
  }
};
