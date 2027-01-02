/**
 * Headless playback for the sources that only ship an embed.
 *
 * YouTube and SoundCloud hand out a player, not an MP3. Instead of pinning a
 * second player onto the screen, the official embed is mounted *in the page* but
 * fully transparent (`.embed-sink`), and every control comes from the app's own
 * dock: play, pause, seek, volume and the end-of-track hand-off.
 *
 * Two details keep this close to what already worked:
 *
 *  - the iframe URL is the same `youtube-nocookie.com/embed/…` markup the app
 *    used before, only with `controls=0&enablejsapi=1` added — no `www.youtube`
 *    host, no external `iframe_api` script that a WebView can refuse to load;
 *  - commands and position updates travel over `postMessage`. When the embed
 *    answers with `infoDelivery` we use its real clock; if it stays silent (some
 *    WebViews strip the handshake) a local wall-clock estimate keeps the
 *    progress bar and the skip button honest instead of freezing.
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

type EmbedKind = "none" | "youtube" | "soundcloud";

const TICK_MS = 400;
const YT_ORIGINS = ["https://www.youtube-nocookie.com", "https://www.youtube.com"];
const SC_ORIGIN = "https://w.soundcloud.com";

function originOf(): string {
  if (typeof window === "undefined") return "";
  return window.location.origin === "null" ? "" : window.location.origin;
}

export class EmbedBridge {
  private host: HTMLElement | null = null;
  private frame: HTMLIFrameElement | null = null;
  private kind: EmbedKind = "none";
  private volume = 80;

  /** Position reported by the embed, or estimated locally. */
  private position = 0;
  private duration = 0;
  private playing = false;
  /** Wall-clock bookkeeping for the estimate when the embed says nothing. */
  private baseTime = 0;
  private startedAt = 0;
  /** True once the embed has sent at least one `infoDelivery`/progress event. */
  private talksBack = false;
  private ended = false;
  private timer = 0;
  private lastEmittedSecond = -1;
  private handshakeTimers: number[] = [];

  private readonly onMessage = (event: MessageEvent) => this.handleMessage(event);

  constructor(private handlers: EmbedHandlers) {}

  attach(host: HTMLElement): void {
    this.host = host;
    host.innerHTML = "";
    window.addEventListener("message", this.onMessage);
    if (this.timer) window.clearInterval(this.timer);
    this.timer = window.setInterval(() => this.tick(), TICK_MS);
  }

  detach(): void {
    if (this.timer) window.clearInterval(this.timer);
    this.timer = 0;
    window.removeEventListener("message", this.onMessage);
    this.stop();
    this.host = null;
  }

  get currentKind(): EmbedKind {
    return this.kind;
  }

  get isReady(): boolean {
    return this.kind !== "none";
  }

  /** Seconds the current embed has been playing, best estimate. */
  get currentTime(): number {
    const elapsed = this.playing ? (performance.now() - this.startedAt) / 1000 : 0;
    const value = this.talksBack ? this.position : this.baseTime + elapsed;
    if (this.duration > 0) return Math.min(value, this.duration);
    return Math.max(0, value);
  }

  get currentDuration(): number {
    return this.duration;
  }

  private stop(): void {
    this.ended = true;
    if (this.frame) {
      this.frame.remove();
      this.frame = null;
    }
    for (const timer of this.handshakeTimers) window.clearTimeout(timer);
    this.handshakeTimers = [];
    this.kind = "none";
    this.playing = false;
    this.position = 0;
    this.baseTime = 0;
    this.duration = 0;
    this.talksBack = false;
    this.lastEmittedSecond = -1;
  }

  private prepareFrame(source: string, allow: string, title: string): HTMLIFrameElement {
    const frame = document.createElement("iframe");
    frame.src = source;
    frame.allow = allow;
    frame.title = title;
    frame.setAttribute("frameborder", "0");
    frame.setAttribute("scrolling", "no");
    frame.setAttribute("referrerpolicy", "strict-origin-when-cross-origin");
    this.host?.appendChild(frame);
    this.frame = frame;
    return frame;
  }

  private post(payload: unknown, target: string): void {
    const content = this.frame?.contentWindow;
    if (!content) return;
    try {
      content.postMessage(JSON.stringify(payload), target);
    } catch {
      /* the embed may not be ready yet */
    }
  }

  private ytCommand(func: string, args: unknown[] = []): void {
    for (const origin of YT_ORIGINS) this.post({ event: "command", func, args }, origin);
  }

  private scCommand(method: string, value?: unknown): void {
    this.post(value === undefined ? { method } : { method, value }, SC_ORIGIN);
  }

  /** The embed only streams position updates after it hears a listener. */
  private startHandshake(): void {
    for (const timer of this.handshakeTimers) window.clearTimeout(timer);
    this.handshakeTimers = [0, 400, 1200, 2500, 5000].map((delay) => window.setTimeout(() => {
      if (this.kind === "youtube") {
        for (const origin of YT_ORIGINS) {
          this.post({ event: "listening", id: "openmusic", channel: "widget" }, origin);
        }
      } else if (this.kind === "soundcloud") {
        this.scCommand("getPosition");
        this.scCommand("getDuration");
      }
    }, delay));
  }

  async loadYouTube(videoId: string): Promise<void> {
    if (this.kind === "youtube" && this.frame) {
      // Same player, new video: instant, and it keeps the autoplay permission.
      this.ended = false;
      this.talksBack = false;
      this.baseTime = 0;
      this.position = 0;
      this.duration = 0;
      const url = new URL(this.frame.src);
      url.pathname = "/embed/" + encodeURIComponent(videoId);
      this.frame.src = url.toString();
      this.frame.addEventListener("load", () => {
        this.play();
        this.setVolume(this.volume);
        this.startHandshake();
      }, { once: true });
      return;
    }

    this.stop();
    this.kind = "youtube";
    this.ended = false;

    const params = new URLSearchParams({
      autoplay: "1",
      controls: "0",
      disablekb: "1",
      enablejsapi: "1",
      fs: "0",
      iv_load_policy: "3",
      modestbranding: "1",
      playsinline: "1",
      rel: "0",
    });
    const origin = originOf();
    if (origin) params.set("origin", origin);

    const frame = this.prepareFrame(
      "https://www.youtube-nocookie.com/embed/" + encodeURIComponent(videoId) + "?" + params.toString(),
      "autoplay; encrypted-media; picture-in-picture",
      "YouTube",
    );

    frame.addEventListener("load", () => {
      this.play();
      this.setVolume(this.volume);
      this.startHandshake();
    }, { once: true });

    // Give the iframe a moment to accept commands even if `load` never fires
    // inside a WebView that swallows it.
    this.handshakeTimers = [1500].map((delay) => window.setTimeout(() => {
      this.play();
      this.setVolume(this.volume);
      this.startHandshake();
    }, delay));
  }

  async loadSoundCloud(url: string): Promise<void> {
    this.stop();
    this.kind = "soundcloud";
    this.ended = false;

    const params = new URLSearchParams({
      url,
      auto_play: "true",
      hide_related: "true",
      show_comments: "false",
      show_user: "false",
      show_reposts: "false",
      show_teaser: "false",
      visual: "false",
    });

    const frame = this.prepareFrame(
      "https://w.soundcloud.com/player/?" + params.toString(),
      "autoplay",
      "SoundCloud",
    );

    frame.addEventListener("load", () => {
      this.play();
      this.setVolume(this.volume);
      this.startHandshake();
    }, { once: true });
  }

  play(): void {
    if (this.kind === "none") return;
    this.ended = false;
    this.baseTime = this.currentTime;
    this.startedAt = performance.now();
    this.playing = true;
    if (this.kind === "youtube") {
      this.ytCommand("playVideo");
      this.ytCommand("unMute");
      this.setVolume(this.volume);
    } else {
      this.scCommand("play");
    }
  }

  pause(): void {
    if (this.kind === "none") return;
    this.baseTime = this.currentTime;
    this.playing = false;
    if (this.kind === "youtube") this.ytCommand("pauseVideo");
    else this.scCommand("pause");
  }

  seek(seconds: number): void {
    const target = Math.max(0, seconds);
    this.position = target;
    this.baseTime = target;
    this.startedAt = performance.now();
    this.lastEmittedSecond = -1;
    if (this.kind === "youtube") this.ytCommand("seekTo", [target, true]);
    else this.scCommand("seekTo", Math.round(target * 1000));
  }

  setVolume(percent: number): void {
    this.volume = Math.min(100, Math.max(0, Math.round(percent)));
    if (this.kind === "youtube") {
      this.ytCommand("setVolume", [this.volume]);
      if (this.volume > 0) this.ytCommand("unMute");
    } else if (this.kind === "soundcloud") {
      this.scCommand("setVolume", this.volume / 100);
    }
  }

  private handleMessage(event: MessageEvent): void {
    const fromYouTube = YT_ORIGINS.includes(event.origin);
    const fromSoundCloud = event.origin === SC_ORIGIN;
    if (!fromYouTube && !fromSoundCloud) return;
    if (this.kind === "none") return;

    let payload: unknown = event.data;
    if (typeof payload === "string") {
      try {
        payload = JSON.parse(payload);
      } catch {
        return;
      }
    }
    if (!payload || typeof payload !== "object") return;
    const data = payload as {
      event?: string;
      info?: unknown;
      method?: string;
      value?: unknown;
    };

    if (fromYouTube) {
      if (data.event === "infoDelivery" && data.info && typeof data.info === "object") {
        const info = data.info as {
          currentTime?: number;
          duration?: number;
          playerState?: number;
        };
        this.talksBack = true;
        if (typeof info.duration === "number" && info.duration > 0) this.duration = info.duration;
        if (typeof info.currentTime === "number") {
          this.position = info.currentTime;
          this.baseTime = info.currentTime;
          this.startedAt = performance.now();
        }
        if (typeof info.playerState === "number") {
          if (info.playerState === 1 || info.playerState === 3) {
            if (!this.playing) {
              this.playing = true;
              this.startedAt = performance.now();
            }
          } else if (info.playerState === 0) {
            this.finish();
          } else {
            this.playing = false;
          }
        }
        return;
      }

      if (data.event === "onStateChange" && typeof data.info === "number") {
        this.talksBack = true;
        if (data.info === 0) this.finish();
        else this.playing = data.info === 1 || data.info === 3;
        this.startedAt = performance.now();
      }
      return;
    }

    if (fromSoundCloud && data.method === "playProgress" && data.value && typeof data.value === "object") {
      const value = data.value as { currentPosition?: number; relativePosition?: number };
      if (typeof value.currentPosition === "number") {
        this.talksBack = true;
        this.position = value.currentPosition / 1000;
        this.baseTime = this.position;
        this.startedAt = performance.now();
      }
      if (value.relativePosition === 1) this.finish();
    }
  }

  private finish(): void {
    if (this.ended) return;
    this.ended = true;
    this.playing = false;
    this.handlers.onEnded();
  }

  private tick(): void {
    if (this.kind === "none" || this.ended) return;

    const time = this.currentTime;
    if (this.duration > 0 && time >= this.duration - 0.4 && this.playing) {
      this.finish();
      return;
    }

    const second = Math.floor(time);
    if (second === this.lastEmittedSecond) return;
    this.lastEmittedSecond = second;
    this.handlers.onTick({ time, duration: this.duration, playing: this.playing });
  }
}
