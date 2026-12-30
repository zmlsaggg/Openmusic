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

export default defineConfig({
  plugins: [react(), artworkEndpoint()],
  server: {
    host: "0.0.0.0",
    port: 1420,
    strictPort: true,
    // Allow the hosted preview origin to reach the dev server.
    allowedHosts: true,
    cors: true,
  },
});
