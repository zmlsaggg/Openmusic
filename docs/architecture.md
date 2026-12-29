# Architecture

## Goal

Keep OpenMusic independent from any single music service. The client searches one combined catalogue across official API providers, user-owned music servers and direct audio URLs explicitly supplied by the user.

~~~text
React / PWA / Tauri clients
          |
   Unified source registry
     /      |       |       \
 Audius  Jamendo  YouTube  Internet Archive
          |
  User-owned server adapters
    /                  \
OpenSubsonic         Direct URL
          |
    Playback router
          |
   Local library + queue
~~~

The server-side catalog API and PostgreSQL index remain planned. Initial live integrations run in the browser and stream media directly from the provider or server; OpenMusic does not proxy or store media.

## Client

- React + TypeScript + Vite.
- Tauri 2 wraps the same frontend in a native Windows desktop window; NSIS produces the installable EXE.
- Local profile name, library, likes, history, playlists and recommendation preferences.
- Source settings support multiple OpenSubsonic servers, official provider credentials and user-supplied direct audio links.
- Demo catalogue cards search live providers when selected; demo metadata is never presented as an actual playable file.

## Provider adapters

Each adapter declares its capabilities and operational rules. Implementations live in apps/web/src/providers.ts:

- Audius: official read-only search and streamable-track endpoint.
- Jamendo: official v3 API and per-track Creative Commons metadata.
- Internet Archive: item metadata search restricted to explicit Creative Commons/public-domain licences.
- YouTube: official Data API v3 search plus an official YouTube iframe player. Video streams are never extracted.
- SoundCloud: official API search filtered to playable tracks, with playback in the SoundCloud Widget and no media-stream extraction.
- OpenSubsonic: user-entered server URLs, API-key connection checks, search3 discovery and stream media retrieval. Compatible implementations such as Navidrome can be added as separate instances.
- Direct URL: a user-entered HTTP(S) stream URL and local metadata. No site crawling or path enumeration.

Server display names and base URLs are stored locally. User server API keys remain in session memory/session storage and are re-entered after a full restart. YouTube and SoundCloud tokens are session-only. Jamendo Client ID is stored locally.

## Playback router

- Search enabled API providers and connected user servers concurrently.
- Group audio fallback variants only when normalized title, artist and duration agree.
- Start with the selected source.
- Switch to an equivalent audio provider on a real playback error or a 12-second startup timeout.
- Record real playback startup time only where provider terms permit it.
- Do not run synthetic pings against Audius: its API Terms prohibit monitoring availability/performance or benchmarking.
- Use the official YouTube embedded player for YouTube results. The audio fallback router never extracts YouTube media URLs.
- Do not proxy or store media files.

The router never substitutes a different song simply because it is similar.

## Catalogue API (planned)

- Fastify API for search, track details, source status and cross-device user library.
- PostgreSQL stores canonical artists, recordings, albums, variants, provider records, availability and provenance.
- A provider-specific ID is never treated as a global track ID.
- Search combines indexed results with optional live provider search.
- Candidate variants are grouped using normalized title/artist, duration tolerance and identifiers such as ISRC when available.

## Planned layout

~~~text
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
~~~
