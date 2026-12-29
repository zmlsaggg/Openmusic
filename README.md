# OpenMusic

**One search. Many versions. Multiple sources.**

OpenMusic is a modern, multiplatform music discovery client. Search once and compare available versions of a recording across independent sources: original releases, remasters, live recordings, acoustic versions, remixes and covers.

## Project status

The React/Vite client lives in `apps/web` and is packaged as a native Windows desktop app with Tauri 2. The current UI is powered by clearly labelled demo data; no real provider, catalogue database or audio stream is connected yet.

## Start locally

1. Clone the repository.
2. Use Node.js 22 or newer.

```bash
git clone https://github.com/zmlsaggg/Openmusic.git
cd Openmusic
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
- Tauri 2 desktop shell for Windows (NSIS `.exe` installer); macOS and Linux packaging can be added next.
- PWA for browser access; mobile packaging remains a later milestone.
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

## Windows desktop app

The desktop app is built with Tauri 2 and uses the system WebView2 runtime. On Windows 10/11 it is distributed as a normal NSIS `.exe` setup installer (current-user installation, no admin rights required by the installer mode).

**[Download OpenMusic for Windows — v0.1.1 (.exe)](https://github.com/zmlsaggg/Openmusic/releases/download/v0.1.1/OpenMusic-0.1.1-windows-x64-setup.exe)**

Run locally:

```bash
npm install
npm run desktop:dev
```

Build the installer on Windows:

```bash
npm run desktop:build
```

The installer is produced under `apps/web/src-tauri/target/release/bundle/nsis/`.

## Releases

GitHub Releases publish a Windows setup executable, not a web ZIP. Push a version tag such as `v0.1.2`, or open **Actions → Release → Run workflow** and enter the version. The workflow builds the Tauri app on a Windows runner and attaches the NSIS `.exe` installer.

The first Windows desktop installer is published as `v0.1.1`.
