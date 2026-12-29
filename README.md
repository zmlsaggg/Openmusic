# OpenMusic

**One library. Your playlists from multiple music platforms.**

OpenMusic is a multi-source music library and transfer client. It imports playlists and metadata from services you already use, merges duplicate recordings, ranks tracks and artists, and opens playback in the original provider's supported player.

## Free transfer integrations

| Platform | Import method | Paid dependency |
| --- | --- | --- |
| Spotify | Upload the JSON/CSV files from your official Spotify account data export | None. No Spotify Web API or Premium requirement |
| Yandex Music | Import a public playlist URL; an optional user token can be supplied for private playlists | No paid developer API |
| SoundCloud | Public track and playlist URLs through SoundCloud oEmbed and the official Widget API | None. No Artist Pro API application |
| YouTube / YouTube Music | Single video through public oEmbed; public/unlisted playlists through YouTube Data API | Free standard API quota; a Google API key is needed for playlist listing |

The Spotify adapter imports metadata and original links only. It does not copy audio from Spotify. The SoundCloud adapter uses the public oEmbed/Widget interfaces, not the paid SoundCloud Developer API. The YouTube key is only for playlist enumeration; it does not unlock paid playback.

### Spotify account export

1. Open [Spotify Account Privacy](https://www.spotify.com/account/privacy/).
2. Request the account data export, including playlist data.
3. Extract the downloaded archive.
4. In OpenMusic, open **Перенос музыки**, choose **Spotify JSON / CSV**, then upload the playlist JSON or CSV file.

The imported collection retains track names, artists, album names where available and Spotify links. OpenMusic does not use Spotify's Web API, request a Spotify password, or transfer the audio.

### Yandex Music

Paste a public playlist link in **Перенос музыки** and choose **Яндекс Музыка**. The importer reads playlist metadata through the public playlist endpoint. A user-supplied OAuth token is optional and only useful for playlists that require account access. It is never sent to OpenMusic's own server or saved to disk.

Yandex Music's web API is not a stable, officially supported third-party developer API. Public access can be changed, blocked by CORS or restricted by region. When that happens, import a supported JSON/CSV/HTML export instead.

### SoundCloud

Paste a public track or playlist URL and choose **SoundCloud**. OpenMusic requests the public oEmbed response and uses the official Widget API to enumerate playlist tracks. Playback is through the official SoundCloud embed. No API client secret, Artist Pro subscription or hidden MP3 URL is used.

Private, deleted, region-restricted or non-embeddable tracks may remain unavailable.

### YouTube and YouTube Music

A single public video can be imported by URL through YouTube oEmbed without an API key. A playlist can be imported with a free YouTube Data API v3 key, subject to the standard API quota. Playback always remains in YouTube's official embedded player; OpenMusic does not extract the media stream.

## Full-track search and playback

- Free To Use is **not enabled as a player source**: its free licence is limited to user-generated content and excludes use inside a digital product. It can be reconsidered only if OpenMusic obtains a compatible licence.
- Audius streams through its official API, and Internet Archive results require an explicit Creative Commons/public-domain licence.
- YouTube and SoundCloud playback stays in their official embedded players.
- OpenSubsonic/Navidrome provides full-track playback from a library the listener controls.

OpenMusic also registers 32 MP3/community catalogue candidates. The four user-provided sites and ten priority catalogues are searched through a same-origin HTML form discovered by a Cloudflare Pages Function, subject to each site's `robots.txt`, public availability and same-host redirects. Results use the original catalogue player embedded in OpenMusic; this is not a direct audio stream and cannot suppress advertisements or overcome iframe restrictions. The remaining candidates support HTML metadata import until a safe, source-specific search adapter is added. See [the catalogue network notes](docs/mp3-catalog-sources.md).

## Monthly fan chart

The dedicated **Чарт** tab ranks tracks by unique monthly views + five points per unique monthly like. The period rolls over monthly in UTC. The current leader is featured on the home page with profanity censored in the displayed title/artist. The client provides a device-local preview; a shared cross-user chart requires the Cloudflare D1 migration and a Pages binding named `DB`. An anonymous localStorage viewer ID is a lightweight deduplication mechanism, not strong anti-fraud identity. See [fan chart setup](docs/fan-chart.md).

## Personalized Wave

The Wave now weighs likes, playlists, recency, artist affinity and dislikes, adds controlled exploration, rotates a daily deterministic discovery seed and limits repeated artists/tags for more varied sessions.

## Catalog aggregation

The TypeScript catalog service is implemented in apps/web/src/catalog/:

- IMetadataSource defines the provider adapter contract.
- CatalogAggregatorService selects adapters, imports in parallel, validates source states and merges duplicates by normalized Artist + Title.
- PopularityEngine calculates totalPopularity = local plays + weighted external metrics from active sources.
- Source states are active, degraded and inactive.
- Imported artist chips are sorted by popularity. Selecting an artist opens their profile with the imported track list from all active collections.

### HTML metadata sources

- UniversalHtmlSource reads local HTML snapshots and parses Schema.org MusicRecording/AudioObject, JSON-LD and OpenGraph metadata.
- Mp3ArchiveSource reads metadata from archive-style cards and structured data.
- AudioComMdundoSource reads artist-page and track-card metadata.

The browser cannot freely crawl arbitrary third-party pages: many sites block cross-origin requests through CORS. For those pages, save the page as HTML and import the file, or paste its HTML. The original page URL can be supplied separately.

Audio URLs are only accepted when the page explicitly declares a Creative Commons or public-domain licence. This is not a blanket MP3 scraper: OpenMusic does not extract random download links from MP3Party, VipMuz, MuzSky or other catalogues.

## Other source adapters

- Audius: official read API and streamable-track endpoint.
- Jamendo: official API and per-track Creative Commons attribution. Its free API access is for non-commercial use; remove it from your deployment if your use case is commercial and no agreement is in place.
- Internet Archive: audio items with explicit CC/public-domain licence URLs.
- OpenSubsonic / Navidrome: multiple user-owned servers and full-track access from personal libraries.
- User-supplied direct audio URLs: only for content the user owns or is authorized to play.

## Local profile and privacy

Profile name, imported collections, playlists, likes and local play counts are stored on the current device. No OpenMusic cloud account is required. Personal server credentials and optional Yandex tokens are not uploaded to an OpenMusic backend.

## Development

Use Node.js 22 or newer:

~~~bash
git clone https://github.com/zmlsaggg/Openmusic.git
cd Openmusic
npm install
npm run dev
~~~

Type-check and build:

~~~bash
npm run typecheck
npm run build
~~~

Desktop build:

~~~bash
npm run desktop:build
~~~

## Mobile builds

OpenMusic now has Tauri 2 Android and iOS build commands plus a GitHub Actions workflow for APK/IPA artifacts. Android APK builds run without Apple credentials. A distributable iOS IPA requires Apple signing assets; see [mobile build instructions](docs/mobile-builds.md).

## Project docs

- [Catalog aggregator implementation plan](docs/catalog-aggregator-plan.md)
- [Architecture](docs/architecture.md)
- [Provider and content policy](docs/provider-policy.md)
- [Mobile builds](docs/mobile-builds.md)

## Windows release

**[Download OpenMusic for Windows — v0.1.6](https://github.com/zmlsaggg/Openmusic/releases/download/v0.1.6/OpenMusic-0.1.6-windows-x64-setup.exe)**
