export type MusicSourceId = "audius" | "jamendo" | "internet-archive";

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

const AUDIUS_API = "https://api.audius.co/v1";
const JAMENDO_API = "https://api.jamendo.com/v3.0";
const ARCHIVE_API = "https://archive.org";
const JAMENDO_STORAGE_KEY = "openmusic:jamendo-client-id";
let jamendoClientId = readJamendoClientId();

function readJamendoClientId(): string {
  const environmentId = import.meta.env.VITE_JAMENDO_CLIENT_ID?.trim() ?? "";
  if (environmentId) return environmentId;

  try {
    return window.localStorage.getItem(JAMENDO_STORAGE_KEY)?.trim() ?? "";
  } catch {
    return "";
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

function asString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function safeHttpUrl(value: unknown): string | undefined {
  const candidate = asString(value);
  if (!candidate) return undefined;

  try {
    const parsed = new URL(candidate);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.toString() : undefined;
  } catch {
    return undefined;
  }
}

function uniqueStrings(values: unknown[]): string[] {
  return [...new Set(values.map(asString).filter(Boolean))];
}

async function readJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, {
    method: "GET",
    signal,
    headers: { Accept: "application/json" },
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error("Source returned HTTP " + response.status);
  }

  return (await response.json()) as T;
}

function normalizeAudiusTrack(track: AudiusTrack): FullTrackResult | null {
  const id = asString(track.id);
  const title = asString(track.title);
  const artist = asString(track.user?.name) || asString(track.user?.handle) || "Audius artist";

  if (!id || !title || track.is_streamable !== true) return null;

  const sourceUrl = safeHttpUrl(track.permalink) ?? "https://audius.co";
  const artwork = track.artwork;
  const artworkUrl = safeHttpUrl(
    artwork?.["480x480"] ?? artwork?.["1000x1000"] ?? artwork?.["150x150"],
  );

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
    tags: uniqueStrings([
      ...(asString(track.genre).split(/[;,]/)),
      ...(asString(track.mood).split(/[;,]/)),
      ...(asString(track.tags).split(/[;,]/)),
    ]),
    fullTrack: true,
  };
}

function normalizeJamendoTrack(track: JamendoTrack): FullTrackResult | null {
  const id = asString(track.id);
  const title = asString(track.name);
  const artist = asString(track.artist_name);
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
    album: asString(track.album_name) || undefined,
    durationMs: Math.max(0, Number(track.duration ?? 0)) * 1000,
    artworkUrl: safeHttpUrl(track.image),
    sourceUrl,
    streamUrl,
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
  const identifier = asString(item.identifier);
  const title = asString(item.title);
  const licenseUrl = safeHttpUrl(item.licenseurl);

  if (!identifier || !title || !licenseUrl || !isAllowedArchiveLicense(licenseUrl)) return null;

  const metadata = await readJson<{
    files?: ArchiveFile[];
    metadata?: { album?: string; year?: string; creator?: string | string[]; subject?: string | string[] };
  }>(ARCHIVE_API + "/metadata/" + encodeURIComponent(identifier), signal);

  const candidates = (metadata.files ?? [])
    .filter((file) => {
      const format = asString(file.format).toLowerCase();
      const name = asString(file.name).toLowerCase();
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
  const artist = asString(artistValue) || creators.map(asString).find(Boolean) || "Internet Archive";

  const subject = metadata.metadata?.subject;
  const subjects = Array.isArray(subject) ? subject : [subject];
  const duration = Number(file.length ?? 0);

  return {
    id: identifier,
    providerId: "internet-archive",
    providerName: "Internet Archive",
    title,
    artist,
    album: asString(metadata.metadata?.album) || undefined,
    durationMs: Number.isFinite(duration) ? Math.max(0, duration) * 1000 : 0,
    artworkUrl: ARCHIVE_API + "/services/img/" + encodeURIComponent(identifier),
    sourceUrl: ARCHIVE_API + "/details/" + encodeURIComponent(identifier),
    streamUrl: archiveFileUrl(identifier, file.name),
    licenseUrl,
    licenseName: licenseUrl.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, ""),
    tags: uniqueStrings(subjects.flatMap((value) => asString(value).split(/[;,]/))),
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
  const settled = await Promise.allSettled(items.slice(0, 8).map((item) => readArchiveTrack(item, signal)));

  return settled
    .filter((result): result is PromiseFulfilledResult<FullTrackResult | null> => result.status === "fulfilled")
    .map((result) => result.value)
    .filter((track): track is FullTrackResult => Boolean(track));
}

export function getMusicProviders(): ProviderHealth[] {
  return [
    {
      id: "audius",
      name: "Audius",
      configured: true,
      state: "ready",
      detail: "Официальный API · полнотрековый стрим",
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
  ];
}

export type ProviderSearchResult = {
  tracks: FullTrackResult[];
  failures: Array<{ providerId: MusicSourceId; message: string }>;
};

export async function searchFullTrackSources(
  query: string,
  signal?: AbortSignal,
): Promise<ProviderSearchResult> {
  const normalized = query.trim();
  if (normalized.length < 2) return { tracks: [], failures: [] };

  const tasks: Array<{
    providerId: MusicSourceId;
    run: () => Promise<FullTrackResult[]>;
  }> = [
    { providerId: "audius", run: () => searchAudius(normalized, signal) },
    { providerId: "internet-archive", run: () => searchInternetArchive(normalized, signal) },
  ];

  if (jamendoClientId) {
    tasks.push({ providerId: "jamendo", run: () => searchJamendo(normalized, signal) });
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

  return { tracks, failures };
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

export function getEquivalentFullTrackCandidates(
  selected: FullTrackResult,
  results: FullTrackResult[],
): FullTrackResult[] {
  const selectedTitle = fold(selected.title);
  const selectedArtist = fold(selected.artist);

  const matches = results.filter((candidate) => {
    if (candidate.providerId === selected.providerId || candidate.id === selected.id) return false;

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
  if (!Number.isFinite(durationMs) || durationMs <= 0) return "--:--";
  const totalSeconds = Math.floor(durationMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return minutes + ":" + String(seconds).padStart(2, "0");
}
