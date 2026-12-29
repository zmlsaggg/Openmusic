# MP3 catalog adapters

OpenMusic recognizes four public catalog domains as distinct metadata sources:

- MP3Party — https://mp3party.net/
- VipMuz — https://vipmuz.net/
- VipMuzic — https://vipmuzic.ru/
- MuzSky — https://muzsky.net/

## Import workflow

1. Open a public catalog/search/category page in a browser.
2. Save the page as HTML (complete page, not plain text).
3. In OpenMusic → Перенос музыки, choose HTML import and upload the saved page.
4. Paste the original page URL into the source-page URL field so relative links and artwork resolve correctly.

The adapters parse common card selectors, data attributes, Schema.org JSON-LD and OpenGraph metadata. Track identity is normalized by artist + title, so duplicate entries from multiple catalogs merge while preserving each source link.

## Browser limitations

These sites do not provide a documented public catalog API. Direct browser-side crawling is not reliable because cross-origin requests may be blocked by CORS, anti-bot pages or regional access rules. OpenMusic therefore does not pretend a URL-only import is a successful crawl: it asks for a saved HTML snapshot when direct access is blocked. No third-party CORS proxy is silently used.

The adapters collect catalog metadata and link back to the original page. They do not extract hidden media URLs, bypass download controls, or mirror copyrighted MP3 files. Audio playback is resolved through the app's supported official/licensed providers or the original catalog page.
