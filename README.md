# OpenMusic

**One search. Many versions. Multiple sources.**

OpenMusic is a multi-source music discovery and playback client. It can play full-length tracks from supported provider APIs, official embedded players, your own music servers and direct stream URLs you add yourself.

## Current capabilities

- Modern React/Vite client and Windows desktop app built with Tauri 2.
- Full-track provider search: Audius, Jamendo and licensed Internet Archive audio.
- Official YouTube search and embedded playback (requires your own YouTube Data API v3 key for general search).
- SoundCloud public-track search through its official API, filtered to fully playable tracks, with playback in the official SoundCloud widget. Requires an application access token.
- OpenSubsonic/Navidrome-compatible music server connections. Add multiple servers and search their personal libraries.
- Add direct audio URLs that you own or are authorized to play.
- Local profile, likes, history, playlists and recommendation preferences.
- Demo catalogue cards search live providers when selected; they are not fake playable audio files.
- Source selection and fallback are based on matching recordings and actual playback errors.
- OpenMusic never downloads, proxies or mirrors third-party audio.

## Start locally

Use Node.js 22 or newer:

~~~bash
git clone https://github.com/zmlsaggg/Openmusic.git
cd Openmusic
npm install
npm run dev
~~~

Build and type-check:

~~~bash
npm run typecheck
npm run build
~~~

## Sources

| Source | Playback | Setup |
| --- | --- | --- |
| Audius | Full stream when the official API marks a track streamable | Available without a key for read-only search |
| Jamendo | Full stream with per-track Creative Commons attribution | Jamendo Client ID; free API use is non-commercial |
| Internet Archive | Full audio file when the item explicitly identifies a CC/public-domain licence | No key |
| YouTube | Official embedded full-length video/audio player; no stream extraction | YouTube Data API v3 key for general search; a couple of curated example releases are built in |
| SoundCloud | Full playback through official SoundCloud widget for tracks marked playable | SoundCloud application OAuth access token; session-only |
| OpenSubsonic / Navidrome | Direct full-track streaming from your own library | Server URL + API key; supports multiple server instances |
| Your own audio URLs | Direct stream/file URL | Add title, artist and URL in Profile → Sources |

### YouTube

Enable YouTube Data API v3 in your Google Cloud project, create an API key and restrict it to that API and the domains where OpenMusic runs. Paste the key in **Profile → Sources**. The key stays in the current app session.

OpenMusic uses the official YouTube iframe player. Videos that the owner does not allow to be embedded may fail to play; in that case use the visible source link to open the original video on YouTube.

Two quick examples are available in the source settings:
- Платина — Король
- MORGENSHTERN, Элджей — Cadillac

### SoundCloud

Register an app in the [SoundCloud Developer portal](https://developers.soundcloud.com/), then supply an OAuth access token in **Profile → Sources**. SoundCloud currently documents an Artist Pro requirement for app registration. The token is kept only for the current session; access tokens expire after roughly an hour and must be renewed/re-entered as needed.

OpenMusic searches the official API with the `access=playable` filter. Preview-only and blocked tracks are omitted. Playback happens in the official SoundCloud widget with its controls, creator attribution and original-track link; OpenMusic does not extract the MP3/transcoding URL. SoundCloud may require an approved developer app and has rate limits.

### OpenSubsonic / Navidrome

Add one or more music servers under **Profile → Sources**. Enter its base URL and an API key created on that server. OpenMusic checks the connection using the Subsonic API, then uses search3 for catalogue search and stream for playback. The server must allow browser CORS from the OpenMusic origin.

Server addresses and display names are saved locally. API keys remain in memory/session storage and must be entered again after a complete app restart. Use a dedicated, least-privilege API key that can be revoked.

This adapter targets servers that support the OpenSubsonic API-key authentication extension, including Navidrome. Legacy Subsonic servers without API-key support are not guaranteed to connect.

### Direct audio URLs

You can add a direct HTTP(S) stream or audio-file URL to your personal catalogue. Add only content you own or are authorized to access. These sources are stored on the device and are not uploaded to OpenMusic.

### Sources we do not scrape

Search-engine results are not a licence to reuse the audio files they point to. OpenMusic does not scrape Zaycev.Net or random MP3 download pages, reverse-engineer hidden app endpoints, extract private tokens or bypass DRM/subscriptions. A provider can be integrated when it offers a documented API, an explicit agreement or a user-owned server interface that permits playback.

## Playback and fallback

Search runs across enabled providers in parallel. When an audio stream fails to start or does not reach playback within 12 seconds, OpenMusic tries an equivalent recording from another enabled source, matched by title, artist and duration. It does not silently substitute a different song.

Startup timing is learned from real play attempts only where provider terms allow it. Audius does not receive synthetic latency probes because its API terms prohibit availability/performance monitoring.

YouTube videos use YouTube's own player and controls. The browser audio fallback router does not attempt to extract YouTube's media stream.

## Profile and privacy

The profile name, library, likes, history and playlists are local to the current device. There is no OpenMusic account backend or cloud sync yet. API keys for user-owned servers are not persisted to disk; Jamendo Client ID and metadata-only settings are stored locally as needed for the API.

## Recommendations

The local recommendation engine uses likes, recent selections, playlist additions, genres/moods and negative feedback. It runs over the catalogue currently available to the client; it is not a cloud-trained ML model.

## Windows desktop app

OpenMusic uses Tauri 2 and the system WebView2 runtime. Windows builds are distributed as an NSIS setup EXE (current-user installation).

**[Download OpenMusic for Windows — v0.1.4](https://github.com/zmlsaggg/Openmusic/releases/download/v0.1.4/OpenMusic-0.1.4-windows-x64-setup.exe)**

Build locally on Windows:

~~~bash
npm install
npm run desktop:build
~~~

## Releases

GitHub Actions builds the Windows installer when a version tag such as v0.1.4 is pushed, when a publish/** release branch is pushed, or when the Release workflow is started manually. Ordinary pushes to main do not trigger the release workflow.

## Architecture and provider rules

- [Architecture](docs/architecture.md)
- [Provider and content policy](docs/provider-policy.md)
