import type {
  ImportedTrack,
  IMetadataSource,
  SourceImportContext,
  SourceImportInput,
  SourceImportResult,
} from "../types";
import { makeImportedTrack, safeHttpUrl } from "../normalization";

type SoundCloudOEmbed = {
  title?: string;
  html?: string;
  provider_name?: string;
};

type SoundCloudSound = {
  id?: number;
  title?: string;
  duration?: number;
  artwork_url?: string;
  permalink_url?: string;
  user?: { username?: string; permalink_url?: string };
  playback_count?: number;
};

type WidgetApi = {
  bind: (eventName: string, listener: () => void) => void;
  getSounds: (callback: (sounds: SoundCloudSound[]) => void) => void;
};

type SoundCloudWindow = Window & {
  SC?: {
    Widget: {
      (iframe: HTMLIFrameElement): WidgetApi;
      Events: { READY: string };
    };
  };
};

let widgetApiPromise: Promise<void> | null = null;

function loadWidgetApi(): Promise<void> {
  const windowWithApi = window as SoundCloudWindow;
  if (windowWithApi.SC?.Widget) return Promise.resolve();
  if (widgetApiPromise) return widgetApiPromise;

  widgetApiPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-openmusic-soundcloud-widget="true"]');
    const script = existing ?? document.createElement("script");
    const timeout = window.setTimeout(() => reject(new Error("SoundCloud Widget API долго не отвечает.")), 12000);

    const onLoad = () => {
      window.clearTimeout(timeout);
      if ((window as SoundCloudWindow).SC?.Widget) resolve();
      else reject(new Error("SoundCloud Widget API не загрузился."));
    };
    const onError = () => {
      window.clearTimeout(timeout);
      reject(new Error("Не удалось загрузить SoundCloud Widget API."));
    };

    if (!existing) {
      script.src = "https://w.soundcloud.com/player/api.js";
      script.async = true;
      script.dataset.openmusicSoundcloudWidget = "true";
      document.head.appendChild(script);
    }
    script.addEventListener("load", onLoad, { once: true });
    script.addEventListener("error", onError, { once: true });
  }).catch((error: unknown) => {
    widgetApiPromise = null;
    throw error;
  });

  return widgetApiPromise;
}

async function getSoundsFromWidget(embedHtml: string, signal?: AbortSignal): Promise<SoundCloudSound[]> {
  const src = embedHtml.match(/src=["']([^"']+)["']/i)?.[1];
  const embedUrl = safeHttpUrl(src);
  if (!embedUrl) return [];

  await loadWidgetApi();
  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");

  const iframe = document.createElement("iframe");
  iframe.title = "SoundCloud playlist metadata";
  iframe.src = embedUrl.replace(/([?&])auto_play=1(&|$)/, "$1auto_play=false$2");
  iframe.width = "1";
  iframe.height = "1";
  iframe.style.position = "fixed";
  iframe.style.left = "-10000px";
  iframe.style.top = "0";
  iframe.style.opacity = "0";
  iframe.setAttribute("aria-hidden", "true");
  document.body.appendChild(iframe);

  try {
    const windowWithApi = window as SoundCloudWindow;
    const widget = windowWithApi.SC!.Widget(iframe);
    return await new Promise<SoundCloudSound[]>((resolve, reject) => {
      let settled = false;
      const timeout = window.setTimeout(() => finish(new Error("SoundCloud не отдал список треков.")), 15000);
      const abort = () => finish(new DOMException("Aborted", "AbortError"));
      const finish = (error?: Error) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timeout);
        signal?.removeEventListener("abort", abort);
        if (error) reject(error);
      };
      signal?.addEventListener("abort", abort, { once: true });
      widget.bind(windowWithApi.SC!.Widget.Events.READY, () => {
        widget.getSounds((sounds) => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timeout);
          signal?.removeEventListener("abort", abort);
          resolve(Array.isArray(sounds) ? sounds : []);
        });
      });
    });
  } finally {
    iframe.remove();
  }
}

export class SoundCloudEmbedSource implements IMetadataSource {
  readonly id = "soundcloud-embed";
  readonly label = "SoundCloud · публичный embed";

  canHandle(input: SourceImportInput): boolean {
    if (input.kind !== "url") return false;
    const url = safeHttpUrl(input.value);
    return Boolean(url && /(^|\.)soundcloud\.com$/i.test(new URL(url).hostname));
  }

  async import(input: SourceImportInput, context: SourceImportContext): Promise<SourceImportResult> {
    const sourceUrl = safeHttpUrl(input.value);
    if (!sourceUrl || !/(^|\.)soundcloud\.com$/i.test(new URL(sourceUrl).hostname)) {
      throw new Error("Нужна публичная ссылка SoundCloud на трек или плейлист.");
    }

    const endpoint = new URL("https://soundcloud.com/oembed");
    endpoint.searchParams.set("format", "json");
    endpoint.searchParams.set("url", sourceUrl);
    endpoint.searchParams.set("maxheight", "450");
    const oembedResponse = await fetch(endpoint, { signal: context.signal, cache: "no-store" });
    if (!oembedResponse.ok) throw new Error("SoundCloud oEmbed вернул HTTP " + oembedResponse.status);
    const oembed = await oembedResponse.json() as SoundCloudOEmbed;
    if (!oembed.html) throw new Error("SoundCloud не разрешает встраивание этой страницы.");

    const sounds = await getSoundsFromWidget(oembed.html, context.signal);
    const tracks = sounds.flatMap((sound) => {
      const title = sound.title?.trim();
      const artist = sound.user?.username?.trim();
      const permalink = safeHttpUrl(sound.permalink_url) ?? sourceUrl;
      if (!title || !artist) return [];
      return [makeImportedTrack({
        platform: "soundcloud",
        title,
        artist,
        durationMs: sound.duration,
        artworkUrl: safeHttpUrl(sound.artwork_url),
        source: {
          id: String(sound.id ?? permalink),
          platform: "soundcloud",
          label: "SoundCloud Widget",
          url: permalink,
          embedUrl: "https://w.soundcloud.com/player/?url=" + encodeURIComponent(permalink) + "&auto_play=false&hide_related=true&show_user=true&visual=false",
          state: "active",
          metrics: { playCount: sound.playback_count },
        },
      })];
    });

    if (!tracks.length) {
      const title = oembed.title?.trim() || sourceUrl;
      return {
        name: title,
        platform: "soundcloud",
        sourceUrl,
        tracks: [makeImportedTrack({
          platform: "soundcloud",
          title,
          artist: "SoundCloud",
          source: {
            id: sourceUrl,
            platform: "soundcloud",
            label: "SoundCloud Widget",
            url: sourceUrl,
            embedUrl: "https://w.soundcloud.com/player/?url=" + encodeURIComponent(sourceUrl) + "&auto_play=false&hide_related=true&show_user=true&visual=false",
            state: "degraded",
            stateMessage: "Ссылку можно открыть встроенным плеером, но список треков получить не удалось.",
          },
        })],
        notes: ["SoundCloud не отдал список треков виджету; сохранил исходную ссылку и embed."],
      };
    }

    return {
      name: oembed.title ?? "SoundCloud",
      platform: "soundcloud",
      sourceUrl,
      tracks,
      notes: ["Использован официальный публичный SoundCloud Widget API без платного Developer API key."],
    };
  }
}
