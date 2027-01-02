/**
 * Headless playback for the sources that only ship an embed.
 *
 * YouTube and SoundCloud hand out a player, not an MP3. Instead of pinning a
 * second player onto the screen, the official player runs inside this bridge:
 * the iframe lives off-screen, and play / pause / seek / volume / position all
 * come from the one dock at the bottom of the app, exactly like a plain audio
 * file. The embed is still the official player from the official host, only its
 * chrome is ours.
 */

export type EmbedTick = {
  time: number;
  duration: number;
  playing: boolean;
};

export type EmbedHandlers = {
  onTick: (tick: EmbedTick) => void;
  onEnded: () => void;
  onError: (message: string) => void;
};

type YtPlayer = {
  loadVideoById: (options: { videoId: string; startSeconds?: number }) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  setVolume: (volume: number) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
  stopVideo?: () => void;
  destroy: () => void;
};

type YtNamespace = {
  Player: new (element: HTMLElement, options: Record<string, unknown>) => YtPlayer;
  PlayerState: { ENDED: number; PLAYING: number; PAUSED: number; BUFFERING: number };
};

type ScWidget = {
  play: () => void;
  pause: () => void;
  seekTo: (milliseconds: number) => void;
  setVolume: (volume: number) => void;
  getDuration: (callback: (duration: number) => void) => void;
  getPosition: (callback: (position: number) => void) => void;
  bind: (event: string, callback: () => void) => void;
  load: (url: string, options?: Record<string, unknown>) => void;
};

type ScNamespace = {
  Widget: ((element: HTMLIFrameElement) => ScWidget) & { Events: Record<string, string> };
};

const YT_API = "https://www.youtube.com/iframe_api";
const SC_API = "https://w.soundcloud.com/player/api.js";
const TICK_MS = 400;

let youtubeApi: Promise<YtNamespace> | null = null;
let soundcloudApi: Promise<ScNamespace> | null = null;

function loadScript(source: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${source}"]`);
    if (existing) {
      if (existing.dataset.loaded === "1") resolve();
      else existing.addEventListener("load", () => resolve(), { once: true });
      return;
    }
    const script = document.createElement("script");
    script.src = source;
    script.async = true;
    script.dataset.loaded = "0";
    script.addEventListener("load", () => {
      script.dataset.loaded = "1";
      resolve();
    }, { once: true });
    script.addEventListener("error", () => reject(new Error("Не удалось загрузить плеер источника")), { once: true });
    document.head.appendChild(script);
  });
}

function whenYouTubeApi(): Promise<YtNamespace> {
  if (youtubeApi) return youtubeApi;
  youtubeApi = new Promise<YtNamespace>((resolve, reject) => {
    const scope = window as unknown as { YT?: YtNamespace; onYouTubeIframeAPIReady?: () => void };
    if (scope.YT?.Player) {
      resolve(scope.YT);
      return;
    }
    const previous = scope.onYouTubeIframeAPIReady;
    scope.onYouTubeIframeAPIReady = () => {
      previous?.();
      if (scope.YT?.Player) resolve(scope.YT);
      else reject(new Error("YouTube API не инициализировался"));
    };
    void loadScript(YT_API).catch(reject);
  });
  return youtubeApi;
}

function whenSoundCloudApi(): Promise<ScNamespace> {
  if (soundcloudApi) return soundcloudApi;
  soundcloudApi = (async () => {
    await loadScript(SC_API);
    const scope = window as unknown as { SC?: ScNamespace };
    if (!scope.SC?.Widget) throw new Error("SoundCloud player API недоступен");
    return scope.SC;
  })();
  return soundcloudApi;
}

export type EmbedKind = "youtube" | "soundcloud" | "none";

/**
 * One bridge instance drives whichever embed is current. The host element is
 * parked off-screen by CSS (`.embed-sink`), so nothing here is visible.
 */
export class EmbedBridge {
  private host: HTMLElement | null = null;
  private yt: YtPlayer | null = null;
  private ytMount: HTMLDivElement | null = null;
  private sc: ScWidget | null = null;
  private scFrame: HTMLIFrameElement | null = null;
  private timer = 0;
  private volume = 80;
  private kind: EmbedKind = "none";
  private ended = false;
  private lastReportedSecond = -1;

  constructor(private handlers: EmbedHandlers) {}

  attach(host: HTMLElement): void {
    this.host = host;
    host.innerHTML = "";
    this.ytMount = document.createElement("div");
    this.ytMount.className = "embed-sink-frame";
    host.appendChild(this.ytMount);
    if (this.timer) window.clearInterval(this.timer);
    this.timer = window.setInterval(() => this.tick(), TICK_MS);
  }

  detach(): void {
    if (this.timer) window.clearInterval(this.timer);
    this.timer = 0;
    this.stop();
    this.host = null;
    this.ytMount = null;
  }

  get currentKind(): EmbedKind {
    return this.kind;
  }

  private reset(): void {
    this.ended = false;
    this.lastReportedSecond = -1;
  }

  private stop(): void {
    try {
      this.sc?.pause();
    } catch {
      /* widget may already be gone */
    }
    if (this.scFrame) {
      this.scFrame.remove();
      this.scFrame = null;
      this.sc = null;
    }
    try {
      this.yt?.stopVideo?.();
    } catch {
      /* player may already be gone */
    }
    this.yt?.destroy();
    this.yt = null;
    this.kind = "none";
  }

  async loadYouTube(videoId: string): Promise<void> {
    const api = await whenYouTubeApi();

    if (this.kind === "youtube" && this.yt) {
      // Reuse the running player: faster and it keeps the autoplay permission
      // the first gesture already granted.
      this.reset();
      this.yt.loadVideoById({ videoId });
      this.yt.setVolume(this.volume);
      this.yt.playVideo();
      return;
    }

    this.stop();
    this.reset();
    this.kind = "youtube";

    const mount = this.ytMount;
    if (!mount) throw new Error("Плеер не смонтирован");
    mount.innerHTML = "";
    const target = document.createElement("div");
    mount.appendChild(target);

    await new Promise<void>((resolve) => {
      const player = new api.Player(target, {
        videoId,
        width: "100%",
        height: "100%",
        playerVars: {
          autoplay: 1,
          controls: 0,
          disablekb: 1,
          modestbranding: 1,
          playsinline: 1,
          rel: 0,
          iv_load_policy: 3,
        },
        events: {
          onReady: () => {
            this.yt = player;
            player.setVolume(this.volume);
            player.playVideo();
            resolve();
          },
          onStateChange: (event: { data: number }) => {
            if (event.data === api.PlayerState.ENDED) this.finish();
            if (event.data === api.PlayerState.PLAYING) this.ended = false;
          },
          onError: () => this.handlers.onError("YouTube не отдал этот ролик — пробуем другой источник"),
        },
      });
      this.yt = player;
      window.setTimeout(() => resolve(), 6000);
    });
  }

  async loadSoundCloud(url: string): Promise<void> {
    const api = await whenSoundCloudApi();
    this.stop();
    this.reset();
    this.kind = "soundcloud";

    const frame = document.createElement("iframe");
    frame.src = "https://w.soundcloud.com/player/?url=" + encodeURIComponent(url) +
      "&auto_play=true&hide_related=true&show_comments=false&show_user=false&show_reposts=false&visual=false";
    frame.allow = "autoplay";
    frame.title = "SoundCloud";
    frame.setAttribute("scrolling", "no");
    this.host?.appendChild(frame);
    this.scFrame = frame;

    const widget = api.Widget(frame);
    this.sc = widget;
    widget.bind("ready", () => {
      widget.setVolume(this.volume);
      widget.play();
    });
    widget.bind("finish", () => this.finish());
  }

  play(): void {
    this.ended = false;
    if (this.kind === "youtube") this.yt?.playVideo();
    else this.sc?.play();
  }

  pause(): void {
    if (this.kind === "youtube") this.yt?.pauseVideo();
    else this.sc?.pause();
  }

  seek(seconds: number): void {
    const target = Math.max(0, seconds);
    if (this.kind === "youtube") this.yt?.seekTo(target, true);
    else this.sc?.seekTo(Math.round(target * 1000));
  }

  setVolume(percent: number): void {
    this.volume = Math.min(100, Math.max(0, percent));
    this.yt?.setVolume(this.volume);
    this.sc?.setVolume(this.volume);
  }

  private finish(): void {
    if (this.ended) return;
    this.ended = true;
    this.handlers.onEnded();
  }

  private tick(): void {
    if (this.kind === "none") return;

    if (this.kind === "youtube") {
      const player = this.yt;
      if (!player) return;
      const state = player.getPlayerState();
      const time = player.getCurrentTime?.() ?? 0;
      const duration = player.getDuration?.() ?? 0;
      if (duration > 0 && Math.abs(time - this.lastReportedSecond) >= 0.4) {
        this.lastReportedSecond = time;
        this.handlers.onTick({
          time,
          duration,
          playing: state === 1 || state === 3,
        });
      }
      return;
    }

    const widget = this.sc;
    if (!widget) return;
    widget.getPosition((position) => {
      widget.getDuration((duration) => {
        if (!duration) return;
        const time = position / 1000;
        if (Math.abs(time - this.lastReportedSecond) < 0.4) return;
        this.lastReportedSecond = time;
        this.handlers.onTick({ time, duration: duration / 1000, playing: time < duration / 1000 - 0.5 });
      });
    });
  }
}
