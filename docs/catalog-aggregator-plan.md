# CatalogAggregatorService implementation plan

## Repository analysis

The repository is a TypeScript monorepo with a React/Vite client in apps/web, shared types in packages/core, and a Tauri 2 desktop wrapper. There is no .NET solution or existing C# backend. The implementation therefore uses TypeScript and the existing React client rather than introducing an unrelated C# project.

The current account, likes, playlist and player data are local to the device. This first aggregator implementation stores imported collections in localStorage; it does not add a cloud account or server database.

## Files created

| File | Responsibility |
| --- | --- |
| apps/web/src/catalog/types.ts | IMetadataSource, ImportedTrack, ImportedTrackSource, source-health and import contracts |
| apps/web/src/catalog/normalization.ts | title/artist normalization, canonical keys, duration parsing, URL and licence checks |
| apps/web/src/catalog/CatalogAggregatorService.ts | source registry, auto-detection, explicit adapter import, batch import, health validation and deduplication |
| apps/web/src/catalog/PopularityEngine.ts | weighted local/external metrics and artist ranking |
| apps/web/src/catalog/sources/SpotifyExportSource.ts | Spotify account JSON/CSV export importer |
| apps/web/src/catalog/sources/YandexPlaylistSource.ts | public Yandex Music playlist metadata importer |
| apps/web/src/catalog/sources/SoundCloudEmbedSource.ts | public oEmbed and official Widget API playlist importer |
| apps/web/src/catalog/sources/YouTubePlaylistSource.ts | YouTube video oEmbed and public/unlisted playlist importer |
| apps/web/src/catalog/sources/UniversalHtmlSource.ts | Schema.org/JSON-LD/OpenGraph HTML parser |
| apps/web/src/catalog/sources/Mp3ArchiveSource.ts | metadata parser for MP3-style archive cards |
| apps/web/src/catalog/sources/AudioComMdundoSource.ts | artist-page / track-card metadata parser |
| apps/web/src/catalog/sources/index.ts | adapter exports |

## Files modified

| File | Changes |
| --- | --- |
| apps/web/src/App.tsx | transfer page, upload/paste form, imported collections, artist chips and artist profile, source playback resolution |
| apps/web/src/providers.ts | removed the paid SoundCloud Developer API search/token dependency; exposed the session-only YouTube key for free playlist listing; SoundCloud status now points to the keyless Widget importer |
| apps/web/src/styles.css | import form, collections, artist avatars, track cards and mobile layouts |
| README.md | free transfer setup, privacy and source limitations |
| docs/provider-policy.md | provider-specific rules, licensing and source-health definitions |
| docs/architecture.md | client-side aggregator architecture |

## Integrations

### Spotify

Spotify's API Development Mode currently requires Spotify Premium. The importer does not depend on that API. It accepts the user's own official account export (JSON/CSV) with track, artist, album and Spotify URI metadata. The user extracts the export archive before importing its playlist file.

### Yandex Music

Public playlist links use the playlist metadata endpoint. A transient, user-supplied token is optional for private lists. This is an unofficial web API surface, not a guaranteed third-party API; CORS, regions and provider changes can make it unavailable.

### SoundCloud

The paid SoundCloud Developer API integration was removed. Public track and playlist links now use the no-key oEmbed endpoint and official Widget API getSounds. Playback remains in the official SoundCloud widget.

### YouTube

Single videos use public oEmbed. Public/unlisted playlist metadata uses playlistItems.list through the free standard Data API quota. Playback remains in the official YouTube iframe player.

## Autonomous routing and status

The aggregator merges tracks by normalized Artist + Title, retains separate provider IDs/source links, and checks permitted page/media URLs:
- active: source returned valid metadata and is usable through its allowed interface;
- degraded: metadata exists but CORS, embedding, region restrictions or playback validation prevent confirmation;
- inactive: explicit 401/403/404/410/5xx, empty response or removed content.

A CORS error is not treated as proof that the origin is dead. Only explicitly licensed CC/Public Domain media URLs can become direct audio sources. Generic HTML and MP3-style archive adapters do not harvest arbitrary hidden MP3 links.

## PopularityEngine

totalPopularity = local plays + weighted external metrics from active sources.

Metrics from degraded/inactive sources contribute zero. Artist cards are ordered by popularity; selecting an artist opens the profile containing that artist's imported tracks.

## Browser and backend boundary

The current app is frontend-only. A browser cannot bypass CORS to fetch arbitrary HTML pages. The generic HTML parsers accept uploaded/saved HTML snapshots or pasted markup and an optional original source URL. Public Yandex/YouTube endpoints may still be blocked by provider CORS.

A future API service can host the same adapter contract, but it must use an allowlisted fetch policy and SSRF protection. It must not turn the browser app into an unrestricted MP3 proxy or ignore provider terms.

## Manual verification checklist

1. Import one Spotify playlist JSON and one CSV export.
2. Import a public Yandex playlist URL; verify a clean error when the endpoint denies CORS/access.
3. Import a public SoundCloud playlist; verify that imported items play in the official widget.
4. Import one YouTube video without a key, then a public playlist with a free YouTube Data API key.
5. Import a saved HTML page with JSON-LD MusicRecording and verify title/artist/artwork extraction.
6. Import a generic HTML archive card without a licence; verify metadata remains degraded and Play does not use the media link.
7. Import a CC/Public Domain track with a declared content URL; verify HEAD/Range validation and active playback only when the source confirms a non-empty file.
8. Import duplicate artist/title pairs from two sources; verify one catalogue entry with both original source links.
9. Open an artist chip; verify the artist profile and popularity order.
