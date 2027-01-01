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

A single public video can be imported by URL through YouTube oEmbed without an API key, and video search needs no key either: the public search page is read for video ids and the best match is played. A playlist can be imported with a free YouTube Data API v3 key, subject to the standard API quota. Playback always remains in YouTube's official embedded player; OpenMusic does not extract the media stream.

## Full-track search and playback

- Audius streams through its official API. Openverse is filtered to CC0, CC-BY, CC-BY-SA and Public Domain Mark audio; ccMixter uses its public Query API with a CC-BY filter. Internet Archive results require an explicit Creative Commons/public-domain licence.
- YouTube and SoundCloud playback stays in their official embedded players.
- OpenSubsonic/Navidrome provides full-track playback from a library the listener controls.
- Free To Use is not enabled as a player source: its licence is limited to user-generated content and excludes use inside a digital product.

OpenMusic registers 55 MP3/community catalogue candidates. The 14 earlier catalogue integrations remain enabled by default, together with Musify, MP3UK, Muzze, MP3Phoenix, Vol.az, Muzokey, MP3.pm and Muzub. The rest can be enabled in Settings. Desktop search uses a native Tauri request path; the web build uses same-origin Cloudflare Pages Functions. Both inspect public search forms and robots.txt, restrict requests to allowlisted hosts and keep the original catalogue page as the playback target. These results are not direct MP3 streams: the source site must permit embedding and may require its own Play button. Registry membership does not guarantee that each site's current search form works. See [the catalogue network notes](docs/mp3-catalog-sources.md).

## Monthly fan chart

The dedicated **Чарт** tab ranks tracks by unique monthly views + five points per unique monthly like. The period rolls over monthly in UTC. The current leader is featured on the home page with profanity censored in the displayed title/artist. The client provides a device-local preview; a shared cross-user chart requires the Cloudflare D1 migration and a Pages binding named `DB`. An anonymous localStorage viewer ID is a lightweight deduplication mechanism, not strong anti-fraud identity. See [fan chart setup](docs/fan-chart.md).

## Personalized Wave & Radio

The Wave is a hybrid recommender (`apps/web/src/recommendations.ts`), not a shuffled list:

- **Behavioral profile** — likes, playlist additions, completions, plays, skips and dislikes are folded into a 24-day half-life weighted profile, so recent taste dominates without discarding history.
- **Content space** — every track is projected into an IDF-weighted feature space built from tags, moods, genres, artist, album, era, tempo and title tokens. IDF keeps generic tags such as `electronic` from swamping specific ones, and metadata-free imported libraries still get artist/album/title signal.
- **kNN neighbours** — similarity to the listener's strongest positive tracks captures narrow taste clusters that a single centroid would flatten.
- **Co-occurrence** — playlist and session co-occurrence adds material that travelled with the tracks you actually keep.
- **Radio transitions** — the **Радио** mode walks the similarity graph from the current seed, re-seeding each step so consecutive tracks stay coherent.
- **MMR re-ranking** — diversity, artist spacing and controlled exploration stop the queue from becoming one artist on repeat.
- **Listening depth** — completed plays, long dwell sessions and early skips are recorded as separate weighted events, so a track that keeps someone for two minutes counts more than one that was skipped after ten seconds.

The wave lives in the centre of the home page instead of a separate tab. One play button starts a continuous station, and the mode switch is a real ranking switch: **Волна**, **Ваш вкус**, **Открытия**, **Проверенное** and **Радио** re-weight taste similarity, artist affinity, popularity, exploration and novelty. `#/wave` still works and simply opens the home wave block.

Every row carries a human-readable reason (`похоже на …`, `рядом в плейлисте …`, `новое для тебя`) derived from the features that actually drove its score.

## Charts and the home shelves

Home shelves are not hardcoded. `functions/api/charts.ts` aggregates keyless public charts behind a same-origin endpoint, mirrored by a Vite dev middleware:

- **Мир** — Deezer's public chart (metadata only).
- **Страна** — Apple's `most-played` storefront feed for the listener's own country, detected once via keyless IP geolocation (`apps/web/src/locale.ts`) and switchable on the charts page.
- **Жанры** — Deezer genre charts (pop, hip-hop, rock, dance, R&B, alternative, electronic, metal, jazz, classical, reggae, folk, soul, latin, soundtracks).

The pool also includes live, keyless Audius trending tracks (`apps/web/src/liveCatalog.ts`), which ship real artwork and playable full streams. Chart rows resolve a full-length source on click. Previews are never played: if a track has no full-length stream, the player says so instead of running a 30-second demo.

Catalogue tracks are resolved into our own player: the artist/title is matched against the full-length providers, and the verified stream plays inline while the catalogue name stays in the status line. Only when nothing playable exists does the source panel appear.

The wave works like a radio station: each candidate is resolved before it reaches the player, unplayable ones are skipped silently, a failing stream is swapped for another provider first, and the next track is prefetched while the current one plays.

Playback rules that keep the player honest:

- Audio is played by a plain HTML audio element. Streams are never routed through a Web Audio graph, because a cross-origin CDN without CORS headers (or a suspended `AudioContext`) turns that into silence while the UI claims it is playing.
- The first user gesture unlocks the element, and a playback blocked by the autoplay policy is retried muted-then-unmuted, so a track that starts after an async provider search still plays.
- Catalogue pages that forbid framing are no longer embedded as an empty player: the player panel explains it and offers the original page, opened through the native `open_external` command in the desktop build.
- ccMixter is read through its JSON API, so it contributes real CC-BY audio files instead of page links.

## Playability checks

Provider search no longer hands the player URLs that cannot play. `apps/web/src/playability.ts` probes every audio candidate during the search request itself with a muted, metadata-only `HTMLAudioElement` (not subject to CORS), drops dead streams, ranks verified ones first and reports how many were checked. Playback failures are remembered for the session, so the fallback chain skips them instantly. Embedded YouTube/SoundCloud/site players are left untouched.

## Cover artwork

Tracks no longer render two-letter placeholders. `apps/web/src/artwork.ts` resolves real per-track covers from the keyless **iTunes Search API** (CORS-enabled, no key or signup, cover files on Apple's `mzstatic` CDN), upscaling the `100x100bb` path segment to `600x600bb` for crisp tiles. Results are cached in `localStorage` for 90 days, lookups are throttled to 3 concurrent requests, and title/artist similarity scoring penalises remixes and covers so the right sleeve is chosen. When the browser cannot reach Apple directly, the same-origin `/api/artwork` Pages Function (`functions/api/artwork.ts`, mirrored by a Vite dev middleware) performs the lookup server-side.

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

The browser cannot freely crawl arbitrary third-party pages because of CORS. Packaged Tauri builds use the native HTML catalogue command; the web build uses the same-origin Pages Function. For sources that do not expose a compatible public search form, save the page as HTML and import the file, or paste its HTML. The original page URL can be supplied separately.

Audio URLs are only accepted when the page explicitly declares a compatible Creative Commons or public-domain licence, or the provider's documented API permits the stream. This is not a blanket MP3 scraper: OpenMusic does not extract random hidden download links from MP3Party, VipMuz, MuzSky or other catalogues.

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

OpenMusic has a Tauri 2 Android build command and a GitHub Actions workflow that uploads a universal APK. iOS packaging is paused for now; see [Android build instructions](docs/mobile-builds.md).

## Project docs

- [Catalog aggregator implementation plan](docs/catalog-aggregator-plan.md)
- [Architecture](docs/architecture.md)
- [Provider and content policy](docs/provider-policy.md)
- [Playback pipeline](docs/playback.md)
- [Mobile builds](docs/mobile-builds.md)

## Releases

Every merge into `main` that changes the application is published automatically: `.github/workflows/auto-release.yml` takes the newest `vX.Y.Z` tag, increments the patch version and starts `.github/workflows/release.yml`, which builds the Windows NSIS installer and attaches the matching universal Android APK. A missing APK no longer blocks a release — the installer is published on its own.

- **[All releases](https://github.com/zmlsaggg/Openmusic/releases/latest)** — Windows installer and universal Android APK.
- Manual bump: run the `Auto release` workflow with `bump: minor`/`major`, or start `OpenMusic Release` directly with a `tag_name`.
