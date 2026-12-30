/**
 * Per-site parsing profiles for the public catalogue network.
 *
 * Every catalogue host ships a different template: different card class names,
 * different `data-*` attributes, and a different way of exposing sound. A single
 * generic selector list is why results used to arrive without a playable stream.
 * Each site now gets its own adapter: where the card lives, where the title and
 * artist are stored, and how (or whether) real audio can be produced.
 *
 * Audio policy is unchanged: an inline media URL is only used when the page
 * itself declares a permissive (Creative Commons / public-domain) licence.
 * Adapters for stores that stream through their own player stay embeds — but a
 * source that cannot produce sound at all is dropped instead of shown as a
 * broken result.
 */

export type CatalogAudioMode = "embed" | "licensed-audio";

export type CatalogSiteAdapter = {
  id: string;
  host: string;
  label: string;
  audioMode: CatalogAudioMode;
  /** Card selectors that match this site's template (tried before the defaults). */
  cardSelectors: string[];
  /** Attributes that carry the track title on this site. */
  titleAttributes: string[];
  /** Attributes that carry the artist on this site. */
  artistAttributes: string[];
  /** Markup that proves the page can actually produce sound. */
  mediaHints: RegExp[];
  /** Extra hint shown next to the source in Settings. */
  hint?: string;
};

const DEFAULT_CARD_SELECTORS = [
  "[data-track]", "[data-song]", "[data-track-id]", "[data-song-id]",
  ".track-item", ".track-card", ".song-item", ".song-card",
  ".music-item", ".music-card", ".track", ".song", "article",
];

const DEFAULT_TITLE_ATTRIBUTES = ["trackTitle", "songTitle", "title", "name", "song"];
const DEFAULT_ARTIST_ATTRIBUTES = ["artist", "author", "performer", "singer", "band"];

const DEFAULT_MEDIA_HINTS: RegExp[] = [
  /<audio\b/i,
  /<source\b[^>]+src=/i,
  /data-(?:mp3|audio|sound|stream|play)=/i,
  /data-src="[^"]+\.mp3/i,
  /<iframe\b[^>]+(?:player|embed|audio)/i,
  /\.mp3(?:["'?]|$)/i,
];

type AdapterSeed = {
  id: string;
  host: string;
  label: string;
  audioMode?: CatalogAudioMode;
  cardSelectors?: string[];
  titleAttributes?: string[];
  artistAttributes?: string[];
  mediaHints?: RegExp[];
  hint?: string;
};

const SEEDS: AdapterSeed[] = [
  // ---- large Russian/Ukrainian mp3 catalogues -------------------------------
  {
    id: "mp3party",
    host: "mp3party.net",
    label: "MP3Party",
    cardSelectors: ["[data-song-id]", ".song-item", ".tracks-list .song", ".chart-song"],
    titleAttributes: ["songTitle", "title", "song"],
    artistAttributes: ["artist", "author"],
    mediaHints: [/data-song-id/i, /data-?mp3/i, /<audio\b/i, /\.mp3/i],
    hint: "Карточки песен + собственный плеер сайта",
  },
  {
    id: "vipmuz-net",
    host: "vipmuz.net",
    label: "VipMuz.net",
    cardSelectors: [".track-item", ".songs .item", "[data-track-id]"],
    titleAttributes: ["trackTitle", "title", "name"],
    artistAttributes: ["artist", "author", "performer"],
    mediaHints: [/data-file/i, /data-?mp3/i, /<audio\b/i, /\.mp3/i],
    hint: "Плеер сайта, карточки с data-track-id",
  },
  {
    id: "vipmuzic",
    host: "vipmuzic.ru",
    label: "VipMuzic.ru",
    cardSelectors: [".track", ".song", ".playlist__item"],
    titleAttributes: ["title", "name", "songTitle"],
    artistAttributes: ["artist", "author"],
    mediaHints: [/data-?mp3/i, /<audio\b/i, /\.mp3/i, /player/i],
    hint: "Плеер сайта",
  },
  {
    id: "muzsky",
    host: "muzsky.net",
    label: "MuzSky",
    cardSelectors: [".track-item", ".song-item", "[data-song-id]"],
    titleAttributes: ["title", "songTitle", "name"],
    artistAttributes: ["artist", "author"],
    mediaHints: [/data-?mp3/i, /<audio\b/i, /\.mp3/i],
  },
  {
    id: "muzofond-fm",
    host: "muzofond.fm",
    label: "Muzofond",
    cardSelectors: [".song-item", ".track-item", "[data-track]"],
    titleAttributes: ["trackTitle", "title"],
    artistAttributes: ["artist", "performer"],
    mediaHints: [/data-?mp3/i, /<audio\b/i, /\.mp3/i, /play/i],
  },
  {
    id: "zvyki",
    host: "zvyki.com",
    label: "Zvyki",
    cardSelectors: [".track", ".song", ".b-track"],
    titleAttributes: ["title", "name"],
    artistAttributes: ["artist", "author"],
    mediaHints: [/data-?mp3/i, /<audio\b/i, /\.mp3/i],
  },
  {
    id: "musify-club",
    host: "musify.club",
    label: "Musify",
    cardSelectors: [".track-row", ".album-musics .track", "[data-track-id]"],
    titleAttributes: ["title", "trackTitle"],
    artistAttributes: ["artist", "performer"],
    mediaHints: [/data-?mp3/i, /<audio\b/i, /\.mp3/i, /player/i],
  },
  {
    id: "hitmo",
    host: "hitmo.club",
    label: "Hitmo",
    cardSelectors: [".track", ".song-item", "[data-track]"],
    titleAttributes: ["title", "name"],
    artistAttributes: ["artist", "author"],
    mediaHints: [/data-?mp3/i, /<audio\b/i, /\.mp3/i],
  },
  {
    id: "muzokey",
    host: "muzokey.net",
    label: "Muzokey",
    cardSelectors: [".track-item", ".song", "[data-song]"],
    titleAttributes: ["songTitle", "title"],
    artistAttributes: ["artist", "author"],
    mediaHints: [/data-?mp3/i, /<audio\b/i, /\.mp3/i],
  },
  {
    id: "mp3-pm",
    host: "mp3.pm",
    label: "MP3.pm",
    cardSelectors: [".track", ".song", "[data-track-id]"],
    titleAttributes: ["title", "name"],
    artistAttributes: ["artist", "author"],
    mediaHints: [/data-?mp3/i, /<audio\b/i, /\.mp3/i],
  },

  // ---- creator-uploaded / licensed libraries --------------------------------
  {
    id: "dogmazic",
    host: "dogmazic.net",
    label: "Dogmazic",
    audioMode: "licensed-audio",
    cardSelectors: [".track", ".song", "article"],
    titleAttributes: ["title", "name"],
    artistAttributes: ["artist", "author"],
    mediaHints: [/\.mp3/i, /\.ogg/i, /<audio\b/i, /license/i],
    hint: "Свободные лицензии — прямой поток разрешён",
  },
  {
    id: "hearthis",
    host: "hearthis.at",
    label: "HearThis",
    audioMode: "licensed-audio",
    cardSelectors: ["[data-track-id]", ".track", "article"],
    titleAttributes: ["trackTitle", "title"],
    artistAttributes: ["artist", "user"],
    mediaHints: [/\.mp3/i, /<audio\b/i, /player/i],
  },
  {
    id: "mixcloud",
    host: "mixcloud.com",
    label: "Mixcloud",
    cardSelectors: [".cloudcast", "[data-cloudcast-id]", "article"],
    titleAttributes: ["title", "name"],
    artistAttributes: ["artist", "user"],
    mediaHints: [/player/i, /widget/i],
    hint: "Официальный встроенный плеер",
  },
  {
    id: "audiomack",
    host: "audiomack.com",
    label: "Audiomack",
    cardSelectors: [".song", ".track", "[data-song-id]"],
    titleAttributes: ["title", "songTitle"],
    artistAttributes: ["artist", "uploader"],
    mediaHints: [/player/i, /\.mp3/i, /<audio\b/i],
  },
  {
    id: "minatrix",
    host: "minatrix.fm",
    label: "Minatrix",
    audioMode: "licensed-audio",
    cardSelectors: [".track", ".song", "article"],
    titleAttributes: ["title", "name"],
    artistAttributes: ["artist", "author"],
    mediaHints: [/\.mp3/i, /<audio\b/i, /player/i],
  },

  // ---- sites that only ever expose an embedded player ----------------------
  {
    id: "mp3ru",
    host: "mp3.ru",
    label: "MP3.ru",
    audioMode: "embed",
    cardSelectors: [".product-card", ".album", "article"],
    titleAttributes: ["title", "name"],
    artistAttributes: ["artist", "performer"],
    mediaHints: [/player/i, /preview/i, /\.mp3/i],
  },
  {
    id: "mp3kino",
    host: "mp3kino.net",
    label: "MP3Kino",
    cardSelectors: [".track", ".song", "[data-track]"],
    titleAttributes: ["title", "name"],
    artistAttributes: ["artist", "author"],
    mediaHints: [/data-?mp3/i, /<audio\b/i, /\.mp3/i],
  },
];

const adapters = new Map<string, CatalogSiteAdapter>();

for (const seed of SEEDS) {
  adapters.set(seed.id, {
    id: seed.id,
    host: seed.host,
    label: seed.label,
    audioMode: seed.audioMode ?? "embed",
    cardSelectors: seed.cardSelectors ?? DEFAULT_CARD_SELECTORS,
    titleAttributes: seed.titleAttributes ?? DEFAULT_TITLE_ATTRIBUTES,
    artistAttributes: seed.artistAttributes ?? DEFAULT_ARTIST_ATTRIBUTES,
    mediaHints: seed.mediaHints ?? DEFAULT_MEDIA_HINTS,
    hint: seed.hint,
  });
}

/**
 * Adapter for any registered source. Unknown hosts still get a profile, so the
 * generic parser keeps working, but their selectors and attributes are explicit.
 */
export function getCatalogAdapter(id: string, host: string, label: string): CatalogSiteAdapter {
  const known = adapters.get(id);
  if (known) return known;
  const created: CatalogSiteAdapter = {
    id,
    host,
    label,
    audioMode: "embed",
    cardSelectors: DEFAULT_CARD_SELECTORS,
    titleAttributes: DEFAULT_TITLE_ATTRIBUTES,
    artistAttributes: DEFAULT_ARTIST_ATTRIBUTES,
    mediaHints: DEFAULT_MEDIA_HINTS,
  };
  adapters.set(id, created);
  return created;
}

export function adapterCardSelector(adapter: CatalogSiteAdapter): string {
  return [...adapter.cardSelectors, ...DEFAULT_CARD_SELECTORS].join(",");
}

/** Short human label describing how this source can actually produce sound. */
export function catalogAudioModeLabel(id: string, host: string, label: string): string {
  const adapter = getCatalogAdapter(id, host, label);
  if (adapter.hint) return adapter.hint;
  return adapter.audioMode === "licensed-audio"
    ? "прямой поток по свободной лицензии"
    : "плеер сайта";
}

export type CatalogAudioProbe = {
  /** `true` when the page contains any markup that can produce sound. */
  playable: boolean;
  audioElements: number;
  mediaLinks: number;
  embeds: number;
  licensedAudio: number;
  reason?: string;
};

/**
 * Decide whether a parsed search page can actually play sound. Sources that
 * return cards but no media at all are dropped, so search never shows a track
 * that is guaranteed to be silent.
 */
export function probeCatalogAudio(
  html: string,
  adapter: CatalogSiteAdapter,
  licensedAudioCount: number,
): CatalogAudioProbe {
  const audioElements = (html.match(/<audio\b/gi) ?? []).length;
  const mediaLinks = (html.match(/\.(?:mp3|m4a|aac|ogg)(?:["'?\s]|$)/gi) ?? []).length;
  const embeds = (html.match(/<iframe\b[^>]+(?:player|embed|audio|sound)/gi) ?? []).length;
  const hints = adapter.mediaHints.some((pattern) => pattern.test(html));
  const playable = licensedAudioCount > 0 || hints || audioElements > 0 || embeds > 0 || mediaLinks > 0;

  return {
    playable,
    audioElements,
    mediaLinks,
    embeds,
    licensedAudio: licensedAudioCount,
    reason: playable
      ? undefined
      : "Страница поиска не содержит ни плеера, ни аудиоссылок — источник пропущен, чтобы не показывать неиграющие треки.",
  };
}
