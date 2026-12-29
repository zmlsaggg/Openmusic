export type FanChartTrackInput = {
  id?: string;
  title: string;
  artist: string;
  artworkUrl?: string;
};

export type FanChartEntry = {
  id: string;
  title: string;
  artist: string;
  artworkUrl?: string;
  views: number;
  likes: number;
  score: number;
  likedByViewer: boolean;
};

export type FanChartSnapshot = {
  monthKey: string;
  entries: FanChartEntry[];
  source: "community" | "device";
};

type FanChartEvent = {
  monthKey: string;
  trackId: string;
  title: string;
  artist: string;
  artworkUrl?: string;
  viewerId: string;
  type: "view" | "like";
  createdAt: number;
};

const EVENTS_KEY = "openmusic:fan-chart-events:v1";
const VIEWER_KEY = "openmusic:fan-chart-viewer:v1";
const LIKE_WEIGHT = 5;

export function getChartMonthKey(date = new Date()): string {
  return date.toISOString().slice(0, 7);
}

function getViewerId(): string {
  try {
    let viewerId = window.localStorage.getItem(VIEWER_KEY);
    if (!viewerId) {
      viewerId = "viewer-" + crypto.randomUUID();
      window.localStorage.setItem(VIEWER_KEY, viewerId);
    }
    return viewerId;
  } catch {
    return "viewer-session-" + Math.random().toString(36).slice(2);
  }
}

function normalizeKey(value: string): string {
  return value.normalize("NFKD")
    .toLocaleLowerCase()
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[’']/g, "'")
    .replace(/[^a-z0-9а-яё]+/gi, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function canonicalTrackId(track: FanChartTrackInput): string {
  const key = normalizeKey(track.artist) + "::" + normalizeKey(track.title);
  let hash = 2166136261;
  for (let index = 0; index < key.length; index += 1) {
    hash ^= key.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return "track-" + (hash >>> 0).toString(36);
}

function readEvents(): FanChartEvent[] {
  try {
    const value = window.localStorage.getItem(EVENTS_KEY);
    const parsed = value ? JSON.parse(value) as FanChartEvent[] : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeEvents(events: FanChartEvent[]): void {
  try {
    window.localStorage.setItem(EVENTS_KEY, JSON.stringify(events.slice(-5000)));
  } catch {
    // Local fallback is best-effort; the shared chart can still be used.
  }
}

function buildSnapshot(events: FanChartEvent[], monthKey: string): FanChartSnapshot {
  const viewerId = getViewerId();
  const monthEvents = events.filter((event) => event.monthKey === monthKey);
  const grouped = new Map<string, { title: string; artist: string; artworkUrl?: string; views: Set<string>; likes: Set<string> }>();

  for (const event of monthEvents) {
    let entry = grouped.get(event.trackId);
    if (!entry) {
      entry = { title: event.title, artist: event.artist, artworkUrl: event.artworkUrl, views: new Set(), likes: new Set() };
      grouped.set(event.trackId, entry);
    }
    if (event.artworkUrl) entry.artworkUrl = event.artworkUrl;
    if (event.type === "view") entry.views.add(event.viewerId);
    else entry.likes.add(event.viewerId);
  }

  const entries = [...grouped.entries()].map(([id, entry]) => {
    const views = entry.views.size;
    const likes = entry.likes.size;
    return {
      id,
      title: entry.title,
      artist: entry.artist,
      artworkUrl: entry.artworkUrl,
      views,
      likes,
      score: views + likes * LIKE_WEIGHT,
      likedByViewer: entry.likes.has(viewerId),
    };
  }).sort((first, second) =>
    second.score - first.score || second.likes - first.likes || second.views - first.views,
  ).slice(0, 100);

  return { monthKey, entries, source: "device" };
}

export function loadLocalFanChart(monthKey = getChartMonthKey()): FanChartSnapshot {
  return buildSnapshot(readEvents(), monthKey);
}

export async function recordFanChartEvent(
  track: FanChartTrackInput,
  type: "view" | "like" | "unlike",
): Promise<void> {
  const viewerId = getViewerId();
  const monthKey = getChartMonthKey();
  const trackId = canonicalTrackId(track);
  let events = readEvents().filter((event) =>
    !(event.monthKey === monthKey && event.trackId === trackId && event.viewerId === viewerId && event.type === (type === "unlike" ? "like" : type)),
  );

  if (type !== "unlike") {
    events.push({
      monthKey,
      trackId,
      title: track.title.trim().slice(0, 180),
      artist: track.artist.trim().slice(0, 140),
      artworkUrl: track.artworkUrl?.slice(0, 700),
      viewerId,
      type,
      createdAt: Date.now(),
    });
  }
  writeEvents(events);

  try {
    await fetch("/api/chart", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({
        type,
        viewerId,
        track: {
          id: trackId,
          title: track.title.trim().slice(0, 180),
          artist: track.artist.trim().slice(0, 140),
          artworkUrl: track.artworkUrl?.slice(0, 700),
        },
      }),
    });
  } catch {
    // Until the D1 binding is configured, the chart remains local to this device.
  }
}

export async function loadMonthlyFanChart(monthKey = getChartMonthKey()): Promise<FanChartSnapshot> {
  const localFallback = loadLocalFanChart(monthKey);
  try {
    const url = new URL("/api/chart", window.location.origin);
    url.searchParams.set("month", monthKey);
    url.searchParams.set("viewerId", getViewerId());
    const response = await fetch(url, { credentials: "same-origin", cache: "no-store" });
    if (!response.ok) return localFallback;
    const payload = await response.json() as { monthKey?: string; entries?: FanChartEntry[] };
    if (!Array.isArray(payload.entries)) return localFallback;
    return {
      monthKey: payload.monthKey ?? monthKey,
      entries: payload.entries,
      source: "community",
    };
  } catch {
    return localFallback;
  }
}

const EXPLICIT_WORDS = [
  /(^|[^\p{L}\p{N}])(пизд[а-яё]*|ху[йяеюияё][а-яё]*|бля[а-яё]*|еб[а-яё]*|су[кч][а-яё]*|манда|залуп[а-яё]*)(?=$|[^\p{L}\p{N}])/giu,
  /(^|[^\p{L}\p{N}])(fuck(?:ing|er|ers)?|motherfucker|shit(?:ty|head)?|bitch(?:es)?|cunt|dickhead|asshole)(?=$|[^\p{L}\p{N}])/giu,
];

export function censorExplicitText(value: string): string {
  return EXPLICIT_WORDS.reduce(
    (text, pattern) => text.replace(pattern, (_match, prefix: string) => prefix + "•••"),
    value,
  );
}
