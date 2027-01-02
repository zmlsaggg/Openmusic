# Playback pipeline

How a click becomes sound in OpenMusic, and which failure modes are ruled out by design.

## 1. Resolving a source

`searchFullTrackSources` (`apps/web/src/providers.ts`) queries the keyless providers in parallel:

- Audius (full streams, official API),
- Openverse and Internet Archive (Creative Commons / public domain files),
- ccMixter through its **JSON** API — `download_url` is the real CC-BY file, so these are full-length tracks, not page links,
- Jamendo (when a client id is configured), direct audio sources, OpenSubsonic,
- YouTube — with a Data API key when one is configured, and **without any key** otherwise: the public search page is read for video ids, and playback is the official `youtube-nocookie.com` embed in both cases. This is the only keyless source with mainstream releases.

Each candidate is probed once with a muted metadata-only `HTMLAudioElement` (`apps/web/src/playability.ts`); URLs that cannot open are dropped from the list before it is shown or auto-played.

`filterAutoPlayableResults` keeps only results that can actually play inside the app: direct audio files, YouTube embeds with a video id, SoundCloud embeds. `playbackKind: "site"` means "this track only exists on a catalogue website" and is never auto-selected.

## 2. Starting playback

The player is a single `<audio>` element in `apps/web/src/App.tsx`.

- **No Web Audio graph.** `createMediaElementSource` was removed deliberately. Routing a cross-origin stream through an `AudioContext` yields silence unless the CDN sends CORS headers, and an `AudioContext` created before any gesture starts suspended. Both cases looked exactly like "it is playing but there is no sound".
- **Gesture unlock.** The first `pointerdown`/`keydown` plays a 44-byte silent WAV, which unlocks the element for later programmatic playback. Without it, a `play()` that happens after an async provider search is rejected by the autoplay policy.
- **Muted retry.** If a `play()` is still rejected with `NotAllowedError`, playback starts muted and unmutes immediately after it runs. Such a rejection never marks the URL as dead.
- **Fallbacks.** If the first source fails, equivalent candidates from other providers are tried in startup-latency order, and a mid-playback error switches provider automatically.

The desktop build additionally passes `--autoplay-policy=no-user-gesture-required` to WebView2 (`apps/web/src-tauri/tauri.conf.json`).

## 3. Catalogue pages become our player

Catalogue search and imports return pages, not streams. `apps/web/src/playbackResolve.ts` turns such a track into playback with three sweeps running at the same time:

1. **providers** — Audius, Openverse, Internet Archive, ccMixter, Jamendo, connected servers, and YouTube (key or keyless public search);
2. **catalogues** — every enabled site is searched with a direct search URL (`/search?q=…`) and, only as a fallback, by discovering the site's own search form. The markup is parsed for a publicly declared audio file (`audio[src]`, `data-mp3`, `data-file`, `.mp3` links, player config in the card);
3. **track pages** — when a search result only links to a track page, that page is read (`/api/catalog-page` on the web, the `fetch_catalog_page` command in packaged builds), every file it declares is collected — markup attributes, inline player config, escaped JSON, query parameters — and its own delivery endpoints (`/download/…`, `/play/…`, JSON player APIs, redirects to a CDN) are followed through `probe_catalog_media`. The page must contain the requested artist and title before any of its files is trusted, so a cover, a remix or unrelated noise is rejected rather than played.

All three sweeps feed one queue. Catalogue sites are streamed: as soon as one site answers, its own files are queued and probed, so a declared MP3 usually starts playing while the slowest catalogue in the list is still loading (`streamCatalogNetwork`). Candidates are scored against the request (0.62 for catalogue hits, 0.74 for providers) and verified with a muted metadata probe in parallel batches of four. Probe results are memoized, so a dead URL is never retried.

Ordering: a file published by a catalogue site outranks a generic provider stream, which outranks an embed. If a provider stream verifies first while a catalogue sweep is still running, the resolver holds it for up to 1.8 s (`CATALOG_PREFERENCE_MS`) and hands over as soon as a site answers — otherwise it plays the provider stream instead of stalling.

Hits are cached for 20 minutes and misses for 45 seconds — long enough to absorb a double tap, short enough that pressing play again really retries every source. The wave prefetches the next three candidates while the current track plays, so most transitions are instant.

Every "no stream of its own" path goes through the same resolver: chart rows, search hits, imported catalogue tracks and the wave. Only when all three sweeps find nothing playable does the player show the source panel, with the original page and a YouTube search.

Direct audio files always outrank embeds in the queue, and an embed-only queue waits up to 1.2 s for a declared file before it starts, so a catalogue MP3 that arrives in time wins. The YouTube embed is what keeps a mainstream track from ending in silence when every catalogue is blocked.

## 3a. Embeds are audio sources, not windows

`apps/web/src/embedBridge.ts` mounts the official YouTube and SoundCloud embeds **transparently inside the page** (`.embed-sink`: 240×135, `opacity: 0`, `pointer-events: none`). Nothing of the embed is visible; there is one player on screen and it is ours.

- The YouTube iframe keeps the exact host that always worked — `youtube-nocookie.com/embed/<id>` — with `controls=0&enablejsapi=1&playsinline=1&autoplay=1`. No external `iframe_api` script, so a WebView that refuses third-party scripts cannot break playback.
- Controls travel over `postMessage`: `playVideo`, `pauseVideo`, `seekTo`, `setVolume`, `unMute`. The embed answers with `infoDelivery` (position, duration, state) after a `listening` handshake, and the end-of-track hand-off comes from `playerState === 0`. SoundCloud uses the same approach through its widget URL and `setVolume` / `seekTo` / `playProgress`.
- If a WebView swallows the handshake, a local wall-clock estimate keeps the progress bar and the skip button honest instead of freezing, and the volume slider still drives the embed.

## 3b. The full-screen player

Clicking the dock's track block opens `.now-playing`: the cover in the middle of a rotating ring with an orbiting dot, a blurred drifting copy of the cover behind it, large transport controls, like, volume and the queue. The dock stays the compact view of exactly the same state.

Sources stay attributed in Настройки → Источники, and every one of the 55 catalogue sites ships enabled by default (`openmusic:catalog-enabled-sources:v2`), so the router no longer quietly prefers a single provider.

## 3c. One song, one entry

Every source spells the same track differently, so the queue used to offer
"Blinding Lights" three times — Audius, a catalogue MP3 and the YouTube rip.
`trackKey` folds artist + title to letters and digits and `uniqueBySong` keeps
one entry per song for the wave list, the "next" pool and the queue. Skipping a
wave track therefore lands on the next *song*, not on the next mirror of the
same one.

## 3d. Artwork never falls back to an empty box

`apps/web/src/artwork.ts` asks the iTunes lookup against the local storefront
(`RU`) first and the US one second, retries with a shortened query, and accepts
covers hosted on a catalogue's own CDN (any https image URL that is not a
tracking pixel) instead of only Apple/Deezer hosts. When nothing at all exists,
`RemoteCover` draws a deterministic gradient with the track's initials, so a
tile is never blank. Negative lookups are cached for 30 minutes only, unlike the
90-day hit cache.

## 4. Wave playback

The wave behaves like a radio station:

- a candidate is resolved **before** it reaches the player, so a track that cannot play is never displayed;
- if a candidate has no full stream, the wave silently moves to the next one (up to eight attempts per transition);
- every failure inside a track falls through to another provider first, and only then to the next wave track;
- the next candidate is prefetched while the current one plays, which keeps transitions fast;
- starting the wave never navigates: the search box and the current page stay where they are.

## 5. What is never played

- **30-second previews.** The `/api/preview` endpoint and the preview fallback were removed. A chart row without a full-length stream reports that instead of running a demo.
- **Empty embeds.** Catalogue pages commonly send `X-Frame-Options` / CSP `frame-ancestors`, so embedding them produced a blank panel. The player now shows the reason and a button that opens the page in the system browser through the native `open_external` command (`apps/web/src-tauri/src/lib.rs`).

## 6. Visualizer

The level bars are derived from the real playback position (`audio.currentTime`) and playback state, not from an analyser node. The tray equalizer icon uses the same values. This keeps the audio path free of any node that could silence it.

## 7. Account (optional, no vendor lock-in)

`apps/web/src/auth.ts` implements a deliberately tiny contract:

```
POST {backend}/auth/sign-in   {"email", "password"} -> {"token", "name"?}
POST {backend}/auth/sign-up   {"email", "password"} -> {"token", "name"?}
```

The base URL is entered in Настройки → Профиль → Аккаунт. Nothing about Supabase
is hard-coded — a Worker, PocketBase, a FastAPI stub or a Supabase-compatible
REST gateway all work; `/api/auth/...` is tried when `/auth/...` answers 404. The
token is kept in local storage, and without an account the app keeps working
with the local profile name.

## 8. Interface notes

- The dock's equalizer is written straight into the DOM from the animation
  loop; it no longer re-renders the app ~12 times per second (that was the
  stutter in the tray/dock bars).
- The full-screen player is a glass panel (`backdrop-filter`) with an orbiting
  ring, a cover-size switch (S/M/L) and an output-device picker that uses
  `setSinkId` for local audio (embeds cannot be re-routed by the browser).
- Animations were slowed down across the board: 300/560 ms tokens, gentler
  lifts, a 26 s ring rotation and no pulsing halo.

## 9. Instant playback surface

The player no longer waits for the resolver before it draws anything.

- `play()` and the wave path set `pendingTrack` (title, artist, cover) the moment
  a track is picked, so the dock and the full-screen player render the new track
  on the same frame as the click. `displayTitle` / `displayArtist` /
  `displayCover` prefer the resolved track and fall back to the pending one.
- The `<audio>` element is `preload="auto"` and receives its `src` as soon as a
  stream is found, so the buffer starts filling from byte zero while the UI is
  already interactive.
- A skip keeps the previous buffer: the element is reused, only `src` changes,
  and `play()` retries on `AbortError` instead of dropping the request, so the
  progressive download continues in order rather than restarting.
- Seeking sets `currentTime` on the same element; the browser keeps the ranges
  it already has and fetches only the missing span from the seek point. The dock
  draws a 2 px `.player-progress-edge` line for the buffered/played position.
- `prefetchPlayableSource` runs ahead of the player: three wave neighbours, the
  next queue entry and the two results after it are warmed while the current
  track plays, which is what makes «next» feel instant.
- Resolver pacing was tightened for the same reason: `PROBE_BATCH` 4 → 6 probes
  per round and `CATALOG_PREFERENCE_MS` 1800 → 1400 ms of catalogue grace.

Durations are always `m:ss` from `0:00` — the `--:--` placeholder is gone from
`formatDuration`, so an unknown length never shows up as dashes.

### Моя волна

- The hero keeps its height while the feed resolves: `.wave-upnext` reserves
  `min-height: 240px` and fills it with five shimmer skeleton rows, so the
  hero column never collapses and the list never swaps in with a jump.
- A blurred cover (`.wave-hero-glow`) sits behind the hero for depth, in the
  spirit of the Yandex mod's ambient vibe layer (a reference, not a copy).
- The feature is called **«Моя волна»** everywhere (feature cards, mobile nav,
  sidebar).
- Dislike (`ThumbsDown`) exists next to like in both the dock and the
  full-screen player, and feeds `dislikedIds`, which the recommendation pool
  filters out.
