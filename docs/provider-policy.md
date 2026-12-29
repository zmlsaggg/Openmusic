# Provider and content policy

OpenMusic is a discovery and playback client, not an audio mirror. It resolves streams through documented provider APIs, user-owned server APIs and user-supplied direct media URLs.

## Before adding a provider

Record:

- official API, documented integration or an explicit provider agreement;
- terms of service and the applicable licence for every returned work;
- attribution and source-link requirements;
- authentication and regional restrictions;
- rate limits and backoff requirements;
- whether metadata may be cached, and for how long;
- whether previews, full streams or downloads are explicitly permitted;
- whether availability or performance probing is permitted.

## Current adapters

### Audius

- Uses the official Audius read API and documented track stream endpoint.
- Only offers tracks marked streamable by the API.
- Keeps the Audius permalink and creator attribution with each result.
- Does not scrape pages or run synthetic availability/latency probes. Audius API Terms prohibit using the API to monitor service availability/performance or for benchmarking.

### Jamendo

- Uses the official v3 API and full-track audio URL, not the download URL.
- Retains the per-track Creative Commons licence link and attribution.
- Requires a valid application Client ID.
- Jamendo's published API terms allow free API use for non-commercial applications. Commercial use requires a separate agreement.
- Does not cache audio or provide offline access.

### Internet Archive

- Searches metadata and inspects item file metadata.
- Plays only audio files belonging to an item with an explicit Creative Commons or public-domain licence URL.
- Keeps the Archive item page and licence URL visible.
- Does not assume that every Archive audio item is music or freely reusable.

### YouTube

- Search uses the official YouTube Data API v3.
- Playback uses the official YouTube embedded player, not extracted media URLs.
- A video is included in general results only when the API reports it as embeddable.
- Some videos may be region-restricted, removed or blocked from embedding. The original YouTube link remains available.
- API keys are supplied by the user and restricted to the YouTube Data API and the app's origins.

### SoundCloud

- Uses the official SoundCloud API search endpoint and the `access=playable` filter.
- Requires an application access token supplied by the user; the token is stored in session memory only. SoundCloud currently documents an Artist Pro requirement for application registration.
- Excludes `preview` and `blocked` results.
- Access tokens expire after roughly one hour; users renew/re-enter their token as required.
- Playback uses the official SoundCloud Widget embedded player, not extracted stream URLs.
- Preserves the original track permalink and creator attribution. Follow SoundCloud's branding and attribution requirements.
- Respect API rate limits and token expiration.

### OpenSubsonic / Navidrome

- Uses the documented ping, search3, stream and getCoverArt endpoints.
- Connects only to server URLs and API keys explicitly supplied by the user.
- Uses API-key authentication where supported by the server.
- Keeps server names/URLs on the device; API keys remain in session memory and must be re-entered after a full restart.
- Streams audio directly from the user-connected server. The server must permit the app's CORS origin.
- The user is responsible for the content and permissions of their own music library.

### User-supplied direct audio URLs

- Accepts HTTP(S) URLs supplied by the user.
- Does not crawl a domain, enumerate files, or discover hidden paths.
- The user must own the media or be authorized to access/play it.
- The URL is stored locally and streamed directly by the browser.

## Sources not enabled

Zaycev.Net and random MP3 download pages are not scraped or reverse-engineered. Search-engine indexing does not grant rights to copy or distribute the files behind search results. Add a third-party service only after its documented API or an explicit agreement provides a permitted route to full-track playback.

SoundCloud and other platforms require a documented API flow and confirmed full-track permissions. A 30-second preview is never represented as a full track.

## Never

- bypass paywalls, subscriptions, DRM, access controls, geo-restrictions or authentication;
- reuse private credentials, session cookies or extracted tokens;
- scrape in ways forbidden by a provider's terms;
- redistribute or re-host audio without the necessary rights;
- misrepresent a preview or external link as a full playable stream;
- probe an API for latency or availability where its terms prohibit such monitoring.

## Playback routing

- Search each configured provider through its official API or user-owned server.
- Match fallback candidates by normalized title, artist and a conservative duration tolerance.
- Attempt the selected audio source first, then equivalent variants from other enabled audio providers.
- Switch on a real stream error or a 12-second startup timeout.
- Learn startup timing only from real playback attempts and only where provider terms permit it. No synthetic ping traffic.
- Use YouTube's own embedded player for YouTube videos; do not extract the stream or disguise video playback as a direct audio source.
- Never switch to a merely similar but unverified recording.

## Catalogue records

Keep source provenance with every provider result: provider ID, source URL, retrieval time, licence/permission basis and cache expiry. Keep canonical catalogue identity separate from provider identity.

When rights or access are unclear, expose a source link or omit the item instead of proxying or storing the audio.
