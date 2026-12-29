import type {
  CatalogPlatform,
  ImportedTrack,
  ImportedTrackSource,
  SourceState,
} from "./types";

export function normalizeText(value: unknown): string {
  return String(value ?? "")
    .normalize("NFKD")
    .toLocaleLowerCase()
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[’']/g, "'")
    .replace(/[^a-z0-9а-яё]+/gi, " ")
    .trim()
    .replace(/\s+/g, " ");
}

export function canonicalTrackKey(artist: string, title: string): string {
  return normalizeText(artist) + "::" + normalizeText(title);
}

export function makeTrackId(platform: CatalogPlatform, artist: string, title: string): string {
  const value = canonicalTrackKey(artist, title) || platform + "::unknown";
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return platform + "-" + (hash >>> 0).toString(36);
}

export function parseIsoDuration(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) {
    return Math.max(0, value) * 1000;
  }
  if (typeof value !== "string") return undefined;

  const match = value.match(/^PT(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?$/i);
  if (!match) {
    const clock = value.match(/^(?:(\d+):)?(\d{1,2}):(\d{2})$/);
    if (!clock) return undefined;
    return ((Number(clock[1] ?? 0) * 3600) + (Number(clock[2]) * 60) + Number(clock[3])) * 1000;
  }

  return (
    Number(match[1] ?? 0) * 3600 +
    Number(match[2] ?? 0) * 60 +
    Number(match[3] ?? 0)
  ) * 1000;
}

export function isPermissiveLicense(value: unknown): boolean {
  if (typeof value !== "string") return false;
  const license = value.toLocaleLowerCase();
  return license.includes("creativecommons.org/licenses/") ||
    license.includes("creativecommons.org/publicdomain/") ||
    license.includes("creativecommons.org/publicdomain/mark/") ||
    license.includes("creativecommons.org/share-your-work/public-domain/");
}

export function safeHttpUrl(value: unknown, base?: string): string | undefined {
  if (typeof value !== "string" || !value.trim()) return undefined;
  try {
    const url = new URL(value.trim(), base);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

export function makeImportedTrack(input: {
  platform: CatalogPlatform;
  title: string;
  artist: string;
  album?: string;
  durationMs?: number;
  artworkUrl?: string;
  source: ImportedTrackSource;
  localPlays?: number;
}): ImportedTrack {
  const title = input.title.trim();
  const artist = input.artist.trim();
  const track: ImportedTrack = {
    id: makeTrackId(input.platform, artist, title),
    title,
    artist,
    album: input.album?.trim() || undefined,
    durationMs: input.durationMs && input.durationMs > 0 ? input.durationMs : undefined,
    artworkUrl: input.artworkUrl,
    sources: [input.source],
    localPlays: Math.max(0, input.localPlays ?? 0),
    externalPopularity: 0,
    totalPopularity: 0,
  };
  return track;
}

export function statusFromHttp(status: number): SourceState {
  if (status >= 200 && status < 400) return "active";
  if (status === 401 || status === 403 || status === 404 || status === 410 || status >= 500) return "inactive";
  return "degraded";
}

export function splitArtistNames(value: unknown): string[] {
  const raw = Array.isArray(value)
    ? value.map((item) => typeof item === "string" ? item : (item as { name?: string })?.name ?? "").join(", ")
    : typeof value === "string"
      ? value
      : (value as { name?: string } | null)?.name ?? "";

  return [...new Set(raw.split(/\s*(?:,|;| feat\.? | ft\.? | x )\s*/i).map((name) => name.trim()).filter(Boolean))];
}
