# Catalog search and aggregation implementation plan

## Repository analysis

OpenMusic is a TypeScript monorepo: React + Vite in apps/web, Tauri 2 for desktop/mobile, Cloudflare Pages Functions under functions/api, and no .NET solution or C# backend. The implementation therefore stays in TypeScript and Rust rather than introducing an unrelated C# project.

The local profile, playlists, imported collections, likes and play counts remain on the device. Search does not add a cloud account or server-side user tracking.

## Files created

| File | Responsibility |
| --- | --- |
| apps/web/src-tauri/src/catalog.rs | Native Tauri commands for public HTML catalogue search and ccMixter RSS search. Host allowlist, redirects, timeouts, response-size caps, robots.txt rules and cached homepage preflight are enforced here. |
| functions/api/ccmixter-search.ts | Same-origin RSS proxy for the web build; calls the documented ccMixter Query API and limits responses to CC-BY results. |

## Files modified

| File | Responsibility |
| --- | --- |
| apps/web/src/catalog/CatalogNetworkSearch.ts | Central 55-site registry, enabled defaults, native Tauri / Pages API transport, bounded parallel fan-out, track matching and deduplication. |
| apps/web/src/catalog/sources/Mp3CatalogSiteSource.ts | HTML metadata adapter registry extended with additional catalogue domains. It parses public track cards and structured metadata; it does not extract hidden media URLs. |
| apps/web/src-tauri/Cargo.toml | Adds reqwest + rustls, scraper, serde and url for the native request/parser path. |
| apps/web/src-tauri/src/lib.rs | Registers the native catalogue commands with Tauri. |
| functions/api/catalog-search.ts | Expands the Cloudflare Pages source allowlist while retaining same-host redirects, robots checks, size limits and public-form discovery. |
| apps/web/src/providers.ts | Adds Openverse CC0/BY/BY-SA/Public-Domain audio and ccMixter CC-BY results; keeps Audius, Jamendo, Internet Archive, YouTube and user-owned sources. |
| apps/web/src/App.tsx | Combines local and external provider tracks into one Catalog list; removes source status/error clutter from search; persists source toggles in Settings. |
| apps/web/src/styles.css | Adds compact provider rows and source toggles for Settings. |
| README.md, docs/architecture.md, docs/mp3-catalog-sources.md | Documents the actual runtime boundary, sources and limitations. |

## Search flow

~~~text
Search input
   |
   +--> Full-track APIs: Audius / Openverse / ccMixter / Jamendo /
   |    Internet Archive / YouTube / connected OpenSubsonic
   |
   +--> Enabled HTML catalogues (bounded parallel fan-out)
           |
           +--> Tauri: native Rust command (desktop/mobile)
           |
           +--> Web: Cloudflare Pages Function
           |
           +--> parse HTML cards / Schema.org / OpenGraph
   |
   +--> match score + Artist/Title dedupe
   |
   +--> one Catalog list -> playback router
~~~

All enabled HTML sources are queried. The client no longer stops catalogue search merely because Audius or another API found an exact-looking result. The fan-out is bounded to ten simultaneous sites so a long candidate list does not create an unbounded burst.

## HTML archive rules

The HTML catalogue adapter reads visible card metadata, Schema.org/JSON-LD and OpenGraph values. It retains the original public track page as the playback target. It does not harvest hidden MP3 URLs, bypass login/anti-bot barriers, rotate proxies, solve CAPTCHAs or mirror copyrighted files.

For a source page to appear in automated search, it must have a public search form that can be discovered on its homepage and a search path allowed by its robots.txt. A registry entry is not a guarantee that a site is currently online or compatible.

## Tauri vs. web transport

The previous implementation built /api/catalog-search from window.location.origin. In a packaged Tauri app that origin is tauri.localhost, where the Cloudflare Pages Function does not exist. The app therefore received the SPA HTML document and attempted to parse <!doctype html> as JSON.

Tauri now invokes a native command instead. The command:
- accepts only known catalogue IDs and 2–120 character queries;
- fetches the source homepage and robots.txt;
- caches the preflight data for five minutes;
- discovers a public GET/POST search form;
- submits only to the same registrable host;
- rejects cross-host redirects, non-HTML responses and pages larger than 1.5 MB;
- uses bounded network timeouts and no cookies or credentials.

The web build continues to use the Pages Function. The client validates the response content type before parsing JSON, so an SPA fallback cannot become a repeated JSON parse error.

## Additional licensed audio APIs

- Openverse: public audio search API; results are accepted only for CC0, CC-BY, CC-BY-SA and Public Domain Mark licences with a valid media URL and creator/landing-page metadata.
- ccMixter: public ccHost Query API RSS search, restricted to Attribution (lic=by) results. Playback stays on the original ccMixter page. The API has a same-origin Pages proxy for web and a native Tauri command for desktop.

These API adapters are separate from the MP3/community HTML catalogues. They do not imply that any arbitrary catalogue MP3 is licensed for redistribution.

## Track state and ranking

totalPopularity = local plays + weighted external metrics from active sources

Only active sources contribute external metrics. CORS/network denial is not proof that a source is dead; it remains degraded or is omitted from the current search. A metadata card without a confirmed stream is not presented as a verified direct audio file.

## Verification checklist

1. Confirm packaged Tauri search invokes search_catalog, not tauri.localhost/api/catalog-search.
2. Confirm HTML responses are never passed to response.json().
3. Search a title present in Audius and ensure HTML sources are still queried.
4. Search across several enabled HTML sources and confirm duplicate Artist + Title rows collapse.
5. Disable a source in Settings, search again, and confirm it is skipped; restart the app and confirm the toggle persists.
6. Confirm a blocked/empty source does not generate repeated error lines in the search UI.
7. Confirm Openverse only returns accepted licences and displays creator/source attribution.
8. Confirm ccMixter queries use the public Query API and CC-BY filter; playback remains on the original page.
9. Confirm no HTML adapter extracts hidden audio URLs or changes source-site access controls.
10. Run web typecheck/build and Windows Tauri build in CI.
