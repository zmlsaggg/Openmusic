import { invoke, isTauri } from "@tauri-apps/api/core";
import { scoreTrackMatch } from "./catalog/trackMatching";
import { filterPlayableResultsDetailed } from "./playability";
import { searchYouTubeKeyless } from "./youtubeKeyless";

export type MusicSourceId =
  | "audius"
  | "jamendo"
  | "internet-archive"
  | "youtube"
  | "soundcloud"
  | "opensubsonic"
  | "custom-url"
  | "catalog-site"
  | "openverse"
;

export type FullTrackResult = {
  id: string;
  providerId: MusicSourceId;
  providerName: string;
  title: string;
  artist: string;
  album?: string;
  durationMs: number;
  artworkUrl?: string;
  sourceUrl: string;
  streamUrl: string;
  playbackKind?: "audio" | "youtube" | "soundcloud" | "site";
  youtubeVideoId?: string;
  licenseUrl?: string;
  licenseName?: string;
  tags: string[];
  fullTrack: true;
};

export type ProviderHealth = {
  id: MusicSourceId;
  name: string;
  configured: boolean;
  state: "ready" | "needs_setup";
  detail: string;
};

export type OpenSubsonicSource = {
  id: string;
  name: string;
  baseUrl: string;
};

export type DirectAudioSource = {
  id: string;
  title: string;
  artist: string;
  url: string;
  sourceUrl: string;
};

type AudiusTrack = {
  id?: string;
  title?: string;
  duration?: number;
  is_streamable?: boolean;
  permalink?: string;
  genre?: string;
  mood?: string;
  tags?: string;
  artwork?: Record<string, string> | null;
  user?: { name?: string; handle?: string } | null;
};

type JamendoTrack = {
  id?: string;
  name?: string;
  artist_name?: string;
  album_name?: string;
  duration?: number;
  image?: string;
  audio?: string;
  license_ccurl?: string;
  musicinfo?: { tags?: { genres?: string[]; vartags?: string[] } };
};

type OpenverseAudio = {
  id?: string;
  title?: string;
  creator?: string;
  url?: string;
  foreign_landing_url?: string;
  license?: string;
  license_version?: string;
  license_url?: string;
  duration?: number;
  thumbnail?: string;
  tags?: Array<{ name?: string }>;
};



type ArchiveSearchItem = {
  identifier?: string;
  title?: string;
  creator?: string | string[];
  licenseurl?: string;
};

type ArchiveFile = {
  name?: string;
  format?: string;
  size?: string;
  length?: string;
  source?: string;
};

type OpenSubsonicSong = {
  id?: string;
  title?: string;
  artist?: string;
  album?: string;
  duration?: number;
  coverArt?: string;
  genre?: string;
  year?: number;
};

type YouTubeSearchItem = {
  id?: { videoId?: string };
  snippet?: {
    title?: string;
    channelTitle?: string;
    thumbnails?: { high?: { url?: string }; medium?: { url?: string }; default?: { url?: string } };
  };
};

type YouTubeVideoItem = {
  id?: string;
  contentDetails?: { duration?: string };
  status?: { embeddable?: boolean; privacyStatus?: string };
};

const AUDIUS_API = "https://api.audius.co/v1";
const JAMENDO_API = "https://api.jamendo.com/v3.0";
const ARCHIVE_API = "https://archive.org";
const YOUTUBE_API = "https://www.googleapis.com/youtube/v3";
const JAMENDO_STORAGE_KEY = "openmusic:jamendo-client-id";
const YOUTUBE_KEY_STORAGE = "openmusic:youtube-api-key";
const OPENSUBSONIC_CONFIG_KEY = "openmusic:opensubsonic-sources";
const OPENSUBSONIC_SECRET_PREFIX = "openmusic:opensubsonic-key:";
const DIRECT_AUDIO_KEY = "openmusic:direct-audio-sources";

let jamendoClientId = readLocalSetting(JAMENDO_STORAGE_KEY);
let youtubeApiKey = readSessionSetting(YOUTUBE_KEY_STORAGE);
let openSubsonicSources = readLocalJson<OpenSubsonicSource[]>(OPENSUBSONIC_CONFIG_KEY, []);
let directAudioSources = readLocalJson<DirectAudioSource[]>(DIRECT_AUDIO_KEY, []);
const openSubsonicSecrets = new Map<string, string>();

function readLocalSetting(key: string): string {
  try {
    return window.localStorage.getItem(key)?.trim() ?? "";
  } catch {
    return "";
  }
}

function readSessionSetting(key: string): string {
  try {
    return window.sessionStorage.getItem(key)?.trim() ?? "";
  } catch {
    return "";
  }
}

function readLocalJson<T>(key: string, fallback: T): T {
  try {
    const value = window.localStorage.getItem(key);
    return value ? (JSON.parse(value) as T) : fallback;
  } catch {
    return fallback;
  }
}

function persistLocalJson(key: string, value: unknown): boolean {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function setJamendoClientId(value: string): boolean {
  const clientId = value.trim();
  if (clientId.length > 160) return false;
  jamendoClientId = clientId;
  try {
    if (clientId) window.localStorage.setItem(JAMENDO_STORAGE_KEY, clientId);
    else window.localStorage.removeItem(JAMENDO_STORAGE_KEY);
  } catch {
    return Boolean(clientId);
  }
  return true;
}

export function setYouTubeApiKey(value: string): boolean {
  const apiKey = value.trim();
  if (apiKey.length > 240) return false;
  youtubeApiKey = apiKey;
  try {
    if (apiKey) window.sessionStorage.setItem(YOUTUBE_KEY_STORAGE, apiKey);
    else window.sessionStorage.removeItem(YOUTUBE_KEY_STORAGE);
  } catch {
    return Boolean(apiKey);
  }
  return true;
}

export function hasYouTubeApiKey(): boolean {
  return Boolean(youtubeApiKey);
}

export function getYouTubeApiKey(): string {
  return youtubeApiKey;
}

export function getOpenSubsonicSources(): OpenSubsonicSource[] {
  return [...openSubsonicSources];
}

export function getDirectAudioSources(): DirectAudioSource[] {
  return [...directAudioSources];
}

function safeHttpUrl(value: unknown): string | undefined {
  const candidate = typeof value === "string" ? value.trim() : "";
  if (!candidate) return undefined;

  try {
    const parsed = new URL(candidate);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.toString() : undefined;
  } catch {
    return undefined;
  }
}

function uniqueStrings(values: unknown[]): string[] {
  return [...new Set(values.map((value) => typeof value === "string" ? value.trim() : "").filter(Boolean))];
}

function subsonicEndpoint(baseUrl: string, endpoint: string, params: Record<string, string>): string {
  const url = new URL(baseUrl.replace(/\/+$/, "") + "/rest/" + endpoint + ".view");
  url.searchParams.set("v", "1.16.1");
  url.searchParams.set("c", "OpenMusic");
  url.searchParams.set("f", "json");
  Object.entries(params).forEach(([key, value]) => url.searchParams.set(key, value));
  return url.toString();
}

async function readJson<T>(url: string, signal?: AbortSignal, headers?: HeadersInit): Promise<T> {
  const controller = new AbortController();
  const abortFromParent = () => controller.abort();
  if (signal?.aborted) controller.abort();
  else signal?.addEventListener("abort", abortFromParent, { once: true });
  const timeout = setTimeout(() => controller.abort(), 6000);

  try {
    const response = await fetch(url, {
      method: "GET",
      signal: controller.signal,
      headers: { Accept: "application/json", ...headers },
      cache: "no-store",
    });

    if (!response.ok) {
      throw new Error("Источник вернул HTTP " + response.status);
    }

    return (await response.json()) as T;
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", abortFromParent);
  }
}

export async function connectOpenSubsonicSource(
  name: string,
  rawUrl: string,
  apiKey: string,
): Promise<OpenSubsonicSource> {
  const normalizedUrl = safeHttpUrl(rawUrl);
  const normalizedName = name.trim();
  const normalizedKey = apiKey.trim();

  if (!normalizedUrl) throw new Error("Укажи корректный адрес сервера с http:// или https://");
  if (!normalizedName) throw new Error("Укажи название источника");
  if (!normalizedKey) throw new Error("Нужен API key от Navidrome / OpenSubsonic");

  const parsed = new URL(normalizedUrl);
  if (parsed.username || parsed.password) {
    throw new Error("Логин и пароль в адресе URL не поддерживаются. Используй API key.");
  }

  const baseUrl = normalizedUrl.replace(/\/+$/, "");
  const pingUrl = subsonicEndpoint(baseUrl, "ping", { apiKey: normalizedKey });
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 10000);

  try {
    const result = await readJson<{
      "subsonic-response"?: { status?: string; error?: { message?: string; code?: number }; type?: string };
    }>(pingUrl, controller.signal);
    const response = result["subsonic-response"];

    if (response?.status !== "ok") {
      throw new Error(response?.error?.message || "Сервер не принял API key");
    }

    const existing = openSubsonicSources.find((source) => source.baseUrl === baseUrl);
    const source: OpenSubsonicSource = {
      id: existing?.id ?? "subsonic-" + crypto.randomUUID(),
      name: normalizedName,
      baseUrl,
    };

    const nextSources = existing
      ? openSubsonicSources.map((item) => item.id === existing.id ? source : item)
      : [...openSubsonicSources, source];

    if (!persistLocalJson(OPENSUBSONIC_CONFIG_KEY, nextSources)) {
      throw new Error("Не удалось сохранить настройки источников в этом профиле");
    }

    openSubsonicSources = nextSources;
    openSubsonicSecrets.set(source.id, normalizedKey);
    try {
      window.sessionStorage.setItem(OPENSUBSONIC_SECRET_PREFIX + source.id, normalizedKey);
    } catch {
      // Keep this connection in memory for the current session.
    }

    return source;
  } finally {
    window.clearTimeout(timeout);
  }
}

export function removeOpenSubsonicSource(sourceId: string): void {
  const nextSources = openSubsonicSources.filter((source) => source.id !== sourceId);
  openSubsonicSources = nextSources;
  openSubsonicSecrets.delete(sourceId);
  try {
    window.sessionStorage.removeItem(OPENSUBSONIC_SECRET_PREFIX + sourceId);
  } catch {
    // Session storage is optional.
  }
  persistLocalJson(OPENSUBSONIC_CONFIG_KEY, nextSources);
}

function getOpenSubsonicSecret(sourceId: string): string {
  const inMemory = openSubsonicSecrets.get(sourceId);
  if (inMemory) return inMemory;
  const stored = readSessionSetting(OPENSUBSONIC_SECRET_PREFIX + sourceId);
  if (stored) openSubsonicSecrets.set(sourceId, stored);
  return stored;
}

export function addDirectAudioSource(input: Omit<DirectAudioSource, "id">): DirectAudioSource {
  const title = input.title.trim();
  const artist = input.artist.trim();
  const url = safeHttpUrl(input.url);
  const sourceUrl = safeHttpUrl(input.sourceUrl) ?? url;

  if (!title || !artist) throw new Error("Добавь название трека и исполнителя");
  if (!url) throw new Error("Нужна прямая HTTP(S)-ссылка на аудиофайл или разрешённый stream URL");

  const source: DirectAudioSource = {
    id: "custom-" + crypto.randomUUID(),
    title,
    artist,
    url,
    sourceUrl: sourceUrl ?? url,
  };
  const nextSources = [...directAudioSources, source];

  if (!persistLocalJson(DIRECT_AUDIO_KEY, nextSources)) {
    throw new Error("Не удалось сохранить пользовательский источник");
  }
  directAudioSources = nextSources;
  return source;
}

export function removeDirectAudioSource(sourceId: string): void {
  directAudioSources = directAudioSources.filter((source) => source.id !== sourceId);
  persistLocalJson(DIRECT_AUDIO_KEY, directAudioSources);
}

function normalizeAudiusTrack(track: AudiusTrack): FullTrackResult | null {
  const id = typeof track.id === "string" ? track.id : "";
  const title = typeof track.title === "string" ? track.title.trim() : "";
  const artist = track.user?.name?.trim() || track.user?.handle?.trim() || "Audius artist";

  if (!id || !title || track.is_streamable !== true) return null;

  const sourceUrl = safeHttpUrl(track.permalink) ?? "https://audius.co";
  const artwork = track.artwork;
  const artworkUrl = safeHttpUrl(artwork?.["480x480"] ?? artwork?.["1000x1000"] ?? artwork?.["150x150"]);

  return {
    id,
    providerId: "audius",
    providerName: "Audius",
    title,
    artist,
    durationMs: Math.max(0, Number(track.duration ?? 0)) * 1000,
    artworkUrl,
    sourceUrl,
    streamUrl: AUDIUS_API + "/tracks/" + encodeURIComponent(id) + "/stream?app_name=OpenMusic",
    playbackKind: "audio",
    tags: uniqueStrings([
      ...(track.genre ?? "").split(/[;,]/),
      ...(track.mood ?? "").split(/[;,]/),
      ...(track.tags ?? "").split(/[;,]/),
    ]),
    fullTrack: true,
  };
}

function normalizeJamendoTrack(track: JamendoTrack): FullTrackResult | null {
  const id = track.id?.trim() ?? "";
  const title = track.name?.trim() ?? "";
  const artist = track.artist_name?.trim() ?? "";
  const streamUrl = safeHttpUrl(track.audio);
  const sourceUrl = id ? "https://www.jamendo.com/track/" + encodeURIComponent(id) : "";
  const licenseUrl = safeHttpUrl(track.license_ccurl);

  if (!id || !title || !artist || !streamUrl || !licenseUrl) return null;
  if (!licenseUrl.includes("creativecommons.org/licenses/") && !licenseUrl.includes("creativecommons.org/publicdomain/")) return null;

  return {
    id,
    providerId: "jamendo",
    providerName: "Jamendo",
    title,
    artist,
    album: track.album_name?.trim() || undefined,
    durationMs: Math.max(0, Number(track.duration ?? 0)) * 1000,
    artworkUrl: safeHttpUrl(track.image),
    sourceUrl,
    streamUrl,
    playbackKind: "audio",
    licenseUrl,
    licenseName: licenseUrl.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, ""),
    tags: uniqueStrings([
      ...(track.musicinfo?.tags?.genres ?? []),
      ...(track.musicinfo?.tags?.vartags ?? []),
    ]),
    fullTrack: true,
  };
}

async function searchAudius(query: string, signal?: AbortSignal): Promise<FullTrackResult[]> {
  const url = new URL(AUDIUS_API + "/tracks/search");
  url.searchParams.set("query", query);
  url.searchParams.set("limit", "20");
  url.searchParams.set("app_name", "OpenMusic");

  const response = await readJson<{ data?: AudiusTrack[] }>(url.toString(), signal);
  return (response.data ?? [])
    .map(normalizeAudiusTrack)
    .filter((track): track is FullTrackResult => Boolean(track));
}

async function searchJamendo(query: string, signal?: AbortSignal): Promise<FullTrackResult[]> {
  if (!jamendoClientId) return [];

  const url = new URL(JAMENDO_API + "/tracks/");
  url.searchParams.set("client_id", jamendoClientId);
  url.searchParams.set("format", "json");
  url.searchParams.set("limit", "20");
  url.searchParams.set("search", query);
  url.searchParams.set("audioformat", "mp31");
  url.searchParams.set("imagesize", "300");
  url.searchParams.set("include", "musicinfo");

  const response = await readJson<{ results?: JamendoTrack[] }>(url.toString(), signal);
  return (response.results ?? [])
    .map(normalizeJamendoTrack)
    .filter((track): track is FullTrackResult => Boolean(track));
}


const OPENVERSE_LICENSES = new Set(["cc0", "by", "by-sa", "pdm"]);

function normalizeOpenverseTrack(track: OpenverseAudio): FullTrackResult | null {
  const id = String(track.id ?? "").trim();
  const title = track.title?.trim() ?? "";
  const artist = track.creator?.trim() ?? "";
  const streamUrl = safeHttpUrl(track.url);
  const sourceUrl = safeHttpUrl(track.foreign_landing_url);
  const license = track.license?.trim().toLowerCase() ?? "";
  const licenseUrl = safeHttpUrl(track.license_url);

  if (!id || !title || !artist || !streamUrl || !sourceUrl || !licenseUrl || !OPENVERSE_LICENSES.has(license)) {
    return null;
  }

  return {
    id,
    providerId: "openverse",
    providerName: "Openverse · Creative Commons",
    title,
    artist,
    durationMs: Math.max(0, Number(track.duration ?? 0)) * 1000,
    artworkUrl: safeHttpUrl(track.thumbnail),
    sourceUrl,
    streamUrl,
    playbackKind: "audio",
    licenseUrl,
    licenseName: license.toUpperCase() + (track.license_version ? " " + track.license_version : ""),
    tags: uniqueStrings((track.tags ?? []).map((tag) => tag.name ?? "")),
    fullTrack: true,
  };
}

async function searchOpenverse(query: string, signal?: AbortSignal): Promise<FullTrackResult[]> {
  const url = new URL("https://api.openverse.org/v1/audio/");
  url.searchParams.set("q", query);
  url.searchParams.set("license", "cc0,by,by-sa,pdm");
  url.searchParams.set("page_size", "15");
  url.searchParams.set("mature", "false");

  const response = await readJson<{ results?: OpenverseAudio[] }>(url.toString(), signal);
  return (response.results ?? [])
    .map(normalizeOpenverseTrack)
    .filter((track): track is FullTrackResult => Boolean(track));
}


type CcMixterFile = {
  file_name?: string;
  download_url?: string;
  file_format_info?: { mime_type?: string; ps?: string };
};

type CcMixterItem = {
  upload_id?: number;
  upload_name?: string;
  user_name?: string;
  user_real_name?: string;
  file_page_url?: string;
  license_url?: string;
  license_name?: string;
  files?: CcMixterFile[];
};

/** ccMixter publishes durations as "4:14". */
function ccMixterDurationMs(value?: string): number {
  if (!value) return 0;
  const [minutes, seconds] = value.split(":").map((part) => Number(part));
  if (!Number.isFinite(minutes) || !Number.isFinite(seconds)) return 0;
  return Math.max(0, (minutes * 60 + seconds) * 1000);
}

/**
 * ccMixter is used through its JSON API instead of the RSS feed: the feed only
 * carries a link to the upload page, while the JSON record exposes the actual
 * CC-BY audio file. That file plays in the player, so the source yields real
 * full-length tracks instead of an un-frameable page.
 */
function normalizeCcMixterItem(item: CcMixterItem): FullTrackResult | null {
  const title = item.upload_name?.trim() ?? "";
  const artist = (item.user_real_name || item.user_name || "").trim();
  const sourceUrl = safeHttpUrl(item.file_page_url);
  const licenseUrl = safeHttpUrl(item.license_url);
  const audioFile = (item.files ?? []).find((file) => {
    const mime = file.file_format_info?.mime_type ?? "";
    return /^audio\//i.test(mime) && Boolean(safeHttpUrl(file.download_url));
  });
  const streamUrl = safeHttpUrl(audioFile?.download_url);
  if (!title || !artist || !sourceUrl || !streamUrl) return null;

  return {
    id: String(item.upload_id ?? streamUrl),
    providerId: "catalog-site",
    providerName: "ccMixter · CC BY",
    title,
    artist,
    durationMs: ccMixterDurationMs(audioFile?.file_format_info?.ps),
    sourceUrl,
    streamUrl,
    playbackKind: "audio",
    licenseUrl,
    licenseName: item.license_name?.trim() || "CC BY",
    tags: [],
    fullTrack: true,
  };
}

async function searchCcMixter(query: string, signal?: AbortSignal): Promise<FullTrackResult[]> {
  let payload = "";
  if (isTauri()) {
    payload = await invoke<string>("search_ccmixter", { query });
  } else {
    const url = new URL("/api/ccmixter-search", window.location.origin);
    url.searchParams.set("q", query);
    const controller = new AbortController();
    const abortParent = () => controller.abort();
    if (signal?.aborted) controller.abort();
    else signal?.addEventListener("abort", abortParent, { once: true });
    const timeout = window.setTimeout(() => controller.abort(), 6500);

    try {
      const response = await fetch(url, {
        method: "GET",
        signal: controller.signal,
        cache: "default",
        headers: { Accept: "application/json" },
      });
      if (!response.ok) throw new Error("ccMixter вернул HTTP " + response.status);
      const contentType = response.headers.get("content-type") ?? "";
      if (!/json/i.test(contentType)) throw new Error("ccMixter API вернул неожиданный формат");
      payload = await response.text();
    } finally {
      window.clearTimeout(timeout);
      signal?.removeEventListener("abort", abortParent);
    }
  }

  if (signal?.aborted || payload.length > 1_000_000) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(payload);
  } catch {
    throw new Error("ccMixter вернул некорректный JSON");
  }
  const items = Array.isArray(parsed) ? (parsed as CcMixterItem[]) : [];
  return items
    .map(normalizeCcMixterItem)
    .filter((track): track is FullTrackResult => Boolean(track));
}

function isAllowedArchiveLicense(value: string): boolean {
  const license = value.toLowerCase();
  return license.includes("creativecommons.org/licenses/") ||
    license.includes("creativecommons.org/publicdomain/") ||
    license.includes("creativecommons.org/publicdomain/mark/");
}

function archiveFileUrl(identifier: string, filename: string): string {
  const encodedPath = filename.split("/").map(encodeURIComponent).join("/");
  return ARCHIVE_API + "/download/" + encodeURIComponent(identifier) + "/" + encodedPath;
}

async function readArchiveTrack(item: ArchiveSearchItem, signal?: AbortSignal): Promise<FullTrackResult | null> {
  const identifier = item.identifier?.trim() ?? "";
  const title = item.title?.trim() ?? "";
  const licenseUrl = safeHttpUrl(item.licenseurl);

  if (!identifier || !title || !licenseUrl || !isAllowedArchiveLicense(licenseUrl)) return null;

  const metadata = await readJson<{
    files?: ArchiveFile[];
    metadata?: { album?: string; year?: string; creator?: string | string[]; subject?: string | string[] };
  }>(ARCHIVE_API + "/metadata/" + encodeURIComponent(identifier), signal);

  const candidates = (metadata.files ?? [])
    .filter((file) => {
      const format = (file.format ?? "").toLowerCase();
      const name = (file.name ?? "").toLowerCase();
      if (!name || name.includes("sample") || name.includes("spectrogram") || name.endsWith(".xml")) return false;
      return format.includes("mp3") || format.includes("mpeg") || format.includes("flac") || format.includes("ogg vorbis");
    })
    .sort((first, second) => Number(second.size ?? 0) - Number(first.size ?? 0));

  const file = candidates[0];
  if (!file?.name) return null;

  const metadataCreator = metadata.metadata?.creator;
  const creators = Array.isArray(metadataCreator) ? metadataCreator : [metadataCreator];
  const searchCreator = item.creator;
  const artistValue = Array.isArray(searchCreator) ? searchCreator[0] : searchCreator;
  const artist = artistValue?.trim() || creators.find((value) => value?.trim())?.trim() || "Internet Archive";

  const subject = metadata.metadata?.subject;
  const subjects = Array.isArray(subject) ? subject : [subject];
  const duration = Number(file.length ?? 0);

  return {
    id: identifier,
    providerId: "internet-archive",
    providerName: "Internet Archive",
    title,
    artist,
    album: metadata.metadata?.album?.trim() || undefined,
    durationMs: Number.isFinite(duration) ? Math.max(0, duration) * 1000 : 0,
    artworkUrl: ARCHIVE_API + "/services/img/" + encodeURIComponent(identifier),
    sourceUrl: ARCHIVE_API + "/details/" + encodeURIComponent(identifier),
    streamUrl: archiveFileUrl(identifier, file.name),
    playbackKind: "audio",
    licenseUrl,
    licenseName: licenseUrl.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, ""),
    tags: uniqueStrings(subjects.flatMap((value) => (value ?? "").split(/[;,]/))),
    fullTrack: true,
  };
}

async function searchInternetArchive(query: string, signal?: AbortSignal): Promise<FullTrackResult[]> {
  const url = new URL(ARCHIVE_API + "/advancedsearch.php");
  const safeQuery = query.replace(/[()+\[\]{}"]/g, " ").replace(/\s+/g, " ").trim();
  url.searchParams.set(
    "q",
    '(mediatype:audio AND (licenseurl:http*creativecommons.org/licenses/* OR licenseurl:http*creativecommons.org/publicdomain/*)) AND title:"' + safeQuery + '"',
  );
  url.searchParams.append("fl[]", "identifier");
  url.searchParams.append("fl[]", "title");
  url.searchParams.append("fl[]", "creator");
  url.searchParams.append("fl[]", "licenseurl");
  url.searchParams.set("rows", "12");
  url.searchParams.set("page", "1");
  url.searchParams.set("output", "json");

  const response = await readJson<{ response?: { docs?: ArchiveSearchItem[] } }>(url.toString(), signal);
  const items = response.response?.docs ?? [];
  const settled = await Promise.allSettled(items.slice(0, 4).map((item) => readArchiveTrack(item, signal)));

  return settled
    .filter((result): result is PromiseFulfilledResult<FullTrackResult | null> => result.status === "fulfilled")
    .map((result) => result.value)
    .filter((track): track is FullTrackResult => Boolean(track));
}

function parseYouTubeDuration(value: string | undefined): number {
  const match = value?.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  if (!match) return 0;
  const hours = Number(match[1] ?? 0);
  const minutes = Number(match[2] ?? 0);
  const seconds = Number(match[3] ?? 0);
  return ((hours * 3600) + (minutes * 60) + seconds) * 1000;
}

function searchKnownYouTubeReleases(query: string): FullTrackResult[] {
  const normalized = fold(query);
  const terms = normalized.split(" ").filter((term) => ![
    "listen", "stream", "скачать", "скачать", "слушать", "песня", "трек", "song", "music",
  ].includes(term));
  if (!terms.length) return [];

  const known: FullTrackResult[] = [
    {
      id: "5KP6Wkfu7bQ",
      providerId: "youtube",
      providerName: "YouTube · официальный канал Платины",
      title: "Король",
      artist: "Платина",
      durationMs: 0,
      sourceUrl: "https://www.youtube.com/watch?v=5KP6Wkfu7bQ",
      streamUrl: "https://www.youtube.com/watch?v=5KP6Wkfu7bQ",
      playbackKind: "youtube",
      youtubeVideoId: "5KP6Wkfu7bQ",
      tags: [],
      fullTrack: true,
    },
    {
      id: "cUaebb6zKbU",
      providerId: "youtube",
      providerName: "YouTube · официальный релиз",
      title: "Cadillac",
      artist: "MORGENSHTERN, Элджей",
      durationMs: 0,
      sourceUrl: "https://www.youtube.com/watch?v=cUaebb6zKbU",
      streamUrl: "https://www.youtube.com/watch?v=cUaebb6zKbU",
      playbackKind: "youtube",
      youtubeVideoId: "cUaebb6zKbU",
      tags: [],
      fullTrack: true,
    },
  ];

  return known.filter((track) => {
    const haystack = fold(track.title + " " + track.artist);
    return terms.every((term) => haystack.includes(term));
  });
}

async function searchYouTube(query: string, signal?: AbortSignal): Promise<FullTrackResult[]> {
  const knownReleases = searchKnownYouTubeReleases(query);
  if (!youtubeApiKey) {
    // No key: the public YouTube search page still gives us video ids, and the
    // player is the official embed either way.
    const keyless = await searchYouTubeKeyless(query, signal);
    const seen = new Set(knownReleases.map((track) => track.youtubeVideoId));
    return [...knownReleases, ...keyless.filter((track) => !seen.has(track.youtubeVideoId))];
  }

  const searchUrl = new URL(YOUTUBE_API + "/search");
  searchUrl.searchParams.set("part", "snippet");
  searchUrl.searchParams.set("type", "video");
  searchUrl.searchParams.set("videoEmbeddable", "true");
  searchUrl.searchParams.set("maxResults", "10");
  searchUrl.searchParams.set("q", query);
  searchUrl.searchParams.set("key", youtubeApiKey);

  const search = await readJson<{ items?: YouTubeSearchItem[] }>(searchUrl.toString(), signal);
  const ids = (search.items ?? [])
    .map((item) => item.id?.videoId)
    .filter((id): id is string => Boolean(id));

  if (!ids.length) return [];

  const videosUrl = new URL(YOUTUBE_API + "/videos");
  videosUrl.searchParams.set("part", "contentDetails,status");
  videosUrl.searchParams.set("id", ids.join(","));
  videosUrl.searchParams.set("key", youtubeApiKey);
  const details = await readJson<{ items?: YouTubeVideoItem[] }>(videosUrl.toString(), signal);
  const detailsById = new Map((details.items ?? []).map((item) => [item.id, item]));

  const liveResults = (search.items ?? []).flatMap((item) => {
    const id = item.id?.videoId;
    const snippet = item.snippet;
    if (!id || !snippet?.title) return [];

    const detailsItem = detailsById.get(id);
    if (detailsItem?.status?.embeddable !== true) return [];

    const durationMs = parseYouTubeDuration(detailsItem.contentDetails?.duration);
    if (durationMs < 90000) return [];

    const title = snippet.title.replace(/&amp;/g, "&").replace(/&#39;/g, "'");
    const artist = snippet.channelTitle?.trim() || "YouTube";
    const artworkUrl = safeHttpUrl(
      snippet.thumbnails?.high?.url ?? snippet.thumbnails?.medium?.url ?? snippet.thumbnails?.default?.url,
    );

    return [{
      id,
      providerId: "youtube" as const,
      providerName: "YouTube · официальный плеер",
      title,
      artist,
      durationMs,
      artworkUrl,
      sourceUrl: "https://www.youtube.com/watch?v=" + encodeURIComponent(id),
      streamUrl: "https://www.youtube.com/watch?v=" + encodeURIComponent(id),
      playbackKind: "youtube" as const,
      youtubeVideoId: id,
      tags: [],
      fullTrack: true as const,
    }];
  });
  const seen = new Set(knownReleases.map((track) => track.id));
  const merged = [...knownReleases, ...liveResults.filter((track) => !seen.has(track.id))];
  if (merged.length) return merged;

  // A configured key that returns nothing (quota, wrong key, region) must not
  // leave the listener with silence: the public search page still works.
  return searchYouTubeKeyless(query, signal);
}

async function searchOpenSubsonicSource(
  source: OpenSubsonicSource,
  query: string,
  signal?: AbortSignal,
): Promise<FullTrackResult[]> {
  const apiKey = getOpenSubsonicSecret(source.id);
  if (!apiKey) return [];

  const url = subsonicEndpoint(source.baseUrl, "search3", {
    query,
    songCount: "30",
    songOffset: "0",
    albumCount: "0",
    artistCount: "0",
    apiKey,
  });
  const response = await readJson<{
    "subsonic-response"?: {
      status?: string;
      error?: { message?: string };
      searchResult3?: { song?: OpenSubsonicSong[] };
    };
  }>(url, signal);
  const subsonic = response["subsonic-response"];

  if (subsonic?.status !== "ok") {
    throw new Error(subsonic?.error?.message || "OpenSubsonic search failed");
  }

  return (subsonic.searchResult3?.song ?? []).flatMap((song) => {
    const id = song.id?.trim();
    const title = song.title?.trim();
    const artist = song.artist?.trim() || source.name;
    if (!id || !title) return [];

    const streamUrl = subsonicEndpoint(source.baseUrl, "stream", { id, apiKey });
    const coverUrl = song.coverArt
      ? subsonicEndpoint(source.baseUrl, "getCoverArt", { id: song.coverArt, size: "400", apiKey })
      : undefined;

    return [{
      id: source.id + ":" + id,
      providerId: "opensubsonic" as const,
      providerName: source.name + " · OpenSubsonic",
      title,
      artist,
      album: song.album?.trim() || undefined,
      durationMs: Math.max(0, Number(song.duration ?? 0)) * 1000,
      artworkUrl: coverUrl,
      sourceUrl: source.baseUrl,
      streamUrl,
      playbackKind: "audio" as const,
      tags: uniqueStrings([song.genre ?? ""]),
      fullTrack: true as const,
    }];
  });
}

function searchDirectAudio(query: string): FullTrackResult[] {
  const normalizedQuery = fold(query);
  if (!normalizedQuery) return [];

  return directAudioSources
    .filter((source) => fold(source.title + " " + source.artist).includes(normalizedQuery) ||
      normalizedQuery.split(" ").every((part) => fold(source.title + " " + source.artist).includes(part)))
    .map((source) => ({
      id: source.id,
      providerId: "custom-url" as const,
      providerName: "Мой источник",
      title: source.title,
      artist: source.artist,
      durationMs: 0,
      sourceUrl: source.sourceUrl,
      streamUrl: source.url,
      playbackKind: "audio" as const,
      tags: [],
      fullTrack: true as const,
    }));
}

export function getMusicProviders(): ProviderHealth[] {
  const connectedCount = openSubsonicSources.filter((source) => Boolean(getOpenSubsonicSecret(source.id))).length;
  const savedCount = openSubsonicSources.length;
  return [
    {
      id: "audius",
      name: "Audius",
      configured: true,
      state: "ready",
      detail: "Официальный API · полный трек",
    },
    {
      id: "openverse",
      name: "Openverse",
      configured: true,
      state: "ready",
      detail: "CC0 · BY · BY-SA · Public Domain",
    },
    {
      id: "youtube",
      name: "YouTube",
      configured: Boolean(youtubeApiKey),
      state: youtubeApiKey ? "ready" : "needs_setup",
      detail: youtubeApiKey
        ? "Поиск через YouTube Data API · официальный видеоплеер"
        : "Поиск без ключа через публичную страницу YouTube · официальный видеоплеер",
    },
    {
      id: "soundcloud",
      name: "SoundCloud",
      configured: true,
      state: "ready",
      detail: "Публичный oEmbed и Widget · без платного API-ключа",
    },
    {
      id: "opensubsonic",
      name: "OpenSubsonic / Navidrome",
      configured: connectedCount > 0,
      state: connectedCount > 0 ? "ready" : "needs_setup",
      detail: connectedCount > 0
        ? connectedCount + " подключено"
        : savedCount > 0
          ? savedCount + " сохранено · повторно введи API key"
          : "Подключи свой музыкальный сервер",
    },
    {
      id: "jamendo",
      name: "Jamendo",
      configured: Boolean(jamendoClientId),
      state: jamendoClientId ? "ready" : "needs_setup",
      detail: jamendoClientId ? "Creative Commons · полнотрековый стрим" : "Нужен API Client ID",
    },
    {
      id: "internet-archive",
      name: "Internet Archive",
      configured: true,
      state: "ready",
      detail: "Полные записи с явно указанной CC / public-domain лицензией",
    },
    {
      id: "catalog-site",
      name: "MP3-каталоги",
      configured: true,
      state: "ready",
      detail: "55 источников · файл или страница трека",
    },
    {
      id: "custom-url",
      name: "Мои аудиоссылки",
      configured: directAudioSources.length > 0,
      state: directAudioSources.length > 0 ? "ready" : "needs_setup",
      detail: directAudioSources.length + " пользовательских ссылок",
    },
  ];
}

export type ProviderSearchResult = {
  tracks: FullTrackResult[];
  failures: Array<{ providerId: MusicSourceId; message: string }>;
  /** How many audio candidates were actually probed and how many were dead. */
  checked?: { probed: number; dropped: number };
};

export async function searchFullTrackSources(
  query: string,
  signal?: AbortSignal,
): Promise<ProviderSearchResult> {
  const normalized = query.trim();
  if (normalized.length < 2) return { tracks: [], failures: [] };

  // Fast APIs and user-configured sources are queried first. Internet Archive
  // is a slower, license-filtered fallback and is skipped when an exact track
  // is already available from a primary source.
  const tasks: Array<{
    providerId: MusicSourceId;
    run: () => Promise<FullTrackResult[]>;
  }> = [
    { providerId: "audius", run: () => searchAudius(normalized, signal) },
    { providerId: "openverse", run: () => searchOpenverse(normalized, signal) },
    { providerId: "catalog-site", run: () => searchCcMixter(normalized, signal) },
    { providerId: "custom-url", run: async () => searchDirectAudio(normalized) },
  ];

  if (jamendoClientId) {
    tasks.push({ providerId: "jamendo", run: () => searchJamendo(normalized, signal) });
  }
  tasks.push({ providerId: "youtube", run: () => searchYouTube(normalized, signal) });
  for (const source of openSubsonicSources) {
    if (getOpenSubsonicSecret(source.id)) {
      tasks.push({
        providerId: "opensubsonic",
        run: () => searchOpenSubsonicSource(source, normalized, signal),
      });
    }
  }

  const settled = await Promise.allSettled(tasks.map((task) => task.run()));
  const tracks: FullTrackResult[] = [];
  const failures: ProviderSearchResult["failures"] = [];

  settled.forEach((result, index) => {
    const providerId = tasks[index].providerId;
    if (result.status === "fulfilled") {
      tracks.push(...result.value);
    } else if (!signal?.aborted) {
      failures.push({
        providerId,
        message: result.reason instanceof Error ? result.reason.message : "Не удалось получить результаты",
      });
    }
  });

  if (!signal?.aborted && !findBestTrackMatchForQuery(normalized, tracks)) {
    try {
      tracks.push(...await searchInternetArchive(normalized, signal));
    } catch (error) {
      if (!signal?.aborted) {
        failures.push({
          providerId: "internet-archive",
          message: error instanceof Error ? error.message : "Internet Archive временно недоступен",
        });
      }
    }
  }

  // Probe real audio sources before they reach the UI: a search result the
  // player cannot open is worse than no result at all.
  if (signal?.aborted) return { tracks, failures };
  const probe = await filterPlayableResultsDetailed(tracks);
  return { tracks: probe.tracks, failures, checked: { probed: probe.probed, dropped: probe.dropped } };
}

function fold(value: string): string {
  return value
    .normalize("NFKD")
    .toLocaleLowerCase()
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9а-яё]+/gi, " ")
    .trim()
    .replace(/\s+/g, " ");
}

/**
 * Results that can actually play inside OpenMusic: direct audio files and
 * providers with a working embed. `playbackKind: "site"` means "open the page
 * in a browser", which is not playback and must never be auto-selected.
 */
export function filterAutoPlayableResults(results: FullTrackResult[]): FullTrackResult[] {
  return results.filter((track) => {
    if (track.playbackKind === "site") return false;
    if (track.playbackKind === "youtube") return Boolean(track.youtubeVideoId);
    if (track.playbackKind === "soundcloud") return Boolean(track.sourceUrl);
    return Boolean(track.streamUrl);
  });
}

export function findBestTrackMatchForQuery(
  query: string,
  results: FullTrackResult[],
): FullTrackResult | null {
  const ranked = results
    .map((track) => ({ track, score: scoreTrackMatch(query, track) }))
    .filter((item) => item.score >= 0.84)
    .sort((first, second) =>
      second.score - first.score ||
      Number(second.track.playbackKind === "audio") - Number(first.track.playbackKind === "audio") ||
      Number(second.track.durationMs > 0) - Number(first.track.durationMs > 0),
    );

  return ranked[0]?.track ?? null;
}

export function getEquivalentFullTrackCandidates(
  selected: FullTrackResult,
  results: FullTrackResult[],
): FullTrackResult[] {
  if (selected.playbackKind && selected.playbackKind !== "audio") return [selected];

  const selectedTitle = fold(selected.title);
  const selectedArtist = fold(selected.artist);

  const matches = results.filter((candidate) => {
    if (candidate.providerId === selected.providerId || candidate.id === selected.id) return false;
    if (candidate.playbackKind && candidate.playbackKind !== "audio") return false;

    const titleMatches = fold(candidate.title) === selectedTitle;
    const artist = fold(candidate.artist);
    const artistMatches = artist === selectedArtist ||
      artist.includes(selectedArtist) ||
      selectedArtist.includes(artist);

    if (!titleMatches || !artistMatches) return false;

    if (selected.durationMs > 0 && candidate.durationMs > 0) {
      const difference = Math.abs(selected.durationMs - candidate.durationMs);
      if (difference > Math.max(12000, selected.durationMs * 0.08)) return false;
    }

    return true;
  });

  return [selected, ...matches];
}

export function formatDuration(durationMs: number): string {
  // Never show a placeholder dash: a duration always reads as m:ss and starts
  // at 0:00 until the real length is known.
  if (!Number.isFinite(durationMs) || durationMs <= 0) return "0:00";
  const totalSeconds = Math.floor(durationMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return minutes + ":" + String(seconds).padStart(2, "0");
}
