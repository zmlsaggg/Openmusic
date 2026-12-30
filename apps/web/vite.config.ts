import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

/**
 * Dev/preview twin of the production `/api/artwork` Pages Function.
 * Lets the cover resolver's same-origin fallback work under `vite dev`, even
 * when the browser cannot call the iTunes Search API directly (CORS, sandboxed
 * iframe, rate limiting).
 */
function artworkEndpoint(): Plugin {
  return {
    name: "openmusic-artwork-endpoint",
    configureServer(server) {
      server.middlewares.use("/api/artwork", async (request, response) => {
        const url = new URL(request.url ?? "", "http://localhost");
        const artist = (url.searchParams.get("artist") ?? "").trim();
        const title = (url.searchParams.get("title") ?? "").trim();
        const album = (url.searchParams.get("album") ?? "").trim();
        response.setHeader("Content-Type", "application/json; charset=utf-8");
        if (!title && !artist) {
          response.statusCode = 400;
          response.end(JSON.stringify({ artworkUrl: null, error: "artist or title required" }));
          return;
        }

        try {
          const search = new URLSearchParams({
            term: [artist, title, album].filter(Boolean).join(" "),
            entity: "song",
            limit: "5",
            media: "music",
          });
          const upstream = await fetch("https://itunes.apple.com/search?" + search.toString(), {
            headers: { Accept: "application/json", "User-Agent": "OpenMusic/1.0" },
          });
          const payload = upstream.ok
            ? (await upstream.json()) as { results?: Array<{ artworkUrl100?: string }> }
            : { results: [] };
          const artwork = payload.results?.find((item) => item.artworkUrl100)?.artworkUrl100 ?? null;
          const artworkUrl = artwork
            ? artwork.replace(/\/\d+x\d+bb\.(jpg|png|webp)$/i, "/600x600bb.$1")
            : null;
          response.setHeader("Cache-Control", "public, max-age=86400");
          response.end(JSON.stringify({ artworkUrl }));
        } catch {
          response.statusCode = 502;
          response.end(JSON.stringify({ artworkUrl: null, error: "lookup failed" }));
        }
      });
    },
  };
}


/**
 * Dev/preview twin of the `/api/charts` and `/api/preview` Pages Functions so
 * the home shelves and the 30s preview fallback work under `vite dev`.
 */
function chartsEndpoints(): Plugin {
  const send = (response: import("http").ServerResponse, data: unknown, status = 200, cache = 0) => {
    response.statusCode = status;
    response.setHeader("Content-Type", "application/json; charset=utf-8");
    response.setHeader("Cache-Control", "public, max-age=" + cache);
    response.end(JSON.stringify(data));
  };

  const getJson = async <T,>(url: string): Promise<T | null> => {
    try {
      const upstream = await fetch(url, { headers: { Accept: "application/json", "User-Agent": "OpenMusic/1.0" } });
      if (!upstream.ok) return null;
      return (await upstream.json()) as T;
    } catch {
      return null;
    }
  };

  return {
    name: "openmusic-charts-endpoints",
    configureServer(server) {
      server.middlewares.use("/api/charts", async (request, response) => {
        const url = new URL(request.url ?? "", "http://localhost");
        const scope = (url.searchParams.get("scope") ?? "world").toLowerCase();
        const country = (url.searchParams.get("country") ?? "us").toLowerCase();
        const limit = Math.min(60, Math.max(5, Number(url.searchParams.get("limit")) || 30));

        if (scope === "local") {
          const payload = await getJson<{ feed?: { results?: Array<Record<string, unknown>> } }>(
            "https://rss.applemarketingtools.com/api/v2/" + country + "/music/most-played/" + limit + "/songs.json",
          );
          const tracks = (payload?.feed?.results ?? []).map((row, index) => ({
            id: "ap-" + String(row.id ?? index),
            rank: index + 1,
            title: row.name,
            artist: row.artistName,
            artworkUrl: typeof row.artworkUrl100 === "string" ? row.artworkUrl100.replace(/\/\d+x\d+bb\./, "/600x600bb.") : null,
            previewUrl: null,
            genres: (row.genres as Array<{ name?: string }> | undefined)?.map((genre) => genre.name).filter(Boolean) ?? [],
            source: "apple",
            link: row.url,
          }));
          send(response, { scope, country, source: "apple", tracks }, 200, 900);
          return;
        }

        if (scope === "genres") {
          send(response, { scope, genres: [] }, 200, 3600);
          return;
        }

        const payload = await getJson<{ data?: Array<Record<string, any>> }>(
          "https://api.deezer.com/chart/0/tracks?limit=" + limit,
        );
        const tracks = (payload?.data ?? []).map((row, index) => ({
          id: "dz-" + String(row.id ?? index),
          rank: index + 1,
          title: row.title,
          artist: row.artist?.name,
          album: row.album?.title,
          artworkUrl: row.album?.cover_xl ?? row.album?.cover_big ?? null,
          previewUrl: row.preview ?? null,
          durationMs: typeof row.duration === "number" ? row.duration * 1000 : undefined,
          genres: [],
          source: "deezer",
          link: row.id ? "https://www.deezer.com/track/" + row.id : undefined,
        })).filter((track) => track.title && track.artist);
        send(response, { scope, country, source: "deezer", tracks }, 200, 900);
      });

      server.middlewares.use("/api/preview", async (request, response) => {
        const url = new URL(request.url ?? "", "http://localhost");
        const term = [url.searchParams.get("artist"), url.searchParams.get("title")].filter(Boolean).join(" ").trim();
        if (term.length < 2) {
          send(response, { previewUrl: null }, 400);
          return;
        }
        const search = new URLSearchParams({ term, entity: "song", limit: "5", media: "music" });
        const payload = await getJson<{ results?: Array<{ previewUrl?: string }> }>(
          "https://itunes.apple.com/search?" + search.toString(),
        );
        const previewUrl = (payload?.results ?? []).map((item) => item.previewUrl).find((value) => typeof value === "string" && value.startsWith("https://")) ?? null;
        send(response, { previewUrl }, 200, 86400);
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), artworkEndpoint(), chartsEndpoints()],
  server: {
    host: "0.0.0.0",
    port: 1420,
    strictPort: true,
    // Allow the hosted preview origin to reach the dev server.
    allowedHosts: true,
    cors: true,
  },
});
