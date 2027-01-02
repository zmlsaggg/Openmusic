# Music catalog network

OpenMusic currently registers 55 public catalogue candidates. The registry used by search is apps/web/src/catalog/CatalogNetworkSearch.ts; the HTML import adapters are in apps/web/src/catalog/sources/Mp3CatalogSiteSource.ts.

## Sources

### Default search set

The default set retains the earlier 14 catalogue integrations and adds eight public pages that were checked during this update:

- MP3Party — mp3party.net
- VipMuz — vipmuz.net
- VipMuzic — vipmuzic.ru
- MuzSky — muzsky.net
- Muzfrog — muzfrog.com
- Muzbab — muzbab.net
- MP3teka — mp3teka.com
- Soundtivo — soundtivo.com
- Audset — audset.ru
- TuneMir — tunemir.com
- Hitmo — hitmo.club
- Hitmo (music) — music.hitmo.net
- MuzFine — muzfine.net
- ZZZ.fm — zzz.fm
- Zunor — zunor.net
- Musify — musify.club
- MP3UK — mp3uk.net
- MP3UK Platina — platina.mp3uk.net
- Muzze — muzze.net
- MP3Phoenix — mp3phoenix.net
- Vol.az — vol.az
- Muzokey — muzokey.net
- MP3.pm — mp3.pm
- Muzub — muzub.net

### How a search is performed

Two transports exist and behave the same way:

- on the web — `functions/api/catalog-search.ts` for a search page and `functions/api/catalog-page.ts` for a single track page;
- in packaged builds — the `search_catalog` and `fetch_catalog_page` Tauri commands (`apps/web/src-tauri/src/catalog.rs`), because `/api/*` does not exist inside the desktop or Android shell.

Both transports share one host registry (`functions/api/_catalog-sites.ts`, mirrored by `SITES` in `catalog.rs`), so neither can be used as an open proxy.

Per source, in order:

1. a **direct search URL** — a site-specific one where it is known, then the generic list every engine of this kind accepts (`/search?q=`, `/search/?q=`, `/poisk?q=`, `/find?q=`, `/search?text=`, `/search?search=`). A response only counts when it actually looks like a result list (track links, media, durations), so a 404 or a homepage returned with status 200 is not accepted;
2. the site's own search **form**, discovered on the homepage, used only when no direct URL works;
3. no result at all — the source is skipped; one failing source never affects another.

Each source has a budget of 5 s for direct URLs and 7 s overall, so one dead host cannot slow the whole sweep down.

A blocked `robots.txt`, a homepage that is unreachable and a homepage without a form are all non-fatal now: the first two only lose the form fallback, the third is why the direct URL exists.

### Checking your own source list

Settings → *Источники поиска* → **Проверить** runs a real query against every enabled source with the same transport, parser and track-page hop that playback uses, and reports per source:

| state | meaning |
|---|---|
| `audio` | the results markup already contains a playable file |
| `page` | the track page publishes the file — the resolver reads it |
| `empty` | cards but no audio anywhere, or nothing parsed |
| `blocked` | HTTP error, `robots.txt`, or a source that never answered |
| `skipped` | the transport is unavailable in this build |

The report can be copied as text (`Скопировать отчёт`).

### From a link to sound

Many templates publish search results as bare links to track pages (`<a href="/song/1299079">…</a>`) and deliver the file over XHR, so the markup of the results page contains no media URL at all. For those, the resolver reads the top matching track pages and digs the stream out of them — it never stops at the title it scraped from the card. The page is only trusted when it contains the requested artist and title.

`apps/web/src/catalog/declaredAudio.ts` collects every file a page can declare:

- `audio|video|source[src]` and the player attributes (`data-mp3`, `data-file`, `data-audio`, `data-url`, `data-src`, `data-stream`, `data-download`, `data-track-url`, `data-song-url`, `data-play`, `data-href`, `data-source`);
- inline player config — `"file": "…"`, `"mp3": "…"`, `"audio_url"`, `"download_url"`, jPlayer/JW/`new Audio(...)` objects, including escaped JSON (`https:\/\/…`);
- `.mp3`/`.m4a`/`.aac`/`.ogg`/`.opus`/`.flac` links (absolute, protocol-relative or relative);
- a CDN URL passed as a query parameter (`?file=https%3A%2F%2F…`), percent-decoded.

`apps/web/src/catalog/pageMedia.ts` then follows the page's own delivery endpoints — `/download/123`, `/play/123`, `/get/123`, `/stream/123`, a form action, a handler in `onclick` — through `probe_catalog_media` (`/api/catalog-probe` on the web, a Tauri command in packaged builds). That probe classifies the answer instead of downloading it:

| answer | result |
|---|---|
| `audio/*`, `video/*`, `application/octet-stream`, `mpegurl` | the URL is used as the stream |
| `3xx` to another host | the `Location` (CDN) is used as the stream |
| `application/json` | the body is searched for a file URL (player APIs) |
| `text/html` | one more level of the same extraction |

Limits keep it honest and fast: three files per page, three endpoints per page, every candidate still goes through the muted metadata probe, so a dead or HTML-only URL never reaches the player.

A public homepage being reachable is not the same as a working search or a playable file. Each result is still parsed and checked independently; anti-bot responses, regional restrictions, hotlink protection and iframe rules can make an individual source unusable, and the player then reports that instead of showing a silent track.

### Optional candidates

These additional sites are listed in Settings and are initially off until enabled by the user:

- Zvyki (zvyki.com), SoundLoud (soundloud.net), MuzPops (muzpops.net), MUZ-TOP (muz-top.me), TreKua (trekua.com), MUZ.MOSCOW (muz.moscow), Minatrix (minatrix.fm), EZOV (ezov.net), MuzReload (muzreload.com).
- Rivrox (rivrox.com), Mixfolder (mixfolder.com), Showbiza (showbiza.com), Audiomack (audiomack.com), HearThis (hearthis.at), Mixcloud (mixcloud.com), HasenChat Music (hasenchat.com), THE WAVE (thewave-music.com), Dogmazic (dogmazic.net).
- i.Zvuch (i.zvuch.com), Muzmos (muzmos.org), Muzofond (muzofond.fm), VKMusic (vkmusic.me), MP3Kino (mp3kino.net), MP3.ru (mp3.ru), Vip-music (vip-music.net), Top-hit.org.ua (top-hit.org.ua), Allmp3 (allmp3.in), MP3mag (mp3mag.net), Free-music.ws (free-music.ws), MP3Park (mp3park.net), Music-fc (music-fc.ru), Lyrics-pesni (lyrics-pesni.com, including artist subdomains), DriveMusic (drivemusic.club).

The optional list is a set of candidates, not a claim that every hostname is live or provides public automated search. Enable candidates in Settings → Источники поиска; sites that lack a public search form are skipped or return a single per-source failure to the search aggregator.

## Search transport

- Tauri builds call the native Rust command in apps/web/src-tauri/src/catalog.rs. This avoids the broken assumption that a Pages Function exists at the packaged app's tauri.localhost origin.
- Web builds call the same-origin /api/catalog-search Cloudflare Pages Function.
- Both transports only query allowlisted hosts. They check the public homepage and robots.txt, discover a public GET/POST search form, restrict redirects to the same site, cap HTML size and use request timeouts. They do not send login cookies, rotate proxies, solve CAPTCHAs or bypass bot controls.
- Enabled sources are queried with a ten-request concurrency limit. The search does not stop after the first exact match from another provider.

## Declared audio files

Catalogue cards frequently publish the playable file in their own markup: `audio[src]`, a `<source>` element, `data-mp3` / `data-file` / `data-audio` / `data-url` attributes on the card or on a child player node, an `.mp3` download link, or a player config embedded in the card. That URL is extracted and used directly, so the track plays in the OpenMusic player instead of a panel saying "only on the site".

Rules that are not bent:

- only URLs the page itself publishes are used — nothing is decompiled, decrypted, guessed or requested from behind auth, a paywall or a bot check;
- every extracted URL is probed with a muted metadata load before it is played; dead or 404 links are dropped;
- a page that exposes no file keeps its honest "plays only on the site" state.

## Per-site parsing profiles

Every catalogue host now has its own parsing profile in apps/web/src/catalog/siteAdapters.ts instead of one shared selector list. A profile declares:

- `cardSelectors` — the card markup of that template (for example `.song-item` on MP3Party, `.track-row` on Musify, `.cloudcast` on Mixcloud);
- `titleAttributes` / `artistAttributes` — the `data-*` attributes that template puts the song and the performer in, tried before generic classes;
- `mediaHints` — the markup that proves the page can produce sound at all (an audio element, a `data-mp3`/`data-file` attribute, a player iframe, an `.mp3`/`.ogg` reference);
- `audioMode` — `embed` (sound only through the site's own player) or `licensed-audio` (the page publishes a file under a free licence, so the track can play inside OpenMusic).

Hosts without a hand-written profile still get an explicit default profile, so nothing silently falls back to an implicit selector grab-bag. Settings lists each source together with the way it can actually play sound.

## Result parsing and playback

The returned HTML is passed through the same Mp3CatalogSiteSource parser used for imports, using that source's profile. It reads the profile's cards and attributes, Schema.org/JSON-LD and OpenGraph metadata, then deduplicates by Artist + Title.

After parsing, each page goes through an audio probe. If the search page contains no player, no audio element, no media reference and no licensed file, the source is dropped for that query instead of contributing silent tracks — search only reports what can actually make sound. When `licensed-audio` sources declare a permissive licence, the track opens as a direct stream in the OpenMusic player; otherwise it opens the original page/player as an embed.

## HTML import

For sources not enabled for automatic search, or pages without a discoverable public search form:

1. Open a public catalogue, artist or track page.
2. Save the page as complete HTML.
3. In OpenMusic → Перенос музыки, choose HTML import and upload the file.
4. Add the source page URL so relative links and artwork can resolve.

The artist-page subdomain format used by Lyrics-pesni is registered as an import candidate; it is not assumed to be a universal search endpoint.

## Rights and safety

OpenMusic does not extract hidden MP3 URLs from arbitrary catalogues, bypass download restrictions, mirror copyrighted files or treat a card's download link as a licence. Direct audio streams are enabled only when the source provides an explicit compatible Creative Commons/Public Domain licence, or where the content comes from a provider's documented API under its terms.

## Other open audio sources

- Openverse search is filtered to CC0, CC-BY, CC-BY-SA and Public Domain Mark. The UI retains creator/landing metadata and shows the licence attribution.
- ccMixter uses its public Query API RSS format with the Attribution (lic=by) filter. Playback remains on the original ccMixter page.
- Dogmazic can also be connected as a user-owned Subsonic-compatible server where the listener has access; it is not silently treated as a direct, unrestricted MP3 endpoint.
