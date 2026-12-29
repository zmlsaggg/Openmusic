# OpenMusic

**One search. Many versions. Multiple sources.**

OpenMusic is a music discovery and playback client. Search the local demo catalogue and supported external catalogs, compare available recordings, and play full-length streams directly from their providers.

## Current status

- The React/Vite client and Tauri 2 Windows desktop shell are implemented.
- Live full-track search is connected to Audius and Internet Archive.
- Jamendo can be enabled with a personal API Client ID.
- Local demo tracks, likes, history, recommendations and playlists remain available.
- OpenMusic does not host, proxy, mirror, download or cache provider audio.

## Start locally

Use Node.js 22 or newer:

\`\`\`bash
git clone https://github.com/zmlsaggg/Openmusic.git
cd Openmusic
npm install
npm run dev
\`\`\`

Build and type-check:

\`\`\`bash
npm run typecheck
npm run build
\`\`\`

## Music sources

| Source | Full-length playback | Setup |
| --- | --- | --- |
| Audius | Yes, for tracks marked streamable by the official API | Works without a key for read-only search |
| Internet Archive | Yes, only for files attached to items with an explicit Creative Commons or public-domain licence | No key |
| Jamendo | Yes, using the official audio stream field and the track's licence metadata | Add a Jamendo API Client ID in Search → Sources, or set VITE_JAMENDO_CLIENT_ID |

Jamendo's API terms currently limit free API use to non-commercial applications. Contact Jamendo for a commercial licence before monetising OpenMusic. Jamendo content is used according to each track's Creative Commons licence; the app does not offer downloads or offline caching.

Create apps/web/.env.local when you prefer build-time configuration:

\`\`\`dotenv
VITE_JAMENDO_CLIENT_ID=your_client_id
\`\`\`

The Client ID can also be entered directly in the in-app source panel and is stored locally on that device.

### Source fallback

Search requests run against the enabled sources in parallel. When two providers return the same recording, OpenMusic keeps the equivalent full-track variants together. If a selected stream fails to start or does not reach playback within 12 seconds, the player tries the matching track from another provider. A later stream error also triggers a fallback when an equivalent result is available.

Startup time is learned from real playback starts for providers where this measurement is permitted. There are no synthetic ping loops. Audius's API terms prohibit using its API to monitor service availability or performance, so OpenMusic does not run Audius health probes or build a latency score for Audius. Actual playback errors still trigger fallback.

Fallback only happens between confidently matched recordings (title, artist and duration); it never silently substitutes a different song.

### Sources not integrated

Zaycev.Net is not accessed through reverse-engineered mobile-app endpoints or scraped pages. Its published site rules restrict automated extraction when the site does not explicitly provide that access method. A documented integration agreement/API would be needed before adding it as an in-app provider.

SoundCloud and other services can be added through the provider adapter interface when their official API access and full-track playback permissions are available for this application.

## Recommendations

The local recommendation engine considers likes, recent selections, playlist additions, genre and mood metadata, and explicit "not for me" feedback. It operates on the available catalogue; it is not a server-side machine-learning model.

## Windows desktop app

OpenMusic uses Tauri 2 and the system WebView2 runtime. Windows builds are distributed as an NSIS setup EXE (current-user installation).

**[Download OpenMusic for Windows — v0.1.2](https://github.com/zmlsaggg/Openmusic/releases/download/v0.1.2/OpenMusic-0.1.2-windows-x64-setup.exe)**

Run the desktop app locally:

\`\`\`bash
npm install
npm run desktop:dev
\`\`\`

Build locally on Windows:

\`\`\`bash
npm run desktop:build
\`\`\`

The installer is produced under apps/web/src-tauri/target/release/bundle/nsis/.

## Releases

GitHub Actions builds the Windows installer when a version tag such as v0.1.2 is pushed, when a publish/** release branch is pushed, or when the Release workflow is started manually. Ordinary pushes to main do not trigger the release workflow.

## Architecture and policy

- [Architecture](docs/architecture.md)
- [Provider and content policy](docs/provider-policy.md)
