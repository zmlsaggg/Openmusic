# OpenMusic

**One search. Many versions. Multiple sources.**

OpenMusic is a modern, multiplatform music discovery client. Search once and compare available versions of a recording across independent sources: original releases, remasters, live recordings, acoustic versions, remixes and covers.

## Project status

The initial React/Vite client lives in `apps/web`. It is a front-end prototype powered by clearly labelled demo data. No real provider, catalogue database or audio stream is connected yet.

## Start locally

1. Download and extract `openmusic-starter.zip`.
2. Open the extracted `openmusic-starter` folder in a terminal.
3. Use Node.js 22 or newer.

```bash
npm install
npm run dev
```

Build and type-check:

```bash
npm run typecheck
npm run build
```

## Product direction

- **Multi-source first:** no single streaming service owns the catalogue.
- **One search, many versions:** group alternate editions and recordings of the same composition.
- **Metadata before media:** index metadata and source references; do not mirror audio by default.
- **Honest availability:** distinguish playable streams, previews, external links and unavailable items.
- **Multiplatform:** web/PWA first, then desktop and mobile shells.
- **Provider-based:** add sources through isolated adapters with declared capabilities and restrictions.

## Planned stack

- React + TypeScript + Vite for the shared client.
- PWA for browser and mobile-web access.
- Tauri 2 desktop shell and Capacitor mobile shell after the web MVP.
- Fastify + PostgreSQL for the catalogue API and metadata index.
- Separate provider adapters and scheduled indexing workers.

## Yandex Music

Yandex Music may be an optional provider or fallback for authorized metadata/playback routes. It will not be the master catalogue or the source of truth. OpenMusic will not bypass subscriptions, DRM, authentication or regional restrictions.

## Milestones

1. Responsive music-client UI and shared player state.
2. Provider SDK and source capability contract.
3. First permitted metadata and playback sources.
4. Canonical catalogue, track-variant grouping and deduplication.
5. Queue, resilient playback and source fallback.
6. PWA, desktop and mobile packaging.

See [docs/architecture.md](docs/architecture.md) and [docs/provider-policy.md](docs/provider-policy.md).

## Releases

Pushing a version tag such as `v0.1.1` automatically runs the release workflow:
it type-checks the client, builds the production web bundle, publishes a GitHub Release,
and attaches the deployable web ZIP plus a SHA-256 checksum.

The first release, `v0.1.0`, is published. To publish a release manually,
open **Actions → Release → Run workflow**, enter the next version (currently
`v0.1.1`) and select `main`. The workflow creates the tag if needed and
publishes the release. Alternatively, push a `v*` tag to publish automatically.
