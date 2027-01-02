/**
 * Shared registry of catalogue hosts that the Pages Functions are allowed to
 * reach. Both the search proxy and the page reader validate against this list,
 * so a query string can never turn them into an open proxy.
 */
export type CatalogSite = {
  id: string;
  origin: string;
  host: string;
  /**
   * Direct search URL with `{q}` as the placeholder. Used before falling back to
   * scraping the homepage for a form, because form discovery fails on plenty of
   * catalogue templates.
   */
  searchUrl?: string;
};

export const CATALOG_SITES: CatalogSite[] = [
  { id: "mp3party", origin: "https://mp3party.net", host: "mp3party.net", searchUrl: "/search?q={q}" },
  { id: "vipmuz-net", origin: "https://vipmuz.net", host: "vipmuz.net", searchUrl: "/search?q={q}" },
  { id: "vipmuzic", origin: "https://vipmuzic.ru", host: "vipmuzic.ru", searchUrl: "/search?q={q}" },
  { id: "muzsky", origin: "https://muzsky.net", host: "muzsky.net", searchUrl: "/search?q={q}" },
  { id: "muzfrog", origin: "https://one.muzfrog.com", host: "muzfrog.com", searchUrl: "/search?q={q}" },
  { id: "muzbab", origin: "https://one.muzbab.net", host: "muzbab.net", searchUrl: "/search?q={q}" },
  { id: "mp3teka", origin: "https://mp3teka.com", host: "mp3teka.com", searchUrl: "/search?q={q}" },
  { id: "soundtivo", origin: "https://soundtivo.com", host: "soundtivo.com", searchUrl: "/search?q={q}" },
  { id: "audset", origin: "https://audset.ru", host: "audset.ru", searchUrl: "/search?q={q}" },
  { id: "tunemir", origin: "https://tunemir.com", host: "tunemir.com", searchUrl: "/search?q={q}" },
  { id: "hitmo", origin: "https://hitmo.club", host: "hitmo.club", searchUrl: "/search?q={q}" },
  { id: "hitmo-net", origin: "https://music.hitmo.net", host: "music.hitmo.net", searchUrl: "/search?q={q}" },
  { id: "muzfine", origin: "https://muzfine.net", host: "muzfine.net", searchUrl: "/search?q={q}" },
  { id: "zzz-fm", origin: "https://zzz.fm", host: "zzz.fm", searchUrl: "/search?q={q}" },
  { id: "zunor", origin: "https://zunor.net", host: "zunor.net", searchUrl: "/search?q={q}" },
  { id: "musify-club", origin: "https://musify.club", host: "musify.club", searchUrl: "/search?query={q}" },
  { id: "mp3uk", origin: "https://mp3uk.net", host: "mp3uk.net", searchUrl: "/search?q={q}" },
  { id: "mp3uk-platina", origin: "https://platina.mp3uk.net", host: "platina.mp3uk.net", searchUrl: "/search?q={q}" },
  { id: "muzze", origin: "https://muzze.net", host: "muzze.net", searchUrl: "/search?q={q}" },
  { id: "mp3phoenix", origin: "https://mp3phoenix.net", host: "mp3phoenix.net", searchUrl: "/search?q={q}" },
  { id: "vol-az", origin: "https://vol.az", host: "vol.az", searchUrl: "/search?q={q}" },
  { id: "muzokey", origin: "https://muzokey.net", host: "muzokey.net", searchUrl: "/search?q={q}" },
  { id: "mp3-pm", origin: "https://mp3.pm", host: "mp3.pm", searchUrl: "/search?q={q}" },
  { id: "muzub", origin: "https://muzub.net", host: "muzub.net", searchUrl: "/search?q={q}" },

  { id: "zvyki", origin: "https://zvyki.com", host: "zvyki.com", searchUrl: "/search?q={q}" },
  { id: "soundloud", origin: "https://soundloud.net", host: "soundloud.net" },
  { id: "muzpops", origin: "https://muzpops.net", host: "muzpops.net" },
  { id: "muz-top", origin: "https://muz-top.me", host: "muz-top.me" },
  { id: "trekua", origin: "https://trekua.com", host: "trekua.com" },
  { id: "muz-moscow", origin: "https://muz.moscow", host: "muz.moscow" },
  { id: "minatrix", origin: "https://minatrix.fm", host: "minatrix.fm" },
  { id: "ezov", origin: "https://ezov.net", host: "ezov.net" },
  { id: "muzreload", origin: "https://muzreload.com", host: "muzreload.com" },
  { id: "rivrox", origin: "https://rivrox.com", host: "rivrox.com" },
  { id: "mixfolder", origin: "https://mixfolder.com", host: "mixfolder.com" },
  { id: "showbiza", origin: "https://showbiza.com", host: "showbiza.com" },
  { id: "audiomack", origin: "https://audiomack.com", host: "audiomack.com" },
  { id: "hearthis", origin: "https://hearthis.at", host: "hearthis.at" },
  { id: "mixcloud", origin: "https://mixcloud.com", host: "mixcloud.com" },
  { id: "hasenchat", origin: "https://hasenchat.com", host: "hasenchat.com" },
  { id: "the-wave", origin: "https://thewave-music.com", host: "thewave-music.com" },
  { id: "dogmazic", origin: "https://dogmazic.net", host: "dogmazic.net" },

  { id: "izvuch", origin: "https://i.zvuch.com", host: "i.zvuch.com" },
  { id: "muzmos", origin: "https://muzmos.org", host: "muzmos.org" },
  { id: "muzofond-fm", origin: "https://muzofond.fm", host: "muzofond.fm" },
  { id: "vkmusic", origin: "https://vkmusic.me", host: "vkmusic.me" },
  { id: "mp3kino", origin: "https://mp3kino.net", host: "mp3kino.net" },
  { id: "mp3ru", origin: "https://mp3.ru", host: "mp3.ru" },
  { id: "vip-music", origin: "https://vip-music.net", host: "vip-music.net" },
  { id: "top-hit-ua", origin: "https://top-hit.org.ua", host: "top-hit.org.ua" },
  { id: "allmp3", origin: "https://allmp3.in", host: "allmp3.in" },
  { id: "mp3mag", origin: "https://mp3mag.net", host: "mp3mag.net" },
  { id: "free-music-ws", origin: "https://free-music.ws", host: "free-music.ws" },
  { id: "mp3park", origin: "https://mp3park.net", host: "mp3park.net" },
  { id: "music-fc", origin: "https://music-fc.ru", host: "music-fc.ru" },

  { id: "lyrics-pesni", origin: "https://lyrics-pesni.com", host: "lyrics-pesni.com" },
  { id: "drivemusic", origin: "https://drivemusic.club", host: "drivemusic.club" },
];

export function findCatalogSite(id: string): CatalogSite | undefined {
  return CATALOG_SITES.find((site) => site.id === id);
}

/** Is this URL inside one of the registered catalogue hosts? */
export function siteForUrl(value: string): CatalogSite | undefined {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return undefined;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return undefined;
  return CATALOG_SITES.find(
    (site) => url.hostname === site.host || url.hostname.endsWith("." + site.host),
  );
}

