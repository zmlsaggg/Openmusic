# Provider and content policy

OpenMusic transfers playlist metadata and references between music services. It is not an audio mirror, downloader or DRM circumvention tool. Track playback remains on the provider's official player or a stream the user owns/is authorized to play.

## No paid provider dependencies

- Spotify: account-owned JSON/CSV export; no Spotify Developer Mode, Spotify Premium API access, account password or session-cookie reuse.
- SoundCloud: public oEmbed and official Widget API; no SoundCloud Developer API client secret or Artist Pro requirement.
- YouTube: public oEmbed for one video and the standard free YouTube Data API quota for playlist items. No premium YouTube access or stream extraction.
- Yandex Music: public playlist metadata endpoint; optional user-supplied token for resources requiring account access. This is an unofficial web API surface and may change.

Jamendo's API remains optional for non-commercial use. It must not be used commercially without a separate permission agreement. Users can leave Jamendo unconfigured.

## Adapter contract

Each provider implements IMetadataSource:

- id and label identify the provider.
- canHandle(input) identifies supported URL/file/text formats.
- import(input, context) returns normalized metadata, provenance links, metrics and source state.

The registry is in CatalogAggregatorService. It supports auto-detection, explicit adapter selection, parallel imports and source-health summaries.

## Provider rules

### Spotify

- Accept only a user-supplied Spotify account data export in JSON/CSV.
- Store track name, artist, album where available and canonical Spotify URL/URI.
- Never call Spotify's Web API as a requirement for import.
- Never download, copy, cache or re-host Spotify audio.
- Never request a user's Spotify password, cookies or session token.

### Yandex Music

- Import public playlists through the public playlist metadata endpoint.
- Private playlists can only be read with an optional token supplied by the user; the token is transient and not persisted.
- Do not resolve track download/stream endpoints or defeat access restrictions.
- Treat API changes, CORS denials and regional blocks as degraded/inactive outcomes, not as a reason to scrape the logged-in web app.

### SoundCloud

- Use the public /oembed endpoint to obtain an official embed.
- Enumerate playlist tracks through the official SoundCloud Widget API getSounds callback.
- Playback uses the original SoundCloud iframe widget. Do not extract transcoding URLs, signed media URLs or MP3 bytes.
- Preserve original permalink and creator attribution.
- Private/deleted/blocked/region-restricted content remains unavailable.
- No paid SoundCloud API or application registration is required.

### YouTube / YouTube Music

- Use YouTube oEmbed for a single public video.
- Use the official YouTube Data API playlistItems.list endpoint to list public/unlisted playlist items. A user-provided API key uses Google's standard quota.
- Playback uses the official YouTube embedded player.
- Never extract the underlying audio/video stream, bypass age/region controls or misrepresent a video as a direct audio file.

### HTML archives and generic pages

- Parse user-supplied HTML snapshots, Schema.org MusicRecording/AudioObject, JSON-LD and OpenGraph metadata.
- Browser-side automatic crawling is not guaranteed because of CORS. The user may upload a saved HTML page and identify its original URL.
- Metadata may be imported even when a source cannot be played; such entries are marked degraded and retain the original page link.
- Do not enumerate hidden paths, scrape arbitrary MP3 links or use private endpoints.

### MP3-style archives (MP3Party/VipMuz/MuzSky-style pages)

- Parse only publicly supplied HTML and declared metadata fields (title, artist, duration, file size/download count where explicitly published).
- Do not crawl these domains or pull random MP3 URLs from the page.
- A direct audio URL may be enabled only when the item explicitly carries a Creative Commons/public-domain licence and the URL is exposed as a structured content URL.
- Otherwise keep the metadata/page link as degraded; playback is not enabled.

### Audio.com / Mdundo-style artist catalogues

- Parse Schema.org and declared artist/track-card metadata from user-supplied HTML.
- Preserve original artist and track pages.
- Do not extract hidden audio streams or treat a preview as a full track.

### Audius

- Use the documented read API and stream endpoint for tracks the API marks streamable.
- Preserve the creator's permalink.
- Do not conduct prohibited synthetic availability/performance probes.

### Jamendo

- Use the official API and per-track Creative Commons licence URL.
- Preserve author and licence attribution.
- Free API usage is non-commercial; obtain the correct agreement before commercial use.
- No offline cache or audio mirroring.

### Internet Archive

- Play only items whose metadata explicitly indicates a CC or public-domain licence.
- Preserve the item's page and licence URL.
- Do not assume every audio item is freely reusable.

### OpenSubsonic / Navidrome and custom URLs

- Connect only to server URLs and API keys entered by the user.
- Personal libraries are the user's responsibility.
- Direct audio URLs must be owned by the user or otherwise authorized for playback.
- Do not proxy or persist external audio bytes.

## Source health and validation

- active: metadata is valid and its original page/player or permitted media can be used.
- degraded: metadata exists but the source is blocked, unverified, not embeddable, or only provides a page link.
- inactive: the source explicitly reports 401/403/404/410/5xx, empty data or a removed resource.
- A CORS/network denial is degraded, not proof that the source is dead.
- A permitted media URL is checked with HEAD and, when supported, a single-byte Range GET. Media must declare a non-zero length.
- A media URL without an explicit CC/public-domain licence is discarded before playback.

## Deduplication and popularity

- Canonical grouping uses normalized Artist + Title.
- Provider IDs remain provenance identifiers, never global recording IDs.
- Local listens are tracked locally.
- External metrics are only counted from active sources. degraded and inactive providers contribute zero.
- Popularity is a ranking signal, not a claim that different releases/remixes are identical.

## Never

- bypass subscriptions, paywalls, DRM, access controls, geo restrictions or authentication;
- reuse private credentials, browser cookies or hidden tokens;
- scrape prohibited sources or distribute audio without rights;
- describe a preview or a metadata link as a full playable track;
- silently replace a requested recording with a different song.
