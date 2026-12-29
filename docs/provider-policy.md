# Provider and content policy

OpenMusic is a discovery and playback client, not an audio mirror.

## Before adding a provider

Record:

- official API, documented integration or other permitted access route;
- terms of service and applicable licence;
- attribution and source-link requirements;
- authentication and regional restrictions;
- rate limits and backoff requirements;
- whether metadata may be cached, and for how long;
- whether previews, full streams or downloads are explicitly permitted.

## Never

- bypass paywalls, subscriptions, DRM or access controls;
- reuse private credentials, session cookies or extracted tokens;
- scrape in ways forbidden by a provider's terms;
- redistribute audio without the necessary rights;
- misrepresent a preview or external link as a full playable track.

## Catalogue records

Store provenance with every provider record: provider ID, source URL, retrieval time, licence/permission basis and cache expiry. Keep canonical catalogue identity separate from provider identity.

When rights or access are unclear, expose a source link or omit the item instead of proxying or storing the audio.
