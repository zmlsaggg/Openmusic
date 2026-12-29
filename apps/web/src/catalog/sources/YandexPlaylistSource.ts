import type {
  ImportedTrack,
  IMetadataSource,
  SourceImportContext,
  SourceImportInput,
  SourceImportResult,
} from "../types";
import { makeImportedTrack, safeHttpUrl, splitArtistNames } from "../normalization";

type YandexTrack = {
  id?: number | string;
  title?: string;
  durationMs?: number;
  artists?: Array<{ name?: string }>;
  albums?: Array<{ title?: string; coverUri?: string }>;
  coverUri?: string;
};

type YandexResponse = {
  result?: {
    title?: string;
    playlist?: { title?: string };
    tracks?: YandexTrack[];
    owner?: { name?: string };
  };
};

function parseYandexPlaylistUrl(value: string): { endpoint: string; sourceUrl: string } | null {
  const url = safeHttpUrl(value);
  if (!url) return null;
  const parsed = new URL(url);
  if (!/(^|\.)music\.yandex\.(ru|com|by|kz|uz|ua)$/i.test(parsed.hostname)) return null;

  const userPlaylist = parsed.pathname.match(/\/users\/([^/]+)\/playlists\/(\d+)/i);
  if (userPlaylist) {
    return {
      endpoint: "https://api.music.yandex.net/playlist/" +
        encodeURIComponent(userPlaylist[1]) + "/" + userPlaylist[2],
      sourceUrl: parsed.toString(),
    };
  }

  const uuidPlaylist = parsed.pathname.match(/\/playlists\/([a-z0-9.-]+)/i);
  if (uuidPlaylist) {
    return {
      endpoint: "https://api.music.yandex.net/playlist/" + encodeURIComponent(uuidPlaylist[1]),
      sourceUrl: parsed.toString(),
    };
  }

  return null;
}

function coverUrl(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const path = value.replace("%%", "400x400");
  return safeHttpUrl(path.startsWith("http") ? path : "https://" + path);
}

export class YandexPlaylistSource implements IMetadataSource {
  readonly id = "yandex-public-playlist";
  readonly label = "Яндекс Музыка";

  canHandle(input: SourceImportInput): boolean {
    return input.kind === "url" && Boolean(parseYandexPlaylistUrl(input.value));
  }

  async import(input: SourceImportInput, context: SourceImportContext): Promise<SourceImportResult> {
    const parsed = parseYandexPlaylistUrl(input.value);
    if (!parsed) throw new Error("Нужна ссылка на публичный плейлист Яндекс Музыки.");

    const headers: HeadersInit = { Accept: "application/json" };
    if (context.yandexToken) headers.Authorization = "OAuth " + context.yandexToken;

    const response = await fetch(parsed.endpoint, {
      headers,
      signal: context.signal,
      cache: "no-store",
    });
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) {
        throw new Error("Яндекс не открыл этот плейлист без авторизации. Для публичного плейлиста проверь ссылку; приватный можно открыть личным токеном.");
      }
      throw new Error("Яндекс Музыка вернула HTTP " + response.status + ".");
    }

    const data = await response.json() as YandexResponse;
    const result = data.result;
    const tracks = (result?.tracks ?? []).flatMap((track) => {
      const title = track.title?.trim();
      const artists = splitArtistNames(track.artists);
      const artist = artists.join(", ");
      const id = track.id;
      if (!title || !artist || id === undefined || id === null) return [];

      const album = track.albums?.[0];
      const sourceUrl = "https://music.yandex.ru/track/" + encodeURIComponent(String(id));
      return [makeImportedTrack({
        platform: "yandex",
        title,
        artist,
        album: album?.title,
        durationMs: track.durationMs,
        artworkUrl: coverUrl(album?.coverUri ?? track.coverUri),
        source: {
          id: String(id),
          platform: "yandex",
          label: "Яндекс Музыка",
          url: sourceUrl,
          state: "active",
        },
      })];
    });

    if (!tracks.length) {
      throw new Error("В ответе Яндекс Музыки нет доступных треков. Проверь, что плейлист публичный.");
    }

    return {
      name: result?.title ?? result?.playlist?.title ?? "Яндекс Музыка",
      platform: "yandex",
      sourceUrl: parsed.sourceUrl,
      tracks,
      notes: ["Импортированы метаданные публичного плейлиста. Само аудио остаётся на стороне Яндекс Музыки."],
    };
  }
}
