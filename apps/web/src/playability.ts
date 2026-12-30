import type { FullTrackResult } from "./providers";

/**
 * Real playability checks for audio sources.
 *
 * Provider search finds a lot of URLs that look right but cannot actually be
 * played (dead direct links, expired CDN tokens, HTML pages served as audio).
 * Instead of letting the user hit a broken track, every candidate audio URL is
 * probed once — with a muted, metadata-only HTMLAudioElement, which is not
 * blocked by CORS — and dead results are dropped from search before they are
 * ever shown.
 */

export type PlayabilityStatus = "ok" | "dead" | "unknown";

const PROBE_TIMEOUT_MS = 3500;
const MAX_CONCURRENT_PROBES = 4;
const MAX_PROBES_PER_SEARCH = 6;

const statusCache = new Map<string, PlayabilityStatus>();
const inFlight = new Map<string, Promise<PlayabilityStatus>>();
let activeProbes = 0;
const waiting: Array<() => void> = [];

function acquireSlot(): Promise<void> {
  if (activeProbes < MAX_CONCURRENT_PROBES) {
    activeProbes += 1;
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    waiting.push(() => {
      activeProbes += 1;
      resolve();
    });
  });
}

function releaseSlot(): void {
  activeProbes = Math.max(0, activeProbes - 1);
  const next = waiting.shift();
  if (next) next();
}

function canProbe(): boolean {
  return typeof window !== "undefined" && typeof window.Audio === "function";
}

async function probeOnce(url: string): Promise<PlayabilityStatus> {
  if (!canProbe() || !/^https?:/i.test(url)) return "unknown";

  await acquireSlot();
  try {
    return await new Promise<PlayabilityStatus>((resolve) => {
      const audio = new Audio();
      let settled = false;
      audio.preload = "metadata";
      audio.muted = true;

      const finish = (status: PlayabilityStatus) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        audio.removeEventListener("loadedmetadata", onReady);
        audio.removeEventListener("canplay", onReady);
        audio.removeEventListener("error", onError);
        try {
          audio.pause();
          audio.removeAttribute("src");
          audio.load();
        } catch {
          // Detaching a probe element is best-effort.
        }
        resolve(status);
      };

      const onReady = () => finish("ok");
      const onError = () => finish("dead");
      const timer = window.setTimeout(() => finish("unknown"), PROBE_TIMEOUT_MS);

      audio.addEventListener("loadedmetadata", onReady);
      audio.addEventListener("canplay", onReady);
      audio.addEventListener("error", onError);

      try {
        audio.src = url;
        audio.load();
      } catch {
        finish("dead");
      }
    });
  } finally {
    releaseSlot();
  }
}

/** Probe a single audio URL, memoized for the session. */
export function probeAudioUrl(url: string): Promise<PlayabilityStatus> {
  const cached = statusCache.get(url);
  if (cached) return Promise.resolve(cached);
  const pending = inFlight.get(url);
  if (pending) return pending;

  const promise = probeOnce(url).then((status) => {
    // A timeout is not a verdict: retry it next time.
    if (status !== "unknown") statusCache.set(url, status);
    inFlight.delete(url);
    return status;
  });
  inFlight.set(url, promise);
  return promise;
}

export function markAudioDead(url: string): void {
  statusCache.set(url, "dead");
}

export function markAudioPlayable(url: string): void {
  statusCache.set(url, "ok");
}

/**
 * Drop audio results that are definitively unplayable and rank verified ones
 * first. Embedded providers (YouTube, SoundCloud, site players) are left as is.
 */
export type PlayabilityReport = {
  tracks: FullTrackResult[];
  probed: number;
  dropped: number;
};

export async function filterPlayableResultsDetailed(tracks: FullTrackResult[]): Promise<PlayabilityReport> {
  const audioTracks = tracks.filter((track) => (track.playbackKind ?? "audio") === "audio" && track.streamUrl);
  const toProbe = audioTracks
    .filter((track) => !statusCache.has(track.streamUrl))
    .slice(0, MAX_PROBES_PER_SEARCH);

  const results = await Promise.all(
    toProbe.map(async (track) => ({ track, status: await probeAudioUrl(track.streamUrl) })),
  );
  const fresh = new Map(results.map((item) => [item.track.streamUrl, item.status]));

  const ranked: Array<{ track: FullTrackResult; rank: number }> = [];
  let dropped = 0;
  for (const track of tracks) {
    if ((track.playbackKind ?? "audio") !== "audio" || !track.streamUrl) {
      ranked.push({ track, rank: 1 });
      continue;
    }
    const status = fresh.get(track.streamUrl) ?? statusCache.get(track.streamUrl) ?? "unknown";
    if (status === "dead") {
      dropped += 1;
      continue;
    }
    ranked.push({ track, rank: status === "ok" ? 0 : 1 });
  }

  return {
    tracks: ranked.sort((first, second) => first.rank - second.rank).map((item) => item.track),
    probed: results.length,
    dropped,
  };
}

export async function filterPlayableResults(tracks: FullTrackResult[]): Promise<FullTrackResult[]> {
  return (await filterPlayableResultsDetailed(tracks)).tracks;
}
