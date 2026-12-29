# Architecture

## Goal

Keep OpenMusic independent from any single music service. The client searches a unified catalogue; each canonical recording can have multiple source-specific variants. A source may provide metadata, an authorized full stream, a preview, or an external link. The UI must not assume every source can do everything.

\`\`\`text
React / PWA / Tauri clients
          |
     Source registry
     /      |        \\
 Audius  Jamendo   Internet Archive
          |
    Playback router
          |
   Local library + queue
\`\`\`

The server-side catalog API and PostgreSQL index remain planned. The initial live integrations are browser-side, direct-to-provider adapters and do not proxy media through OpenMusic servers.

## Client

- React + TypeScript + Vite.
- Tauri 2 wraps the same frontend in a native Windows desktop window; NSIS produces the installable EXE.
- One shared player state: current item, queue, playback position and volume.
- Source-neutral screens: Discover, My Wave, Search, Library, Favourites, History and Playlists.
- The local recommendation engine uses likes, recent selections, playlist additions, genre/mood tags and explicit negative feedback.

## Provider adapters

Each adapter declares its supported capabilities and operational rules. The current full-track adapters are in apps/web/src/providers.ts:

- Audius: official read-only search and streamable-track endpoint.
- Jamendo: official v3 API, configured with a Client ID, per-track Creative Commons licence and full stream URL.
- Internet Archive: metadata search plus item metadata lookup, restricted to files with an explicit Creative Commons or public-domain licence.

Each result carries provider identity, title, artist, duration, artwork, source page, stream URL and licence metadata where available. Full-track results are kept separate from the local demo catalogue.

## Playback router

- Search enabled providers concurrently.
- Group fallback variants only when normalized title, artist and duration agree.
- Start with the selected provider.
- Switch to an equivalent provider on a real playback error or a 12-second startup timeout.
- Record real playback startup time only where provider terms permit it.
- Do not run synthetic pings against Audius: its API Terms prohibit monitoring availability/performance or benchmarking.
- Do not proxy or store media files. The browser audio element streams directly from the provider.

The router never substitutes a different song simply because it is similar.

## Catalogue API (planned)

- Fastify API for search, track details, source status and cross-device user library.
- PostgreSQL stores canonical artists, recordings, albums, variants, provider records, availability and provenance.
- A provider-specific ID is never treated as a global track ID.
- Search combines indexed results with optional live provider search.
- Candidate variants are grouped using normalized title/artist, duration tolerance and identifiers such as ISRC when available.

## Planned layout

\`\`\`text
apps/
  web/                 React web client / PWA
  desktop/             planned Tauri shell
  mobile/              planned Capacitor shell
services/
  catalog-api/         planned HTTP API
  indexer/             planned scheduled indexing
packages/
  core/                shared catalogue and provider types
  player/              planned shared player package
  provider-sdk/        planned adapter contract
docs/
\`\`\`
