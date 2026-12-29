import type {
  ImportedTrack,
  IMetadataSource,
  SourceImportContext,
  SourceImportInput,
  SourceImportResult,
} from "../types";
import { makeImportedTrack, safeHttpUrl, splitArtistNames } from "../normalization";

function parseCsvLine(line: string, delimiter: string): string[] {
  const values: string[] = [];
  let current = "";
  let quoted = false;

  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (char === '"') {
      if (quoted && line[index + 1] === '"') {
        current += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (char === delimiter && !quoted) {
      values.push(current.trim());
      current = "";
    } else {
      current += char;
    }
  }
  values.push(current.trim());
  return values;
}

function csvTracks(text: string, platform: "spotify"): ImportedTrack[] {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((line) => line.trim());
  if (lines.length < 2) return [];
  const delimiter = (lines[0].match(/;/g)?.length ?? 0) > (lines[0].match(/,/g)?.length ?? 0) ? ";" : ",";
  const headers = parseCsvLine(lines[0], delimiter).map((header) => header.toLocaleLowerCase().replace(/[^a-z0-9а-яё]/gi, ""));
  const find = (row: string[], aliases: string[]) => {
    const index = headers.findIndex((header) => aliases.includes(header));
    return index >= 0 ? row[index] ?? "" : "";
  };

  return lines.slice(1).flatMap((line) => {
    const row = parseCsvLine(line, delimiter);
    const title = find(row, ["trackname", "track", "title", "name"]);
    const artist = find(row, ["artistname", "artist", "artists", "artistnames"]);
    if (!title || !artist) return [];

    const uri = find(row, ["spotifyuri", "trackuri", "uri"]);
    const url = find(row, ["trackurl", "url", "spotifyurl"]);
    const sourceUrl = safeHttpUrl(url) ?? (uri.startsWith("spotify:track:")
      ? "https://open.spotify.com/track/" + uri.split(":").at(-1)
      : undefined);

    return [makeImportedTrack({
      platform,
      title,
      artist: splitArtistNames(artist).join(", ") || artist,
      album: find(row, ["albumname", "album"]),
      source: {
        id: sourceUrl ?? "spotify-export",
        platform,
        label: "Spotify · экспорт",
        url: sourceUrl ?? "https://open.spotify.com",
        state: "active",
      },
    })];
  });
}

function getValue(object: Record<string, unknown>, keys: string[]): unknown {
  for (const key of keys) {
    if (object[key] !== undefined && object[key] !== null && object[key] !== "") return object[key];
  }
  return undefined;
}

function trackFromObject(value: unknown): ImportedTrack | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const nested = row.track && typeof row.track === "object"
    ? row.track as Record<string, unknown>
    : row;
  const title = String(getValue(nested, ["trackName", "name", "title"]) ?? "").trim();
  const artistValue = getValue(nested, ["artistName", "artist", "artists", "artistNames", "artistnames"]);
  const artists = splitArtistNames(artistValue);
  const artist = artists.join(", ");
  if (!title || !artist) return null;

  const uri = String(getValue(nested, ["trackUri", "uri", "spotifyUri"]) ?? "");
  const url = String(getValue(nested, ["trackUrl", "url", "externalUrl"]) ?? "");
  const sourceUrl = safeHttpUrl(url) ?? (uri.startsWith("spotify:track:")
    ? "https://open.spotify.com/track/" + uri.split(":").at(-1)
    : undefined);

  return makeImportedTrack({
    platform: "spotify",
    title,
    artist,
    album: String(getValue(nested, ["albumName", "album"]) ?? ""),
    source: {
      id: sourceUrl ?? "spotify-export",
      platform: "spotify",
      label: "Spotify · экспорт",
      url: sourceUrl ?? "https://open.spotify.com",
      state: "active",
    },
  });
}

function collectJsonTracks(value: unknown, output: ImportedTrack[], seen: Set<string>): void {
  if (Array.isArray(value)) {
    value.forEach((item) => collectJsonTracks(item, output, seen));
    return;
  }
  if (!value || typeof value !== "object") return;
  const object = value as Record<string, unknown>;
  const track = trackFromObject(object);
  if (track) {
    const key = track.artist.toLocaleLowerCase() + "::" + track.title.toLocaleLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      output.push(track);
    }
  }
  Object.values(object).forEach((child) => {
    if (child && typeof child === "object") collectJsonTracks(child, output, seen);
  });
}

export class SpotifyExportSource implements IMetadataSource {
  readonly id = "spotify-export";
  readonly label = "Spotify data export";

  canHandle(input: SourceImportInput): boolean {
    if (input.kind === "file" && /\.(json|csv|txt)$/i.test(input.fileName ?? "")) return true;
    if (input.kind === "text" && (/^\s*[\[{]/.test(input.value) || /track\s*(?:name|uri)|artist\s*(?:name|names)|spotify:track/i.test(input.value))) return true;
    return false;
  }

  async import(input: SourceImportInput, _context: SourceImportContext): Promise<SourceImportResult> {
    const trimmed = input.value.trim();
    let tracks: ImportedTrack[] = [];
    if (/\.csv$/i.test(input.fileName ?? "") || (!/^\s*[\[{]/.test(trimmed) && /,|;/.test(trimmed))) {
      tracks = csvTracks(trimmed, "spotify");
    } else {
      let parsed: unknown;
      try {
        parsed = JSON.parse(trimmed);
      } catch {
        tracks = csvTracks(trimmed, "spotify");
      }
      if (parsed !== undefined) collectJsonTracks(parsed, tracks, new Set());
    }

    if (!tracks.length) {
      throw new Error("В файле не нашёл треки. Нужен JSON/CSV экспорт Spotify с названием и артистом.");
    }

    return {
      name: input.fileName?.replace(/\.(json|csv|txt)$/i, "") || "Spotify import",
      platform: "spotify",
      tracks,
      notes: [
        "Импортированы только названия, артисты и ссылки из твоего экспорта. Аудио из Spotify не копируется.",
        "Чтобы скачать официальный экспорт, открой spotify.com/account/privacy и запроси данные аккаунта.",
      ],
    };
  }
}
