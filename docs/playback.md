# Playback pipeline

How a click becomes sound in OpenMusic, and which failure modes are ruled out by design.

## 1. Resolving a source

`searchFullTrackSources` (`apps/web/src/providers.ts`) queries the keyless providers in parallel:

- Audius (full streams, official API),
- Openverse and Internet Archive (Creative Commons / public domain files),
- ccMixter through its **JSON** API — `download_url` is the real CC-BY file, so these are full-length tracks, not page links,
- Jamendo (when a client id is configured), direct audio sources, OpenSubsonic, YouTube.

Each candidate is probed once with a muted metadata-only `HTMLAudioElement` (`apps/web/src/playability.ts`); URLs that cannot open are dropped from the list before it is shown or auto-played.

`filterAutoPlayableResults` keeps only results that can actually play inside the app: direct audio files, YouTube embeds with a video id, SoundCloud embeds. `playbackKind: "site"` means "this track only exists on a catalogue website" and is never auto-selected.

## 2. Starting playback

The player is a single `<audio>` element in `apps/web/src/App.tsx`.

- **No Web Audio graph.** `createMediaElementSource` was removed deliberately. Routing a cross-origin stream through an `AudioContext` yields silence unless the CDN sends CORS headers, and an `AudioContext` created before any gesture starts suspended. Both cases looked exactly like "it is playing but there is no sound".
- **Gesture unlock.** The first `pointerdown`/`keydown` plays a 44-byte silent WAV, which unlocks the element for later programmatic playback. Without it, a `play()` that happens after an async provider search is rejected by the autoplay policy.
- **Muted retry.** If a `play()` is still rejected with `NotAllowedError`, playback starts muted and unmutes immediately after it runs. Such a rejection never marks the URL as dead.
- **Fallbacks.** If the first source fails, equivalent candidates from other providers are tried in startup-latency order, and a mid-playback error switches provider automatically.

The desktop build additionally passes `--autoplay-policy=no-user-gesture-required` to WebView2 (`apps/web/src-tauri/tauri.conf.json`).

## 3. What is never played

- **30-second previews.** The `/api/preview` endpoint and the preview fallback were removed. A chart row without a full-length stream reports that instead of running a demo.
- **Empty embeds.** Catalogue pages commonly send `X-Frame-Options` / CSP `frame-ancestors`, so embedding them produced a blank panel. The player now shows the reason and a button that opens the page in the system browser through the native `open_external` command (`apps/web/src-tauri/src/lib.rs`).

## 4. Visualizer

The level bars are derived from the real playback position (`audio.currentTime`) and playback state, not from an analyser node. The tray equalizer icon uses the same values. This keeps the audio path free of any node that could silence it.
