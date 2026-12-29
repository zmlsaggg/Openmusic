export type MusicSourceId = "audius" | "jamendo";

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
  audiodownload?: string;
  audiodownload_allowed?: boolean;
  license_ccurl?: string;
  musicinfo?: { tags?: { genres?: string[]; vartags?: string[] } };
};

const AUDIUS_API = "https://api.audius.co/v1";
const JAMENDO_API = "https://api.jamendo.com/v3.0";
const JAMENDO_CLIENT_ID = import.meta.env.VITE_JAMENDO_CLIENT_ID?.trim() ?? "";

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

  const permalink = safeHttpUrl(track.permalink) ?? "https://audius.co";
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
    sourceUrl: permalink,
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

  if (!id || !title || !artist || !streamUrl || !safeHttpUrl(sourceUrl)) return null;

  const licenseUrl = safeHttpUrl(track.license_ccurl);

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
    licenseName: licenseUrl ? licenseUrl.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "") : undefined,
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
  if (!JAMENDO_CLIENT_ID) return [];

  const url = new URL(JAMENDO_API + "/tracks/");
  url.searchParams.set("client_id", JAMENDO_CLIENT_ID);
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

export const musicProviders: ProviderHealth[] = [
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
    configured: Boolean(JAMENDO_CLIENT_ID),
    state: JAMENDO_CLIENT_ID ? "ready" : "needs_setup",
    detail: JAMENDO_CLIENT_ID ? "Creative Commons · полнотрековый стрим" : "Нужен API Client ID",
  },
];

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
  ];

  if (JAMENDO_CLIENT_ID) {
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
