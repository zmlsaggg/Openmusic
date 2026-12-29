# Architecture

## Goal

Keep OpenMusic independent from any single music service. The client searches a unified catalogue; each canonical recording can have multiple source-specific variants. A source may provide metadata, an authorized stream, a preview, or an external link. The UI must not assume every source can do everything.

```text
React / PWA / Tauri / Capacitor clients
                |
          OpenMusic API
                |
       Search + catalogue layer
          /             \
   PostgreSQL        Search index
          |
  Provider registry / job queue
          |
  Source adapters (isolated)
   /       |        |       \
Local    Open     Licensed   Optional
files    catalog  sources    Yandex
```

## Client

- React + TypeScript + Vite, responsive by default.
- Tauri 2 wraps the same web frontend in a native Windows desktop window; NSIS produces the installable `.exe`.
- One shared player state: current item, queue, shuffle, repeat, seek and volume.
- Source-neutral screens: Discover, Search, Library, Favourites, History and Sources.
- A version group represents a canonical recording plus source-specific variants.
- Playback states include `playing`, `buffering`, `paused`, `unavailable` and `external`.

## Catalogue API

- Fastify API for search, track details, source status and user library.
- PostgreSQL stores canonical artists, recordings, albums, variants, provider records, availability and provenance.
- A provider-specific ID is never treated as a global track ID.
- Search combines indexed results with optional live provider search.
- Candidate variants are grouped using normalized title/artist, duration tolerance and identifiers such as ISRC when available. Fuzzy matches remain suggestions until verified.

## Provider adapters

Every adapter declares its supported capabilities and operational rules:

- `search`
- `getTrackMetadata`
- `resolveStream`
- `getPreview`
- `getArtwork`
- `externalLink`
- optional collections and playlists

Adapters also declare authentication requirements, region constraints, rate limits, attribution, permitted cache duration and playback mode.

A link-only source must never be silently treated as a playable stream.

## Initial layout

```text
apps/
  web/                 React web client / PWA
  desktop/             planned Tauri shell
  mobile/              planned Capacitor shell
services/
  catalog-api/         planned HTTP API
  indexer/             planned scheduled indexing
packages/
  core/                shared catalogue and provider types
  player/              planned queue and playback engine
  provider-sdk/        planned adapter contracts
docs/
```

CloudMus is an architectural reference for provider isolation and capability negotiation. OpenMusic starts with its own TypeScript domain contracts and React UI rather than copying CloudMus's Qt interface.
