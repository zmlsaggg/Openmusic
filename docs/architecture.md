# Architecture

## Current client

OpenMusic is a React + TypeScript + Vite application wrapped by Tauri 2 for Windows. The browser client owns the local profile, preferences, playlists, imported collections, queue and player state.

## Catalog aggregator

The current client-side catalog aggregator lives under apps/web/src/catalog/:

~~~text
IMetadataSource
    |
    +-- SpotifyExportSource
    +-- YandexPlaylistSource
    +-- SoundCloudEmbedSource
    +-- YouTubePlaylistSource
    +-- UniversalHtmlSource
    +-- Mp3ArchiveSource
    +-- AudioComMdundoSource
    |
CatalogAggregatorService
    |
    +-- source health / validation
    +-- Artist + Title normalization
    +-- duplicate merge / provenance
    +-- PopularityEngine
    |
Imported collections -> Artists -> Artist profile -> Playback router
~~~

### Source adapters

- Spotify: user-owned JSON/CSV export. Metadata and links only.
- Yandex: public playlist metadata via the web playlist endpoint; optional user-supplied OAuth token for private lists.
- SoundCloud: public oEmbed plus official Widget API getSounds; no paid Developer API.
- YouTube: public single-video oEmbed and playlistItems via the free standard Data API quota; official iframe player.
- Universal HTML: Schema.org, JSON-LD and OpenGraph parser for user-supplied HTML.
- MP3 archive: explicitly declared metadata cards; direct media only for explicit CC/public-domain licenses.
- Audio.com/Mdundo style pages: artist and track-card metadata parser.

### Catalog records

Each imported track includes:
- normalized artist/title and a stable local identifier;
- album, duration and artwork where available;
- one or more source records with platform, original URL, embed URL or permitted media URL;
- source health (active, degraded, inactive);
- local play count and external metrics.

The provider's ID is not a canonical track ID. Duplicate recordings are combined by normalized Artist + Title; source provenance is preserved.

### Validation

- Metadata and links are checked after import.
- HEAD is preferred for source pages; a single-byte Range GET is used for permitted media when HEAD is unsupported.
- 401/403/404/410/5xx and empty results disable a source.
- CORS and network denials are marked degraded, not conclusively dead.
- Direct media is accepted only with explicit CC/public-domain permission and a non-zero response length.

### PopularityEngine

totalPopularity is:

~~~text
local plays + weighted metrics from active external sources
~~~

Only metrics from active sources contribute. degraded and inactive sources contribute zero. Artists are sorted by the summed popularity of their imported tracks and have a profile route.

## Playback

SoundCloud and YouTube remain in their own official embedded players. Licensed CC/public-domain URLs and user-owned Navidrome streams use the browser audio element. The existing free providers (Audius and Internet Archive) continue to search/play through their documented interfaces.

## Browser constraints

The UI does not have permission to crawl arbitrary third-party websites. The generic HTML/archive adapters therefore parse a locally uploaded HTML snapshot or pasted HTML. The user can add the original page URL separately. Public Yandex/YouTube endpoints are fetched directly, but their access may be changed by provider-side CORS/API policies.

## Planned backend evolution

The catalog aggregation logic is currently TypeScript and client-side. A future server-side deployment can move the same IMetadataSource contract behind a controlled API, add scheduled indexing and PostgreSQL canonical entities, and isolate source fetches with SSRF protection. It must continue to respect provider terms and licences.
