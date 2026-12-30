# Music catalog network

OpenMusic registers 32 independent catalogue candidates. The registry is in `apps/web/src/catalog/sources/Mp3CatalogSiteSource.ts`.

## Registered sources

**User-provided:** MP3Party (`mp3party.net`), VipMuz.net (`vipmuz.net`), VipMuzic (`vipmuzic.ru`), MuzSky (`muzsky.net`).

**Priority search batch:** Muzfrog (`one.muzfrog.com`), Muzbab (`one.muzbab.net`), MP3teka (`mp3teka.com`), Soundtivo (`soundtivo.com`), Audset (`audset.ru`), TuneMir (`tunemir.com`), Hitmo (`hitmo.club`), MuzFine (`muzfine.net`), ZZZ.fm (`zzz.fm`), Zunor (`zunor.net`).

**Additional candidates:** Zvyki (`zvyki.com`), SoundLoud (`soundloud.net`), MuzPops (`muzpops.net`), MUZ-TOP (`muz-top.me`), TreKua (`trekua.com`), MUZ.MOSCOW (`muz.moscow`), Minatrix (`minatrix.fm`), EZOV (`ezov.net`), MuzReload (`muzreload.com`).

**Independent, creator and DJ libraries:** Rivrox (`rivrox.com`), Mixfolder (`mixfolder.com`), Showbiza (`showbiza.com`), Audiomack (`audiomack.com`), HearThis (`hearthis.at`), Mixcloud (`mixcloud.com`), HasenChat Music (`hasenchat.com`), THE WAVE (`thewave-music.com`), Dogmazic (`dogmazic.net`).

Registry membership means OpenMusic can recognize/import that site's HTML snapshot and resolve original track links. It does not assert that all sites have a stable API, allow automation, permit embedding or expose the same catalogue in every country.

## Automatic search

Automatic search uses a Cloudflare Pages Function at `/api/catalog-search` and runs in tiers: it checks the four user-provided sites first, then the ten broader priority sites only when the first tier has no high-confidence result. Each site preflight fetches its public homepage and `robots.txt` concurrently; successful preflight data is cached briefly, and individual network steps have strict timeouts. The endpoint discovers a same-origin HTML search form and submits the query. It skips sources that disallow crawling, fail the robots check, return an anti-bot/HTTP error, have no discoverable search form, or redirect away from their own host. No cookies, login, proxy rotation, CAPTCHA solving or anti-bot bypass is used.

The client parses the returned HTML using each site's adapter, deduplicates by artist/title and creates a result that plays through the **original track page inside OpenMusic**. The source site must permit iframe embedding and may require its own Play button. If it blocks iframe embedding or requires a separate login, OpenMusic cannot force playback. This is a page-player fallback, not a direct MP3 stream.

The remaining registered candidates are ready for local HTML import and adapter-specific search work; they are not all part of the automatic server-side query batch yet. Site markup, search forms, robots rules, geoblocks and terms change over time, so the search endpoint reports per-source failures rather than pretending all providers work.

## HTML import

1. Open a public catalogue/search/category page.
2. Save the page as complete HTML.
3. In OpenMusic → Перенос музыки, choose HTML import and upload the file.
4. Add the original page URL so relative links and artwork resolve.

The adapters parse common track/song cards, data attributes, Schema.org JSON-LD and OpenGraph metadata. Duplicate entries are merged by normalized artist + title. When browser-side URL fetching is blocked by CORS, the HTML-file workflow remains available.

## Playback and rights

OpenMusic never treats a title/card as a confirmed audio stream. Results are distinguished as either direct licensed audio (for example, Free To Use), official provider embeds (SoundCloud/YouTube), or an original catalogue page whose player must be allowed to embed. A successful iframe load is not proof of an ad-free stream: source sites may display their own ads.

No hidden media URLs are extracted, download restrictions bypassed, DRM circumvented or copyrighted MP3 files mirrored. Non-commercial use alone does not grant audio rights. For every external site, actual playback depends on its terms, embed policy, region and current availability.
