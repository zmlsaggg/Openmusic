import type {
  ImportedTrack,
  IMetadataSource,
  SourceImportContext,
  SourceImportInput,
  SourceImportResult,
} from "../types";
import { makeImportedTrack, safeHttpUrl } from "../normalization";

type YouTubePlaylistItem = {
  snippet?: {
    title?: string;
    channelTitle?: string;
    videoOwnerChannelTitle?: string;
    description?: string;
    resourceId?: { videoId?: string };
    thumbnails?: { high?: { url?: string }; medium?: { url?: string }; default?: { url?: string } };
  };
};

type YouTubeOEmbed = {
  title?: string;
  author_name?: string;
  thumbnail_url?: string;
};

function getYouTubeIds(value: string): { videoId?: string; playlistId?: string } | null {
  const url = safeHttpUrl(value);
  if (!url) return null;
  const parsed = new URL(url);
  const host = parsed.hostname.toLocaleLowerCase();
  if (!["youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be", "music.youtube.com"].includes(host)) return null;
  const videoId = host === "youtu.be"
    ? parsed.pathname.split("/").filter(Boolean)[0]
    : parsed.searchParams.get("v") ?? undefined;
  const playlistId = parsed.searchParams.get("list") ?? undefined;
  return videoId || playlistId ? { videoId, playlistId } : null;
}

async function importVideo(videoId: string, context: SourceImportContext): Promise<ImportedTrack> {
  const sourceUrl = "https://www.youtube.com/watch?v=" + encodeURIComponent(videoId);
  const endpoint = new URL("https://www.youtube.com/oembed");
  endpoint.searchParams.set("url", sourceUrl);
  endpoint.searchParams.set("format", "json");
  const response = await fetch(endpoint, { signal: context.signal, cache: "no-store" });
  if (!response.ok) throw new Error("YouTube oEmbed вернул HTTP " + response.status);
  const data = await response.json() as YouTubeOEmbed;
  return makeImportedTrack({
    platform: "youtube",
    title: data.title ?? videoId,
    artist: data.author_name ?? "YouTube",
    artworkUrl: safeHttpUrl(data.thumbnail_url),
    source: {
      id: videoId,
      platform: "youtube",
      label: "YouTube · официальный embed",
      url: sourceUrl,
      embedUrl: "https://www.youtube-nocookie.com/embed/" + encodeURIComponent(videoId),
      state: "active",
    },
  });
}

export class YouTubePlaylistSource implements IMetadataSource {
  readonly id = "youtube-playlist";
  readonly label = "YouTube / YouTube Music";

  canHandle(input: SourceImportInput): boolean {
    return input.kind === "url" && Boolean(getYouTubeIds(input.value));
  }

  async import(input: SourceImportInput, context: SourceImportContext): Promise<SourceImportResult> {
    const ids = getYouTubeIds(input.value);
    if (!ids) throw new Error("Нужна ссылка на видео или публичный плейлист YouTube.");
    if (!ids.playlistId && ids.videoId) {
      const track = await importVideo(ids.videoId, context);
      return { name: track.title, platform: "youtube", sourceUrl: input.value, tracks: [track], notes: [] };
    }
    if (!context.youtubeApiKey) {
      throw new Error("Для переноса списка YouTube нужен бесплатный YouTube Data API key. Отдельная оплата не требуется в пределах стандартной квоты.");
    }

    const tracks: ImportedTrack[] = [];
    let pageToken = "";
    let pageCount = 0;

    do {
      const endpoint = new URL("https://www.googleapis.com/youtube/v3/playlistItems");
      endpoint.searchParams.set("part", "snippet,contentDetails");
      endpoint.searchParams.set("playlistId", ids.playlistId!);
      endpoint.searchParams.set("maxResults", "50");
      endpoint.searchParams.set("key", context.youtubeApiKey);
      if (pageToken) endpoint.searchParams.set("pageToken", pageToken);

      const response = await fetch(endpoint, { signal: context.signal, cache: "no-store" });
      if (!response.ok) throw new Error("YouTube Data API вернул HTTP " + response.status);
      const data = await response.json() as { items?: YouTubePlaylistItem[]; nextPageToken?: string };

      for (const item of data.items ?? []) {
        const snippet = item.snippet;
        const videoId = snippet?.resourceId?.videoId;
        const title = snippet?.title?.trim();
        if (!videoId || !title || title === "Deleted video" || title === "Private video") continue;
        const url = "https://www.youtube.com/watch?v=" + encodeURIComponent(videoId);
        tracks.push(makeImportedTrack({
          platform: "youtube",
          title,
          artist: snippet?.videoOwnerChannelTitle ?? snippet?.channelTitle ?? "YouTube",
          artworkUrl: safeHttpUrl(snippet?.thumbnails?.high?.url ?? snippet?.thumbnails?.medium?.url ?? snippet?.thumbnails?.default?.url),
          source: {
            id: videoId,
            platform: "youtube",
            label: "YouTube · официальный embed",
            url,
            embedUrl: "https://www.youtube-nocookie.com/embed/" + encodeURIComponent(videoId),
            state: "active",
          },
        }));
      }

      pageToken = data.nextPageToken ?? "";
      pageCount += 1;
    } while (pageToken && pageCount < 10);

    if (!tracks.length) throw new Error("В плейлисте YouTube не найдено доступных видео.");
    return {
      name: "YouTube playlist",
      platform: "youtube",
      sourceUrl: input.value,
      tracks,
      notes: ["Публичные и unlisted плейлисты доступны без входа в YouTube; для API нужен только бесплатный ключ проекта."],
    };
  }
}
