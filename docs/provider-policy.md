# Provider and content policy

OpenMusic is a discovery and playback client, not an audio mirror. It resolves streams through documented provider APIs and plays them directly from their source.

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

- Uses the official Audius read API and the documented track stream endpoint.
- Only offers tracks marked streamable by the API.
- Keeps the Audius permalink and creator attribution with each result.
- Does not scrape pages or run synthetic availability/latency probes. Audius API Terms prohibit using the API to monitor service availability/performance or for benchmarking.

### Jamendo

- Uses the official v3 API and the full-track audio URL, not the download URL.
- Retains the per-track Creative Commons licence link and attribution.
- Requires a valid application Client ID.
- Jamendo's published API terms currently allow free API use for non-commercial applications. Commercial use requires a separate agreement.
- Does not cache audio or provide offline access. It uses only the source's streaming URL and honours the per-track licence.

### Internet Archive

- Searches metadata and then inspects item file metadata.
- Plays only audio files belonging to an item with an explicit Creative Commons or public-domain licence URL.
- Keeps the Archive item page and licence URL visible.
- Does not assume that every Internet Archive audio item is music or freely reusable.

## Sources not enabled

Zaycev.Net's published site rules restrict automated methods for obtaining/copying site content unless the method is specifically provided by the site. OpenMusic therefore does not use reverse-engineered app endpoints, scrape its pages, reuse extracted tokens or download its content. Add it only after a documented API or integration agreement is available.

SoundCloud and other services require a documented API flow and confirmed full-track permissions before they can be enabled. A 30-second preview is never represented as a full track.

## Never

- bypass paywalls, subscriptions, DRM, access controls, geo-restrictions or authentication;
- reuse private credentials, session cookies or extracted tokens;
- scrape in ways forbidden by a provider's terms;
- redistribute or re-host audio without the necessary rights;
- misrepresent a preview or external link as a full playable stream;
- probe an API for latency or availability where its terms prohibit such monitoring.

## Playback routing

- Search each configured provider through its official API.
- Match fallback candidates by normalized title, artist and a conservative duration tolerance.
- Attempt the selected source first, then equivalent variants from other enabled sources.
- Switch on a real stream error or a 12-second startup timeout.
- Learn startup timing only from real playback attempts and only where provider terms permit it. No synthetic ping traffic.
- Never switch to a merely similar but unverified recording.

## Catalogue records

Keep source provenance with every provider result: provider ID, source URL, retrieval time, licence/permission basis and cache expiry. Keep canonical catalogue identity separate from provider identity.

When rights or access are unclear, expose a source link or omit the item instead of proxying or storing the audio.
