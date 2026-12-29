interface D1Result<T> {
  results?: T[];
  success?: boolean;
}

interface D1Statement {
  bind(...values: unknown[]): D1Statement;
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>;
  run(): Promise<{ success?: boolean }>;
}

interface D1Database {
  prepare(query: string): D1Statement;
}

interface Env {
  DB?: D1Database;
}

type PagesContext = {
  request: Request;
  env: Env;
};

type ChartEventType = "view" | "like" | "unlike";

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

function cleanText(value: unknown, max: number): string {
  return typeof value === "string"
    ? value.replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, max)
    : "";
}

function validViewerId(value: unknown): value is string {
  return typeof value === "string" && /^viewer-[a-zA-Z0-9-]{12,100}$/.test(value);
}

function validTrackId(value: unknown): value is string {
  return typeof value === "string" && /^track-[a-z0-9]{3,20}$/.test(value);
}

export const onRequest = async ({ request, env }: PagesContext): Promise<Response> => {
  if (!env.DB) return json({ error: "Fan chart storage is not configured. Add the Cloudflare D1 binding named DB." }, 503);

  const url = new URL(request.url);
  if (request.method === "GET") {
    const monthKey = url.searchParams.get("month") ?? new Date().toISOString().slice(0, 7);
    const viewerId = url.searchParams.get("viewerId") ?? "";
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(monthKey)) return json({ error: "Invalid month key." }, 400);
    if (!validViewerId(viewerId)) return json({ error: "Invalid viewer id." }, 400);

    const result = await env.DB.prepare(`
      SELECT
        t.id,
        t.title,
        t.artist,
        t.artwork_url AS artworkUrl,
        COUNT(DISTINCT CASE WHEN e.event_type = 'view' THEN e.viewer_id END) AS views,
        COUNT(DISTINCT CASE WHEN e.event_type = 'like' THEN e.viewer_id END) AS likes,
        CASE WHEN COUNT(DISTINCT CASE WHEN e.event_type = 'like' AND e.viewer_id = ? THEN e.viewer_id END) > 0 THEN 1 ELSE 0 END AS likedByViewer
      FROM fan_chart_tracks t
      INNER JOIN fan_chart_events e ON e.track_id = t.id
      WHERE e.month_key = ?
      GROUP BY t.id, t.title, t.artist, t.artwork_url
      ORDER BY (views + likes * 5) DESC, likes DESC, views DESC, t.title COLLATE NOCASE ASC
      LIMIT 100
    `).bind(viewerId, monthKey).all<{
      id: string;
      title: string;
      artist: string;
      artworkUrl?: string;
      views: number;
      likes: number;
      likedByViewer: number;
    }>();

    const entries = (result.results ?? []).map((entry) => ({
      ...entry,
      views: Number(entry.views ?? 0),
      likes: Number(entry.likes ?? 0),
      score: Number(entry.views ?? 0) + Number(entry.likes ?? 0) * 5,
      likedByViewer: Number(entry.likedByViewer ?? 0) > 0,
    }));
    return json({ monthKey, entries, formula: "unique monthly views + 5 × unique monthly likes" });
  }

  if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > 4096) return json({ error: "Payload too large." }, 413);

  let payload: {
    type?: ChartEventType;
    viewerId?: string;
    track?: { id?: string; title?: string; artist?: string; artworkUrl?: string };
  };
  try {
    payload = await request.json() as typeof payload;
  } catch {
    return json({ error: "Invalid JSON." }, 400);
  }

  if (!["view", "like", "unlike"].includes(String(payload.type))) return json({ error: "Invalid event type." }, 400);
  if (!validViewerId(payload.viewerId)) return json({ error: "Invalid viewer id." }, 400);

  const id = payload.track?.id;
  const title = cleanText(payload.track?.title, 180);
  const artist = cleanText(payload.track?.artist, 140);
  const artworkUrl = cleanText(payload.track?.artworkUrl, 700);
  if (!validTrackId(id) || !title || !artist) return json({ error: "Invalid track metadata." }, 400);
  if (artworkUrl && !/^https:\/\//i.test(artworkUrl)) return json({ error: "Artwork must use HTTPS." }, 400);

  const monthKey = new Date().toISOString().slice(0, 7);
  const now = Date.now();
  await env.DB.prepare(`
    INSERT INTO fan_chart_tracks (id, title, artist, artwork_url, updated_at)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      title = excluded.title,
      artist = excluded.artist,
      artwork_url = COALESCE(excluded.artwork_url, fan_chart_tracks.artwork_url),
      updated_at = excluded.updated_at
  `).bind(id, title, artist, artworkUrl || null, now).run();

  if (payload.type === "unlike") {
    await env.DB.prepare(`
      DELETE FROM fan_chart_events
      WHERE month_key = ? AND track_id = ? AND viewer_id = ? AND event_type = 'like'
    `).bind(monthKey, id, payload.viewerId).run();
  } else {
    await env.DB.prepare(`
      INSERT OR IGNORE INTO fan_chart_events (month_key, track_id, viewer_id, event_type, created_at)
      VALUES (?, ?, ?, ?, ?)
    `).bind(monthKey, id, payload.viewerId, payload.type, now).run();
  }

  return json({ ok: true, monthKey });
};
