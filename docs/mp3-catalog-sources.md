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
- MuzFine — muzfine.net
- ZZZ.fm — zzz.fm
- Zunor — zunor.net
- Musify — musify.club
- MP3UK — mp3uk.net
- Muzze — muzze.net
- MP3Phoenix — mp3phoenix.net
- Vol.az — vol.az
- Muzokey — muzokey.net
- MP3.pm — mp3.pm
- Muzub — muzub.net

A public homepage being reachable is not the same as a compatible search form or a playable embedded track. Each result is still parsed and checked independently; anti-bot responses, unavailable forms, regional restrictions and iframe rules can make an individual source unusable.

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

## Result parsing and playback

The returned HTML is passed through the same Mp3CatalogSiteSource parser used for imports. It reads visible track/song cards, selected data attributes, Schema.org/JSON-LD and OpenGraph metadata, then deduplicates by Artist + Title.

Catalogue results open the original track page/player inside OpenMusic. This is not a direct MP3 stream. The original site must allow embedding and may require a Play click, login or region access. A page that loads successfully is not proof that its audio player will work.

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
