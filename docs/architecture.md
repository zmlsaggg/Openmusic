# Architecture

## Current client

OpenMusic is a React + TypeScript + Vite application wrapped by Tauri 2 for desktop and Android. The browser client owns the local profile, preferences, playlists, imported collections, queue and player state.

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
    +-- Mp3CatalogSiteSource (55 allowlisted hosts)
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
- YouTube: public video oEmbed and playlist metadata through the official Data API; official iframe player.
- Openverse: public audio search API filtered to CC0, CC-BY, CC-BY-SA and Public Domain Mark; direct media is retained only with creator, landing page and licence metadata.
- ccMixter: public Query API RSS results filtered to CC-BY; playback remains on the original site page.
- Universal HTML: Schema.org, JSON-LD and OpenGraph parser.
- MP3 archive: visible metadata cards; direct media only for explicit CC/public-domain licences.
- Audio.com/Mdundo-style pages: artist and track-card metadata parser.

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
- 401/403/404/410/5xx and empty responses can mark a source inactive.
- CORS and network denials are marked degraded, not conclusively dead.
- Direct media is accepted only with explicit compatible CC/Public Domain permission and a non-zero response length.

### PopularityEngine

totalPopularity = local plays + weighted metrics from active sources

Only metrics from active sources contribute. degraded and inactive sources contribute zero. Artist cards are ordered by the summed popularity of imported tracks and have a profile route.

## Search transport

The catalogue search has two transports:

- Tauri builds call native commands search_catalog and search_ccmixter in apps/web/src-tauri/src/catalog.rs.
- Web builds call same-origin Cloudflare Pages Functions under functions/api/.

The desktop command uses an explicit hostname allowlist, public homepage and robots.txt preflight, public form discovery, same-host redirect policy, bounded response sizes and network timeouts. Preflight pages are cached briefly to avoid repeating homepage checks for every typed search. It does not send cookies or credentials to public catalogue sites.

The web endpoint applies the same allowlist and crawler restrictions. The UI checks response content type before JSON parsing, so an SPA HTML fallback is reported as an unavailable endpoint rather than a JSON parser exception.

## Playback

SoundCloud and YouTube remain in their own official embedded players. Openverse licensed audio, Audius, Jamendo, Internet Archive and user-owned Navidrome streams use the browser audio element. Community HTML catalogue search opens the original page/player; the site must permit iframe embedding and may require its own Play control.

## Browser constraints and rights

The browser cannot freely crawl arbitrary third-party websites or bypass CORS. The same-origin Pages Function or native Tauri transport is used for public search-form retrieval. Candidate registration does not imply a site's search form, terms, player or region support. The HTML adapters read visible metadata and do not extract hidden MP3 URLs, bypass access controls or mirror copyrighted audio.

Audio URLs are only accepted directly when an explicit compatible licence or provider permission is available. Jamendo's free API access is limited to eligible non-commercial use; deployments must comply with its current terms.

## Backend evolution

The catalog aggregation logic is currently TypeScript and client-side. A future server-side indexing service could move the same IMetadataSource contract behind a controlled API, add scheduled metadata refresh and canonical entities, and use SSRF protection. It must continue to respect provider terms and licences.
