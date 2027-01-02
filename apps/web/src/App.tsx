import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import {
  AudioLines,
  ArrowRight,
  Clock3,
  Disc3,
  Download,
  Heart,
  Home,
  Library,
  ListMusic,
  MoreHorizontal,
  Plus,
  Play,
  Pause,
  ExternalLink,
  Search,
  UserRound,
  Volume1,
  Volume2,
  VolumeX,
  Server,
  Link2,
  Youtube,
  ShieldCheck,
  Radio,
  SlidersHorizontal,
  Sparkles,
  Compass,
  Globe,
  ThumbsDown,
  Trash2,
  Waves,
  Trophy,
  X,
  SkipBack,
  SkipForward,
  ChevronDown,
  ChevronUp,
  Sunrise,
  Car,
  Briefcase,
  Dumbbell,
  Moon,
  RotateCcw,
  Flame,
} from "lucide-react";
import { useArtwork } from "./artwork";
import { buildRadioQueue, getTasteTags, recommendTracks, type ListeningEvent, type WaveMode } from "./recommendations";
import { fetchLiveRadioTracks, getCachedLiveRadioTracks, type LiveRadioTrack } from "./liveCatalog";
import { markAudioDead, markAudioPlayable } from "./playability";
import { EmbedBridge } from "./embedBridge";
import { readAccount, readBackend, signIn, signOut, signUp, type Account } from "./auth";
import { CHART_GENRES, fetchChartFeed, getCachedChartFeed, type ChartEntry } from "./chartsFeed";
import { countryName, detectCountry, getSavedCountry, saveCountry, type CountryInfo } from "./locale";
import {
  formatDuration,
  findBestTrackMatchForQuery,
  getEquivalentFullTrackCandidates,
  getMusicProviders,
  searchFullTrackSources,
  setJamendoClientId,
  setYouTubeApiKey,
  hasYouTubeApiKey,
  getYouTubeApiKey,
  getOpenSubsonicSources,
  connectOpenSubsonicSource,
  removeOpenSubsonicSource,
  getDirectAudioSources,
  addDirectAudioSource,
  removeDirectAudioSource,
  type DirectAudioSource,
  type OpenSubsonicSource,
  type FullTrackResult,
  type MusicSourceId,
  type ProviderSearchResult,
  filterAutoPlayableResults,
} from "./providers";
import { CatalogAggregatorService } from "./catalog/CatalogAggregatorService";
import { prefetchPlayableSource, resolvePlayableSource } from "./playbackResolve";
import {
  diagnoseCatalogSources,
  diagnosticsToText,
  summarizeDiagnostics,
  type CatalogSourceDiagnostic,
} from "./catalog/CatalogDiagnostics";
import { CATALOG_SEARCH_SOURCES, DEFAULT_ENABLED_CATALOG_SOURCE_IDS, searchCatalogNetwork } from "./catalog/CatalogNetworkSearch";
import { catalogAudioModeLabel } from "./catalog/siteAdapters";
import { PopularityEngine } from "./catalog/PopularityEngine";
import { censorExplicitText, getChartMonthKey, loadLocalFanChart, loadMonthlyFanChart, recordFanChartEvent, type FanChartEntry, type FanChartSnapshot } from "./fanChart";
import type { ImportedCollection, ImportedTrack, SourceImportInput } from "./catalog/types";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { getVersion } from "@tauri-apps/api/app";
import { Image } from "@tauri-apps/api/image";
import { TrayIcon } from "@tauri-apps/api/tray";

type Variant = {
  id: string;
  name: string;
  provider: string;
  format: string;
  duration: string;
  access: "Demo" | "Preview" | "External";
};

type Track = {
  id: string;
  title: string;
  artist: string;
  album: string;
  year: number;
  artworkUrl: string;
  tags: string[];
  moods: string[];
  popularity: number;
  variants: Variant[];
};

type Playlist = {
  id: string;
  name: string;
  trackIds: string[];
};

type QueueItem = {
  trackId: string;
  variantId: string;
  sourceTrack?: FullTrackResult;
};

type Page =
  | "discover"
  | "wave"
  | "charts"
  | "search"
  | "library"
  | "liked"
  | "history"
  | "playlists"
  | "playlist"
  | "settings"
  | "imports"
  | "artist";

type Route = {
  page: Page;
  playlistId?: string;
  artistName?: string;
};

type ReleaseUpdate = {
  tag: string;
  version: string;
  releaseUrl: string;
  installerUrl: string | null;
  notes: string;
};

function isNewerVersion(candidate: string, current: string): boolean {
  const parts = (value: string) => value.replace(/^v/i, "").split(/[.+-]/).slice(0, 3).map((part) => Number.parseInt(part, 10) || 0);
  const next = parts(candidate);
  const installed = parts(current);
  for (let index = 0; index < 3; index += 1) {
    if (next[index] !== installed[index]) return next[index] > installed[index];
  }
  return false;
}

/**
 * Open a public page outside the app. Inside the web build a normal new tab is
 * enough; the desktop webview cannot hand URLs to the OS by itself, so it goes
 * through the native command instead.
 */
function openExternalPage(url: string) {
  if (!/^https?:\/\//i.test(url)) return;
  if (isTauri()) {
    void invoke("open_external", { url }).catch(() => undefined);
    return;
  }
  window.open(url, "_blank", "noopener,noreferrer");
}

/** 44-byte silent WAV: used only to unlock the audio element on a real gesture. */
const SILENT_AUDIO_DATA_URI =
  "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAgD4AAAB9AAACABAAZGF0YQAAAAA=";

function createEqualizerIcon(levels: number[]): Uint8Array {
  const size = 32;
  const pixels = new Uint8Array(size * size * 4);
  const count = 7;
  const barWidth = 3;
  const gap = 1;
  const left = Math.floor((size - (count * barWidth + (count - 1) * gap)) / 2);

  for (let index = 0; index < count; index += 1) {
    const height = Math.max(3, Math.min(25, Math.round((levels[index] ?? 0) * 25)));
    const xStart = left + index * (barWidth + gap);
    for (let y = size - 4 - height; y < size - 4; y += 1) {
      for (let x = xStart; x < xStart + barWidth; x += 1) {
        const offset = (y * size + x) * 4;
        pixels[offset] = 32;
        pixels[offset + 1] = 223;
        pixels[offset + 2] = 196;
        pixels[offset + 3] = 255;
      }
    }
  }

  return pixels;
}

const tracks: Track[] = [
  {
    id: "teardrop", title: "Teardrop", artist: "Massive Attack", album: "Mezzanine", year: 1998, artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/Music115/v4/0a/98/55/0a98555b-8d9d-3b46-660a-b91261557d17/00724384559953.rgb.jpg/600x600bb.jpg",
    tags: ["trip-hop", "electronic", "downtempo", "alternative"], moods: ["night", "dreamy", "melancholic"], popularity: 98,
    variants: [
      { id: "t1", name: "Album version", provider: "OpenMusic demo", format: "Original", duration: "5:30", access: "Demo" },
      { id: "t2", name: "Live at the Royal Albert Hall", provider: "OpenMusic demo", format: "Live", duration: "6:14", access: "Demo" },
      { id: "t3", name: "Instrumental", provider: "OpenMusic demo", format: "Instrumental", duration: "5:30", access: "Preview" },
    ],
  },
  {
    id: "after-dark", title: "After Dark", artist: "Mr.Kitty", album: "Time", year: 2014, artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/Music125/v4/ce/5d/c6/ce5dc65e-6dac-bb8a-daaf-72bf77d0ba75/616450974909.png/600x600bb.jpg",
    tags: ["darkwave", "synth-pop", "electronic"], moods: ["night", "melancholic"], popularity: 96,
    variants: [
      { id: "a1", name: "Album version", provider: "OpenMusic demo", format: "Original", duration: "4:17", access: "Demo" },
      { id: "a2", name: "Slowed + reverb", provider: "OpenMusic demo", format: "Rework", duration: "5:02", access: "Preview" },
    ],
  },
  {
    id: "not-in-love", title: "Not in Love", artist: "Crystal Castles, Robert Smith", album: "(III) · Single", year: 2010, artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/Music116/v4/07/56/0b/07560b7d-fcb7-974e-fc95-cd6d96458028/5400863128401_cover.jpg/600x600bb.jpg",
    tags: ["darkwave", "electronic", "indie", "synth-pop"], moods: ["night", "energetic"], popularity: 91,
    variants: [
      { id: "n1", name: "Single version", provider: "OpenMusic demo", format: "Single", duration: "3:42", access: "Demo" },
      { id: "n2", name: "Live recording", provider: "OpenMusic demo", format: "Live", duration: "4:08", access: "Preview" },
    ],
  },
  {
    id: "enjoy", title: "Enjoy the Silence", artist: "Depeche Mode", album: "Violator", year: 1990, artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/Music125/v4/5c/0e/66/5c0e66c0-d383-5641-3ec0-4bdb629c49ad/886445705119.jpg/600x600bb.jpg",
    tags: ["synth-pop", "alternative", "electronic", "new wave"], moods: ["night", "dreamy"], popularity: 94,
    variants: [
      { id: "e1", name: "Album version", provider: "OpenMusic demo", format: "Original", duration: "6:12", access: "Demo" },
      { id: "e2", name: "Single edit", provider: "OpenMusic demo", format: "Single", duration: "4:15", access: "Demo" },
      { id: "e3", name: "Live · Devotional Tour", provider: "OpenMusic demo", format: "Live", duration: "7:20", access: "Preview" },
    ],
  },
  {
    id: "nightcall", title: "Nightcall", artist: "Kavinsky", album: "OutRun", year: 2013, artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/Music125/v4/c1/2d/fe/c12dfe8f-cdf6-e179-d69a-8ec35f760266/00602537248681.rgb.jpg/600x600bb.jpg",
    tags: ["synthwave", "electronic", "synth-pop"], moods: ["night", "dreamy"], popularity: 89,
    variants: [{ id: "nc1", name: "Album version", provider: "OpenMusic demo", format: "Original", duration: "4:18", access: "Demo" }],
  },
  {
    id: "space-song", title: "Space Song", artist: "Beach House", album: "Depression Cherry", year: 2015, artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/Music125/v4/09/e0/d5/09e0d559-0682-f0f0-5e0c-3cd11e3114fd/beachhouse_depressioncherry_2400_300.jpg/600x600bb.jpg",
    tags: ["dream-pop", "indie", "shoegaze"], moods: ["dreamy", "melancholic", "calm"], popularity: 95,
    variants: [{ id: "ss1", name: "Album version", provider: "OpenMusic demo", format: "Original", duration: "5:20", access: "Demo" }],
  },
  {
    id: "roads", title: "Roads", artist: "Portishead", album: "Dummy", year: 1994, artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/Music115/v4/c1/71/93/c1719342-df7d-e9c5-c87c-53dae5afb289/00042282855329.rgb.jpg/600x600bb.jpg",
    tags: ["trip-hop", "downtempo", "alternative"], moods: ["melancholic", "calm", "night"], popularity: 84,
    variants: [{ id: "r1", name: "Album version", provider: "OpenMusic demo", format: "Original", duration: "5:02", access: "Demo" }],
  },
  {
    id: "little-dark-age", title: "Little Dark Age", artist: "MGMT", album: "Little Dark Age", year: 2018, artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/Music115/v4/5e/12/58/5e1258b2-fa55-279f-5116-a0c897491f51/886446696393.jpg/600x600bb.jpg",
    tags: ["indie", "synth-pop", "psych-pop"], moods: ["night", "energetic"], popularity: 92,
    variants: [{ id: "lda1", name: "Album version", provider: "OpenMusic demo", format: "Original", duration: "4:59", access: "Demo" }],
  },
  {
    id: "sweater-weather", title: "Sweater Weather", artist: "The Neighbourhood", album: "I Love You.", year: 2013, artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/Music126/v4/28/71/00/287100fb-5c31-0195-5343-e6b3625886d0/886443969834.jpg/600x600bb.jpg",
    tags: ["indie", "alternative", "indie-rock"], moods: ["dreamy", "night"], popularity: 90,
    variants: [{ id: "sw1", name: "Album version", provider: "OpenMusic demo", format: "Original", duration: "4:00", access: "Demo" }],
  },
  {
    id: "do-i-wanna-know", title: "Do I Wanna Know?", artist: "Arctic Monkeys", album: "AM", year: 2013, artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/69/9c/b5/699cb5d6-115c-ff73-9d26-e57ea4350d72/887828031795.png/600x600bb.jpg",
    tags: ["indie-rock", "alternative", "rock"], moods: ["night", "energetic"], popularity: 93,
    variants: [{ id: "dw1", name: "Album version", provider: "OpenMusic demo", format: "Original", duration: "4:32", access: "Demo" }],
  },
  {
    id: "resonance", title: "Resonance", artist: "HOME", album: "Odyssey", year: 2014, artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/7f/36/32/7f3632e6-56ab-adea-54ea-70ca2f797af4/1857340.jpg/600x600bb.jpg",
    tags: ["synthwave", "electronic", "chillwave"], moods: ["dreamy", "calm", "night"], popularity: 88,
    variants: [{ id: "re1", name: "Album version", provider: "OpenMusic demo", format: "Original", duration: "3:32", access: "Demo" }],
  },
  {
    id: "after-hours", title: "After Hours", artist: "The Weeknd", album: "After Hours", year: 2020, artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/Music125/v4/6f/bc/e6/6fbce6c4-c38c-72d8-4fd0-66cfff32f679/20UMGIM12176.rgb.jpg/600x600bb.jpg",
    tags: ["alternative-r&b", "synth-pop", "electronic"], moods: ["night", "melancholic"], popularity: 97,
    variants: [{ id: "ah1", name: "Album version", provider: "OpenMusic demo", format: "Original", duration: "6:01", access: "Demo" }],
  },
  {
    id: "a-forest", title: "A Forest", artist: "The Cure", album: "Seventeen Seconds", year: 1980, artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/Music/95/f8/89/mzi.lzqbugyp.jpg/600x600bb.jpg",
    tags: ["post-punk", "goth-rock", "alternative"], moods: ["night", "melancholic"], popularity: 85,
    variants: [{ id: "af1", name: "Album version", provider: "OpenMusic demo", format: "Original", duration: "5:55", access: "Demo" }],
  },
  {
    id: "genesis", title: "Genesis", artist: "Grimes", album: "Visions", year: 2012, artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/Music116/v4/5e/07/53/5e0753c1-f3fb-e464-908f-8efc0a249b9b/652637320886.png/600x600bb.jpg",
    tags: ["electronic", "art-pop", "synth-pop"], moods: ["dreamy", "energetic"], popularity: 83,
    variants: [{ id: "g1", name: "Album version", provider: "OpenMusic demo", format: "Original", duration: "4:15", access: "Demo" }],
  },
  {
    id: "digital-bath", title: "Digital Bath", artist: "Deftones", album: "White Pony", year: 2000, artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/Music124/v4/96/51/57/96515710-cf91-0663-6f5a-942acf6ea31b/093624919797.jpg/600x600bb.jpg",
    tags: ["alternative-metal", "shoegaze", "alternative"], moods: ["dreamy", "melancholic"], popularity: 86,
    variants: [{ id: "db1", name: "Album version", provider: "OpenMusic demo", format: "Original", duration: "4:15", access: "Demo" }],
  },
  {
    id: "the-perfect-girl", title: "The Perfect Girl", artist: "Mareux", album: "The Perfect Girl", year: 2021, artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/Music116/v4/c1/17/44/c11744c6-ed71-165c-071e-c9c0c205799d/054391907851.jpg/600x600bb.jpg",
    tags: ["darkwave", "post-punk", "synth-pop"], moods: ["night", "melancholic"], popularity: 87,
    variants: [{ id: "pg1", name: "Single version", provider: "OpenMusic demo", format: "Single", duration: "3:14", access: "Demo" }],
  },
  {
    id: "505", title: "505", artist: "Arctic Monkeys", album: "Favourite Worst Nightmare", year: 2007, artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/Music124/v4/82/90/14/829014ad-a301-62ab-bee6-f4cca4457411/mzi.hozudery.jpg/600x600bb.jpg",
    tags: ["indie-rock", "alternative", "indie"], moods: ["melancholic", "energetic"], popularity: 92,
    variants: [{ id: "505a", name: "Album version", provider: "OpenMusic demo", format: "Original", duration: "4:13", access: "Demo" }],
  },
  {
    id: "sunsetz", title: "Sunsetz", artist: "Cigarettes After Sex", album: "Cigarettes After Sex", year: 2017, artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/b3/5e/0f/b35e0fbe-2370-fc48-0f0c-977525e93bf2/720841214601_Cover.jpg/600x600bb.jpg",
    tags: ["dream-pop", "indie", "ambient-pop"], moods: ["dreamy", "calm", "melancholic"], popularity: 89,
    variants: [{ id: "sz1", name: "Album version", provider: "OpenMusic demo", format: "Original", duration: "3:35", access: "Demo" }],
  },
];

const mainLinks = [
  { label: "Главная", page: "discover" as Page, href: "#/discover", icon: Home },
  { label: "Моя волна", page: "wave" as Page, href: "#/wave", icon: Waves },
  { label: "Чарт", page: "charts" as Page, href: "#/charts", icon: Trophy },
  { label: "Поиск", page: "search" as Page, href: "#/search", icon: Search },
];

const collectionLinks = [
  { label: "Моя музыка", page: "library" as Page, href: "#/library", icon: Library },
  { label: "Мне нравится", page: "liked" as Page, href: "#/liked", icon: Heart },
  { label: "История", page: "history" as Page, href: "#/history", icon: Clock3 },
  { label: "Плейлисты", page: "playlists" as Page, href: "#/playlists", icon: ListMusic },
  { label: "Перенос музыки", page: "imports" as Page, href: "#/imports", icon: ArrowRight },
];

const moodFilters = [
  { id: "", label: "Всё" },
  { id: "night", label: "Ночь" },
  { id: "dreamy", label: "Мечтательное" },
  { id: "calm", label: "Спокойное" },
  { id: "energetic", label: "Энергичное" },
  { id: "melancholic", label: "Меланхоличное" },
];

/** «Под занятие» — the wave's activity presets (the drawer's first section). */
type WaveActivity = "morning" | "commute" | "work" | "workout" | "sleep";

const WAVE_ACTIVITIES: Array<{ id: WaveActivity; label: string; icon: typeof Waves; moods: string[] }> = [
  { id: "morning", label: "Просыпаюсь", icon: Sunrise, moods: ["dreamy", "calm"] },
  { id: "commute", label: "В дороге", icon: Car, moods: ["energetic", "night"] },
  { id: "work", label: "Работаю", icon: Briefcase, moods: ["calm", "dreamy"] },
  { id: "workout", label: "Тренируюсь", icon: Dumbbell, moods: ["energetic"] },
  { id: "sleep", label: "Засыпаю", icon: Moon, moods: ["calm", "melancholic"] },
];

/** «По характеру» — the same five wave modes, named the way the listener thinks. */
const WAVE_CHARACTERS: Array<{ id: WaveMode; label: string; hint: string; icon: typeof Waves }> = [
  { id: "taste", label: "Любимое", hint: "Только то, что уже в сердечке", icon: Heart },
  { id: "discover", label: "Незнакомое", hint: "Новые артисты и редкие треки", icon: Sparkles },
  { id: "familiar", label: "Популярное", hint: "Проверенные хиты", icon: Flame },
  { id: "for-you", label: "Баланс", hint: "Вкус и новинки пополам", icon: Waves },
  { id: "radio", label: "Радио", hint: "Бесконечная цепочка от текущего трека", icon: Radio },
];

/** «По настроению» — swatches mapped onto the app's real mood vocabulary. */
const WAVE_MOODS: Array<{ id: string; label: string; color: string }> = [
  { id: "energetic", label: "Бодрое", color: "#f5a04c" },
  { id: "night", label: "Ночное", color: "#b7e04a" },
  { id: "dreamy", label: "Мечтательное", color: "#4dd7e8" },
  { id: "calm", label: "Спокойное", color: "#6d6cf0" },
  { id: "melancholic", label: "Грустное", color: "#b06bf0" },
];

/** «По годам» — the catalogue carries release years, so this filter is real. */
type WaveYears = "any" | "new" | "classic";
const WAVE_YEARS: Array<{ id: WaveYears; label: string }> = [
  { id: "any", label: "Любые" },
  { id: "new", label: "С 2020" },
  { id: "classic", label: "До 2015" },
];

const WAVE_MODES: Array<{ id: WaveMode; label: string; hint: string; icon: typeof Waves }> = [
  { id: "for-you", label: "Моя волна", hint: "Баланс вкуса и новинок", icon: Waves },
  { id: "taste", label: "Ваш вкус", hint: "Максимально близко к тому, что ты любишь", icon: Heart },
  { id: "discover", label: "Открытия", hint: "Новые артисты и редкие треки", icon: Compass },
  { id: "familiar", label: "Проверенное", hint: "Артисты, к которым ты возвращаешься", icon: Sparkles },
  { id: "radio", label: "Радио", hint: "Непрерывная цепочка от текущего трека", icon: Radio },
];

/** Map a chart genre to the app's mood vocabulary so the wave can use it. */
function chartGenreMoods(genre: string): string[] {
  const value = genre.toLocaleLowerCase();
  const moods: string[] = [];
  if (/rap|hip-hop|hip hop|trap/.test(value)) moods.push("energetic");
  if (/dance|electronic|electro|house|techno/.test(value)) moods.push("energetic");
  if (/metal|rock|punk/.test(value)) moods.push("energetic");
  if (/ambient|classical|jazz|soul|r&b/.test(value)) moods.push("calm");
  if (/folk|singer/.test(value)) moods.push("dreamy");
  if (/pop|alternative|indie/.test(value)) moods.push("night");
  return moods;
}

const COUNTRY_CHOICES = [
  "ru", "fi", "us", "gb", "de", "fr", "se", "no", "dk", "ee", "lv", "lt", "pl", "ua",
  "kz", "by", "es", "it", "nl", "pt", "tr", "ca", "au", "jp", "kr", "br", "mx", "in", "ae",
];

function readRoute(): Route {
  const parts = window.location.hash.replace("#/", "").replace("#", "").split("/");
  const page = parts[0] as Page;

  if (page === "playlist" && parts[1]) {
    try {
      return { page: "playlist", playlistId: decodeURIComponent(parts[1]) };
    } catch {
      return { page: "playlists" };
    }
  }

  if (page === "artist" && parts[1]) {
    try {
      return { page: "artist", artistName: decodeURIComponent(parts[1]) };
    } catch {
      return { page: "imports" };
    }
  }

  if (["wave", "charts", "search", "library", "liked", "history", "playlists", "settings", "imports"].includes(page)) {
    return { page };
  }

  return { page: "discover" };
}

function readStorage<T>(key: string, fallback: T): T {
  try {
    const value = window.localStorage.getItem(key);
    return value ? (JSON.parse(value) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeStorage(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Local storage is optional: restricted WebView sessions can disable it.
  }
}

/** "Artist — Title" folded to letters and digits: two sources, one song. */
function trackKey(track: { artist: string; title: string }): string {
  return (track.artist + " " + track.title)
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** Keeps the first copy of every song, whatever source it came from. */
function uniqueBySong<T extends { artist: string; title: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  const output: T[] = [];
  for (const item of items) {
    const key = trackKey(item);
    if (seen.has(key)) continue;
    seen.add(key);
    output.push(item);
  }
  return output;
}

/** Deterministic cover for tracks that have no artwork anywhere. */
function coverHue(seed: string): number {
  let hash = 0;
  for (let index = 0; index < seed.length; index += 1) {
    hash = (hash * 31 + seed.charCodeAt(index)) % 360;
  }
  return hash;
}

function coverInitials(title: string, artist: string): string {
  const first = (title.trim()[0] ?? "").toLocaleUpperCase();
  const second = (artist.trim()[0] ?? "").toLocaleUpperCase();
  return (first + second) || "♪";
}

function CoverArt({ track, className = "" }: { track: Track; className?: string }) {
  return <RemoteCover artist={track.artist} title={track.title} album={track.album} knownUrl={track.artworkUrl} className={className} />;
}

function plural(count: number, one: string, few: string, many: string): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

/**
 * The brand mark: a twelve-ray spark. The identity this interface follows is
 * built on a "flash of inspiration" instead of a note or a waveform, and the
 * same burst doubles as the solar centre of «Моя волна».
 */
function SparkMark({ size = 24, className = "" }: { size?: number; className?: string }) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 48 48"
      aria-hidden="true"
      focusable="false"
    >
      {Array.from({ length: 12 }, (_, index) => (
        <rect
          key={index}
          x={index % 3 === 0 ? 22.4 : 23.1}
          y={index % 3 === 0 ? 2 : 5}
          width={index % 3 === 0 ? 3.2 : 1.8}
          height={index % 3 === 0 ? 17 : 10}
          rx="1.2"
          fill="currentColor"
          opacity={index % 3 === 0 ? 1 : 0.66}
          transform={"rotate(" + index * 30 + " 24 24)"}
        />
      ))}
      <circle cx="24" cy="24" r="4.4" fill="currentColor" />
    </svg>
  );
}

function RemoteCover({
  artist,
  title,
  album = "",
  knownUrl,
  className = "",
}: {
  artist: string;
  title: string;
  album?: string;
  knownUrl?: string;
  className?: string;
}) {
  const artwork = useArtwork(artist, title, album, knownUrl);
  const [failed, setFailed] = useState(false);

  useEffect(() => setFailed(false), [artwork.url]);

  return (
    <div className={"album-art" + (className ? " " + className : "")}>
      {artwork.url && !failed
        ? <img
            src={artwork.url}
            alt=""
            loading="lazy"
            onError={() => {
              setFailed(true);
              artwork.onError();
            }}
          />
        : (
          <span
            className="art-fallback art-initials"
            style={{
              backgroundImage:
                "linear-gradient(140deg, hsl(" + coverHue(artist + title) + " 62% 26%), hsl(" +
                (coverHue(title + artist) + 42) + " 55% 13%))",
            }}
          >
            <b>{coverInitials(title, artist)}</b>
          </span>
        )}
    </div>
  );
}

type TrackRowProps = {
  track: Track;
  selected: boolean;
  liked: boolean;
  reason?: string;
  badge?: string;
  onSelect: (track: Track, variant: Variant) => void;
  onLike: (trackId: string) => void;
  onDislike: (trackId: string) => void;
  onAdd: (track: Track, variant: Variant) => void;
  onRemove?: (trackId: string) => void;
};

function TrackRow({ track, selected, liked, reason, badge, onSelect, onLike, onDislike, onAdd, onRemove }: TrackRowProps) {
  const variant = track.variants[0];

  return (
    <article className={"track-row" + (selected ? " is-selected" : "")}>
      <button className="row-cover-button" onClick={() => onSelect(track, variant)} aria-label={"Выбрать " + track.title}>
        <CoverArt track={track} className="row-cover" />
      </button>
      <div className="row-info">
        <button className="row-title" onClick={() => onSelect(track, variant)}>{track.title}</button>
        <span>{track.artist}{badge ? "  " : ""}{badge && <i className="live-pill">{badge}</i>}</span>
        {reason && <small>{reason}</small>}
      </div>
      <span className="row-album">{track.album}</span>
      <span className="row-duration">{variant.duration}</span>
      <div className="row-actions">
        <button className={"subtle-icon" + (liked ? " is-liked" : "")} onClick={() => onLike(track.id)} aria-label={liked ? "Убрать из любимого" : "Нравится"}>
          <Heart size={16} fill={liked ? "currentColor" : "none"} />
        </button>
        <button className="subtle-icon dislike-action" onClick={() => onDislike(track.id)} aria-label="Не рекомендовать" title="Не моё">
          <ThumbsDown size={15} />
        </button>
        <button className="subtle-icon" onClick={() => onAdd(track, variant)} aria-label="Добавить в очередь" title="В очередь">
          <Plus size={17} />
        </button>
        {onRemove && (
          <button className="subtle-icon remove-from-list" onClick={() => onRemove(track.id)} aria-label="Удалить из плейлиста" title="Удалить">
            <Trash2 size={15} />
          </button>
        )}
      </div>
    </article>
  );
}

type TrackTileProps = {
  track: Track;
  subtitle?: string;
  onSelect: (track: Track, variant: Variant) => void;
  onAdd: (track: Track, variant: Variant) => void;
};

function TrackTile({ track, subtitle, onSelect, onAdd }: TrackTileProps) {
  return (
    <article className="track-tile">
      <div className="tile-art-wrap">
        <button className="tile-art-button" onClick={() => onSelect(track, track.variants[0])} aria-label={"Выбрать " + track.title}>
          <CoverArt track={track} className="tile-art" />
        </button>
        <button className="tile-add" onClick={() => onAdd(track, track.variants[0])} aria-label="Добавить в очередь">
          <Plus size={17} />
        </button>
      </div>
      <button className="tile-title" onClick={() => onSelect(track, track.variants[0])}>{track.title}</button>
      <span className="tile-subtitle">{subtitle ?? track.artist}</span>
    </article>
  );
}

function SectionHeading({ title, href, action = "Все" }: { title: string; href?: string; action?: string }) {
  return (
    <div className="section-heading">
      <h2>{title}</h2>
      {href && <a href={href}>{action}<ArrowRight size={15} /></a>}
    </div>
  );
}

type NavigationLinkProps = {
  href: string;
  label: string;
  icon: typeof Home;
  active: boolean;
};

function NavigationLink({ href, label, icon: Icon, active }: NavigationLinkProps) {
  return (
    <a className={"nav-link" + (active ? " active" : "")} href={href} aria-current={active ? "page" : undefined}>
      <Icon size={18} />
      <span>{label}</span>
    </a>
  );
}

type ProviderTrackRowProps = {
  track: FullTrackResult;
  active: boolean;
  onPlay: (track: FullTrackResult) => void;
};

function ProviderTrackRow({ track, active, onPlay }: ProviderTrackRowProps) {
  return (
    <article className={"provider-track-row" + (active ? " active" : "")}>
      <button className="provider-track-cover" onClick={() => onPlay(track)} aria-label={"Play " + track.title}>
        {track.artworkUrl ? <img src={track.artworkUrl} alt="" loading="lazy" onError={(event) => { event.currentTarget.style.display = "none"; }} /> : <AudioLines size={21} />}
        <span className="provider-cover-play"><Play size={14} fill="currentColor" /></span>
      </button>
      <div className="provider-track-copy">
        <button className="provider-track-title" onClick={() => onPlay(track)}>{track.title}</button>
        <span>{track.artist}{track.album ? " · " + track.album : ""}</span>
        {track.licenseName && (
          <small>{track.providerName} · {track.licenseName}</small>
        )}
      </div>
      <span className="provider-track-duration">{formatDuration(track.durationMs)}</span>
    </article>
  );
}

export default function App() {
  const [route, setRoute] = useState<Route>(() => readRoute());
  const [query, setQuery] = useState("");
  const [mood, setMood] = useState("");
  const [rotation, setRotation] = useState(0);
  const [selectedTrackId, setSelectedTrackId] = useState(tracks[0].id);
  const [selectedVariantId, setSelectedVariantId] = useState(tracks[0].variants[0].id);
  const [likedIds, setLikedIds] = useState<string[]>(() => readStorage("openmusic:liked", []));
  const [dislikedIds, setDislikedIds] = useState<string[]>(() => readStorage("openmusic:disliked", []));
  const [recentIds, setRecentIds] = useState<string[]>(() => readStorage("openmusic:recent", []));
  const [playlists, setPlaylists] = useState<Playlist[]>(() => readStorage("openmusic:playlists", []));
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [queueOpen, setQueueOpen] = useState(false);
  const [creatingPlaylist, setCreatingPlaylist] = useState(false);
  const [playlistName, setPlaylistName] = useState("");
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [providerResults, setProviderResults] = useState<ProviderSearchResult>({ tracks: [], failures: [] });
  const [providerSearchLoading, setProviderSearchLoading] = useState(false);
  const [artistProfileTracks, setArtistProfileTracks] = useState<FullTrackResult[]>([]);
  const [artistProfileLoading, setArtistProfileLoading] = useState(false);
  const [enabledCatalogSources, setEnabledCatalogSources] = useState<string[]>(() => readStorage("openmusic:catalog-enabled-sources:v2", DEFAULT_ENABLED_CATALOG_SOURCE_IDS));
  const [sourceCheckQuery, setSourceCheckQuery] = useState("Arctic Monkeys 505");
  const [sourceCheckRows, setSourceCheckRows] = useState<CatalogSourceDiagnostic[]>([]);
  const [sourceCheckBusy, setSourceCheckBusy] = useState(false);
  const [sourceCheckProgress, setSourceCheckProgress] = useState("");
  const [sourceCheckSummary, setSourceCheckSummary] = useState("");
  const [sourceCheckNotice, setSourceCheckNotice] = useState("");
  const [jamendoConfigVersion, setJamendoConfigVersion] = useState(0);
  const [profileName, setProfileName] = useState<string>(() => readStorage("openmusic:profile-name", "Гость"));
  const [releaseUpdate, setReleaseUpdate] = useState<ReleaseUpdate | null>(null);
  const [updateMenuOpen, setUpdateMenuOpen] = useState(false);
  const [youtubeKeyInput, setYoutubeKeyInput] = useState("");
  const [youtubeKeyConfigured, setYoutubeKeyConfigured] = useState(hasYouTubeApiKey());
  const [soundCloudTrack, setSoundCloudTrack] = useState<FullTrackResult | null>(null);
  const [catalogSiteTrack, setCatalogSiteTrack] = useState<FullTrackResult | null>(null);
  const catalogAggregatorRef = useRef(new CatalogAggregatorService());
  const popularityEngineRef = useRef(new PopularityEngine());
  const [importedCollections, setImportedCollections] = useState<ImportedCollection[]>(() => readStorage("openmusic:imported-collections", []));
  const [importedLocalPlays, setImportedLocalPlays] = useState<Record<string, number>>(() => readStorage("openmusic:imported-local-plays", {}));
  const [importFormat, setImportFormat] = useState("auto");
  const [importValue, setImportValue] = useState("");
  const [importFileName, setImportFileName] = useState("");
  const [importSourceUrl, setImportSourceUrl] = useState("");
  const [yandexTokenInput, setYandexTokenInput] = useState("");
  const [importBusy, setImportBusy] = useState(false);
  const [importFeedback, setImportFeedback] = useState("");
  const [resolvingImportedId, setResolvingImportedId] = useState("");
  const [openSubsonicName, setOpenSubsonicName] = useState("");
  const [openSubsonicUrl, setOpenSubsonicUrl] = useState("");
  const [openSubsonicKey, setOpenSubsonicKey] = useState("");
  const [openSubsonicBusy, setOpenSubsonicBusy] = useState(false);
  const [openSubsonicMessage, setOpenSubsonicMessage] = useState("");
  const [openSubsonicItems, setOpenSubsonicItems] = useState<OpenSubsonicSource[]>(() => getOpenSubsonicSources());
  const [directAudioItems, setDirectAudioItems] = useState<DirectAudioSource[]>(() => getDirectAudioSources());
  const [directTitle, setDirectTitle] = useState("");
  const [directArtist, setDirectArtist] = useState("");
  const [directUrl, setDirectUrl] = useState("");
  const [directSourcePage, setDirectSourcePage] = useState("");
  const [directSourceMessage, setDirectSourceMessage] = useState("");
  const [jamendoSettingsInput, setJamendoSettingsInput] = useState("");
  const [youtubeTrack, setYoutubeTrack] = useState<FullTrackResult | null>(null);
  /** Bumped on every embed start so re-playing the same track restarts it. */
  const [embedNonce, setEmbedNonce] = useState(0);
  const [nowPlayingOpen, setNowPlayingOpen] = useState(false);
  /** «Настроить Мою волну» drawer, plus the two filters it owns. */
  const [waveSettingsOpen, setWaveSettingsOpen] = useState(false);
  const [waveActivity, setWaveActivity] = useState<WaveActivity | null>(null);
  const [waveYears, setWaveYears] = useState<WaveYears>("any");
  /** What the listener pressed while the stream is still being resolved. */
  const [pendingTrack, setPendingTrack] = useState<{ id: string; title: string; artist: string; artworkUrl?: string } | null>(null);
  const [npCoverSize, setNpCoverSize] = useState<"s" | "m" | "l">("m");
  const [account, setAccount] = useState<Account | null>(() => readAccount());
  const [authBackend, setAuthBackend] = useState<string>(() => readBackend());
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [authMessage, setAuthMessage] = useState("");
  const [outputDevices, setOutputDevices] = useState<{ id: string; label: string }[]>([]);
  const [outputDeviceId, setOutputDeviceId] = useState("default");
  const embedHostRef = useRef<HTMLDivElement>(null);
  const embedBridgeRef = useRef<EmbedBridge | null>(null);
  /** What was played before, so the back button behaves like a real player. */
  const playbackHistoryRef = useRef<FullTrackResult[]>([]);
  const advanceRef = useRef<() => void>(() => undefined);
  const autoPlayQueryRef = useRef<string | null>(null);
  const [currentFullTrack, setCurrentFullTrack] = useState<FullTrackResult | null>(null);
  const [streamStatus, setStreamStatus] = useState<"idle" | "connecting" | "playing" | "paused" | "error">("idle");
  const [streamMessage, setStreamMessage] = useState("");
  const [playbackTime, setPlaybackTime] = useState(0);
  const [playbackDuration, setPlaybackDuration] = useState(0);
  const [volumePercent, setVolumePercent] = useState<number>(() => {
    const saved = readStorage("openmusic:volume", 80);
    return Math.max(0, Math.min(100, Number(saved) || 0));
  });
  const equalizerRef = useRef<HTMLDivElement>(null);
  const trayRef = useRef<TrayIcon | null>(null);
  const audioUnlockedRef = useRef(false);
  const visualizerLevelsRef = useRef<number[]>(Array(7).fill(0));
  const streamStatusRef = useRef(streamStatus);
  const currentFullTrackRef = useRef(currentFullTrack);
  const lastTrayIconUpdateRef = useRef(0);
  const trayIconUpdateBusyRef = useRef(false);
  const [providerStartupMs, setProviderStartupMs] = useState<Record<string, number>>(
    () => readStorage("openmusic:provider-startup-ms", {}),
  );
  const [chartRevision, setChartRevision] = useState(0);
  const [chartSnapshot, setChartSnapshot] = useState<FanChartSnapshot>(() => loadLocalFanChart());
  const [waveMode, setWaveMode] = useState<WaveMode>(() => readStorage<WaveMode>("openmusic:wave-mode", "for-you"));
  const [radioEvents, setRadioEvents] = useState<ListeningEvent[]>(() => readStorage("openmusic:radio-events", []));
  const [liveTracks, setLiveTracks] = useState<LiveRadioTrack[]>(() => getCachedLiveRadioTracks());
  const [radioSeedId, setRadioSeedId] = useState<string>(tracks[0].id);
  const [country, setCountry] = useState<CountryInfo>(() => getSavedCountry() ?? { code: "us", name: countryName("us"), source: "fallback" });
  const [worldChart, setWorldChart] = useState<ChartEntry[]>(() => getCachedChartFeed("world", getSavedCountry()?.code ?? "us")?.tracks ?? []);
  const [localChart, setLocalChart] = useState<ChartEntry[]>([]);
  const [chartScope, setChartScope] = useState<"world" | "local">("world");
  const [chartGenre, setChartGenre] = useState("");
  const [chartFeed, setChartFeed] = useState<ChartEntry[]>([]);
  const [chartFeedLoading, setChartFeedLoading] = useState(false);
  const [openMusicChart, setOpenMusicChart] = useState(false);
  const wavePlayRef = useRef(false);
  const waveRunRef = useRef(0);
  const playbackWatchRef = useRef<{ trackId: string; startedAt: number; maxSeconds: number; recorded: boolean } | null>(null);

  useEffect(() => {
    const syncRoute = () => setRoute(readRoute());
    window.addEventListener("hashchange", syncRoute);

    if (!window.location.hash) {
      window.location.hash = "#/discover";
    } else {
      syncRoute();
    }

    return () => window.removeEventListener("hashchange", syncRoute);
  }, []);

  useEffect(() => writeStorage("openmusic:liked", likedIds), [likedIds]);
  useEffect(() => writeStorage("openmusic:disliked", dislikedIds), [dislikedIds]);

  useEffect(() => {
    if (!waveSettingsOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setWaveSettingsOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [waveSettingsOpen]);
  useEffect(() => writeStorage("openmusic:recent", recentIds), [recentIds]);
  useEffect(() => writeStorage("openmusic:playlists", playlists), [playlists]);
  useEffect(() => writeStorage("openmusic:profile-name", profileName.trim() || "Гость"), [profileName]);
  useEffect(() => writeStorage("openmusic:catalog-enabled-sources:v2", enabledCatalogSources), [enabledCatalogSources]);
  useEffect(() => writeStorage("openmusic:volume", volumePercent), [volumePercent]);
  useEffect(() => writeStorage("openmusic:imported-collections", importedCollections), [importedCollections]);
  useEffect(() => writeStorage("openmusic:radio-events", radioEvents), [radioEvents]);
  useEffect(() => writeStorage("openmusic:wave-mode", waveMode), [waveMode]);

  // `#/wave` is no longer a separate page: it opens the home wave block.
  useEffect(() => {
    if (route.page !== "wave") return;
    const jump = () => {
      const target = document.getElementById("wave");
      if (target && typeof target.scrollIntoView === "function") {
        target.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    };
    const timer = window.setTimeout(jump, 120);
    return () => window.clearTimeout(timer);
  }, [route.page, route.page === "wave"]);

  // Country drives the local chart shelf: saved override, then IP geo, then locale.
  useEffect(() => {
    let active = true;
    void detectCountry().then((detected) => {
      if (active) setCountry(detected);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (route.page !== "wave" && route.page !== "discover" && route.page !== "charts") return;
    void fetchLiveRadioTracks().then((loaded) => {
      if (loaded.length) setLiveTracks(loaded);
    });
  }, [route.page]);

  // Home shelves: world and local charts, refreshed when the country resolves.
  useEffect(() => {
    let active = true;
    const cached = getCachedChartFeed("world", country.code);
    if (cached?.tracks.length) setWorldChart(cached.tracks);
    void fetchChartFeed({ scope: "world", country: country.code, limit: 24 }).then((feed) => {
      if (active && feed.tracks.length) setWorldChart(feed.tracks);
    });
    return () => {
      active = false;
    };
  }, [country.code]);

  useEffect(() => {
    let active = true;
    const cached = getCachedChartFeed("local", country.code);
    if (cached?.tracks.length) setLocalChart(cached.tracks);
    void fetchChartFeed({ scope: "local", country: country.code, limit: 24 }).then((feed) => {
      if (active && feed.tracks.length) setLocalChart(feed.tracks);
    });
    return () => {
      active = false;
    };
  }, [country.code]);

  // Charts tab feed follows its own scope / genre selection.
  useEffect(() => {
    if (route.page !== "charts" || openMusicChart) return;
    let active = true;
    setChartFeedLoading(true);
    const cached = getCachedChartFeed(chartScope, country.code, chartGenre, 40);
    if (cached?.tracks.length) setChartFeed(cached.tracks);
    void fetchChartFeed({ scope: chartScope, country: country.code, genre: chartGenre, limit: 40 })
      .then((feed) => {
        if (active) setChartFeed(feed.tracks);
      })
      .finally(() => {
        if (active) setChartFeedLoading(false);
      });
    return () => {
      active = false;
    };
  }, [route.page, chartScope, chartGenre, country.code, openMusicChart]);
  useEffect(() => { streamStatusRef.current = streamStatus; }, [streamStatus]);
  useEffect(() => { advanceRef.current = () => { advanceToNext(); }; });

  useEffect(() => {
    if (!nowPlayingOpen) return;
    let active = true;
    void navigator.mediaDevices?.enumerateDevices()
      .then((devices) => {
        if (!active) return;
        setOutputDevices(
          devices
            .filter((device) => device.kind === "audiooutput")
            .map((device, index) => ({ id: device.deviceId, label: device.label || "Аудиовыход " + (index + 1) })),
        );
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, [nowPlayingOpen]);

  useEffect(() => {
    if (!nowPlayingOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setNowPlayingOpen(false);
      if (event.key === " " && event.target === document.body) {
        event.preventDefault();
        togglePlayback();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });
  useEffect(() => { currentFullTrackRef.current = currentFullTrack; }, [currentFullTrack]);
  useEffect(() => {
    if (audioRef.current) audioRef.current.volume = volumePercent / 100;
    // The embed has its own mixer; keep it on the same slider as local audio.
    embedBridgeRef.current?.setVolume(volumePercent);
  }, [volumePercent]);

  /**
   * The YouTube / SoundCloud players live off-screen behind this bridge, so the
   * bottom dock is the only player in the app: it owns play, pause, seek,
   * volume and the end-of-track hand-off for every source.
   */
  useEffect(() => {
    const host = embedHostRef.current;
    if (!host) return;
    const bridge = new EmbedBridge({
      onTick: (tick) => {
        setPlaybackTime(tick.time);
        if (Number.isFinite(tick.duration) && tick.duration > 0) setPlaybackDuration(tick.duration);
        setStreamStatus(tick.playing ? "playing" : "paused");
      },
      onEnded: () => advanceRef.current(),
      onError: (message) => {
        setStreamStatus("error");
        setStreamMessage(message);
      },
    });
    bridge.attach(host);
    bridge.setVolume(volumePercent);
    embedBridgeRef.current = bridge;
    return () => {
      embedBridgeRef.current = null;
      bridge.detach();
    };
    // Mount once: the handlers read the latest state through refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const bridge = embedBridgeRef.current;
    if (!bridge) return;

    if (youtubeTrack?.youtubeVideoId) {
      setStreamStatus("connecting");
      setStreamMessage("");
      void bridge.loadYouTube(youtubeTrack.youtubeVideoId)
        .then(() => setStreamStatus("playing"))
        .catch(() => {
          setStreamStatus("error");
          setStreamMessage("YouTube не запустился — пробуем другой источник");
        });
      return;
    }

    if (soundCloudTrack) {
      setStreamStatus("connecting");
      setStreamMessage("");
      void bridge.loadSoundCloud(soundCloudTrack.sourceUrl)
        .then(() => setStreamStatus("playing"))
        .catch(() => {
          setStreamStatus("error");
          setStreamMessage("SoundCloud не запустился");
        });
      return;
    }

    bridge.pause();
  }, [youtubeTrack, soundCloudTrack, embedNonce]);

  /** Every track that starts playing is remembered for the back button. */
  useEffect(() => {
    const track = currentFullTrack;
    if (!track) return;
    const history = playbackHistoryRef.current;
    const last = history[history.length - 1];
    if (last && last.id === track.id && last.streamUrl === track.streamUrl) return;
    history.push(track);
    if (history.length > 40) history.shift();
  }, [currentFullTrack]);

  /**
   * Browsers only allow audio playback that starts inside a user gesture. The
   * real play() call happens after an async provider search, so it is outside
   * that gesture and Chrome/WebView2 rejects it — the player stays silent and
   * looks broken. Playing a silent sample once during the first interaction
   * unlocks the element for the rest of the session.
   */
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const unlock = () => {
      if (audioUnlockedRef.current) return;
      if (audio.getAttribute("src")) {
        audioUnlockedRef.current = true;
        return;
      }
      audioUnlockedRef.current = true;
      const previousVolume = audio.volume;
      audio.volume = 0;
      audio.src = SILENT_AUDIO_DATA_URI;
      audio.play()
        .then(() => {
          audio.pause();
          audio.currentTime = 0;
        })
        .catch(() => undefined)
        .finally(() => {
          audio.removeAttribute("src");
          audio.load();
          audio.volume = previousVolume;
        });
    };

    window.addEventListener("pointerdown", unlock, { passive: true });
    window.addEventListener("keydown", unlock);
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  useEffect(() => {
    if (!isTauri() || !/Windows/i.test(navigator.userAgent)) return;
    let active = true;

    const checkForReleaseUpdate = async () => {
      try {
        const installedVersion = await getVersion();
        const response = await fetch("https://api.github.com/repos/zmlsaggg/Openmusic/releases/latest", {
          headers: { Accept: "application/vnd.github+json" },
          cache: "no-store",
        });
        if (!response.ok) throw new Error("GitHub release check failed: " + response.status);
        const release = await response.json() as {
          tag_name?: string;
          html_url?: string;
          draft?: boolean;
          prerelease?: boolean;
          body?: string;
          assets?: Array<{ name?: string; browser_download_url?: string }>;
        };
        const tag = release.tag_name ?? "";
        if (!active || !tag || release.draft || release.prerelease || !isNewerVersion(tag, installedVersion)) {
          if (active) setReleaseUpdate(null);
          return;
        }
        if (readStorage("openmusic:dismissed-update", "") === tag) return;
        const installer = release.assets?.find((asset) => /\.exe$/i.test(asset.name ?? "") && Boolean(asset.browser_download_url));
        if (active) {
          setReleaseUpdate({
            tag,
            version: tag.replace(/^v/i, ""),
            releaseUrl: release.html_url ?? "https://github.com/zmlsaggg/Openmusic/releases/latest",
            installerUrl: installer?.browser_download_url ?? null,
            notes: (release.body ?? "").slice(0, 360),
          });
        }
      } catch {
        // Update checks are best-effort and must never interrupt playback.
      }
    };

    void checkForReleaseUpdate();
    const timer = window.setInterval(() => { void checkForReleaseUpdate(); }, 6 * 60 * 60 * 1000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    if (!isTauri() || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) return;
    let active = true;
    void TrayIcon.getById("openmusic-tray")
      .then((tray) => { if (active) trayRef.current = tray; })
      .catch(() => undefined);
    return () => {
      active = false;
      trayRef.current = null;
    };
  }, []);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    // Playback never goes through a Web Audio graph. Routing a cross-origin
    // stream through MediaElementAudioSourceNode silences it unless the CDN
    // sends CORS headers, and a suspended AudioContext plays nothing at all.
    // The visualizer is therefore derived from the playback state instead.
    const timer = window.setInterval(() => {
      const currentTrack = currentFullTrackRef.current;
      const activePlayback = streamStatusRef.current === "playing";
      const isNativeAudioPlaying = !audio.paused && !audio.ended && (!currentTrack?.playbackKind || currentTrack.playbackKind === "audio");
      let targets = Array(7).fill(0) as number[];

      if (isNativeAudioPlaying) {
        // Deterministic pseudo-spectrum driven by the real playback position:
        // lively, cheap, and it never touches the audio path.
        const position = audio.currentTime;
        targets = targets.map((_, band) => {
          const weight = 0.28 + ((band + 1) / 7) * 0.34;
          const wave = Math.sin(position * (2.4 + band * 0.37) + band * 1.15);
          const shimmer = Math.sin(position * (6.1 + band * 0.9) + band * 2.4) * 0.35;
          return Math.max(0.05, Math.min(1, Math.abs(wave + shimmer) * weight + 0.12));
        });
      } else if (activePlayback && currentTrack && currentTrack.playbackKind && currentTrack.playbackKind !== "audio") {
        // External iframe players do not expose their audio samples; show a playback-state animation instead.
        const time = performance.now() / 260;
        targets = targets.map((_, index) => 0.12 + Math.abs(Math.sin(time + index * 0.82)) * 0.56);
      }

      const previous = visualizerLevelsRef.current;
      const next = targets.map((target, index) => {
        const old = previous[index] ?? 0;
        return target > old ? old * 0.3 + target * 0.7 : old * 0.76 + target * 0.24;
      });
      visualizerLevelsRef.current = next;
      const bars = equalizerRef.current?.children;
      if (bars) {
        for (let index = 0; index < bars.length && index < next.length; index += 1) {
          (bars[index] as HTMLElement).style.height = Math.max(3, Math.round(next[index] * 20)) + "px";
        }
      }

      const now = performance.now();
      if (trayRef.current && now - lastTrayIconUpdateRef.current >= 150 && !trayIconUpdateBusyRef.current) {
        trayIconUpdateBusyRef.current = true;
        lastTrayIconUpdateRef.current = now;
        void (async () => {
          let icon: Image | null = null;
          try {
            icon = await Image.new(createEqualizerIcon(next), 32, 32);
            await trayRef.current?.setIcon(icon);
          } catch {
            // Tray icon refresh is optional; the player and audio continue normally.
          } finally {
            if (icon) await icon.close().catch(() => undefined);
            trayIconUpdateBusyRef.current = false;
          }
        })();
      }
    }, 80);

    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => writeStorage("openmusic:imported-local-plays", importedLocalPlays), [importedLocalPlays]);

  useEffect(() => {
    let active = true;
    void loadMonthlyFanChart(getChartMonthKey()).then((snapshot) => {
      if (active) setChartSnapshot(snapshot);
    });
    return () => { active = false; };
  }, [chartRevision, route.page]);

  const selectedArtistName = route.page === "artist" ? route.artistName ?? "" : "";
  const importedCatalogTracks = useMemo(() => {
    const merged = new Map<string, ImportedTrack>();
    for (const collection of importedCollections) {
      for (const track of collection.tracks) {
        const key = track.artist.trim().toLocaleLowerCase() + "::" + track.title.trim().toLocaleLowerCase();
        const existing = merged.get(key);
        if (!existing) {
          merged.set(key, track);
        } else {
          const sources = [...existing.sources];
          for (const source of track.sources) {
            if (!sources.some((item) => item.id === source.id && item.platform === source.platform)) sources.push(source);
          }
          merged.set(key, { ...existing, sources });
        }
      }
    }
    return [...merged.values()];
  }, [importedCollections]);
  const rankedImportedTracks = useMemo(
    () => popularityEngineRef.current.rank(importedCatalogTracks, importedLocalPlays),
    [importedCatalogTracks, importedLocalPlays],
  );
  const importedArtists = useMemo(
    () => popularityEngineRef.current.artists(importedCatalogTracks, importedLocalPlays),
    [importedCatalogTracks, importedLocalPlays],
  );
  const selectedImportedArtist = importedArtists.find(
    (artist) => artist.name.toLocaleLowerCase() === selectedArtistName.toLocaleLowerCase(),
  );
  const displayProviderTracks = useMemo(() => {
    const unique = new Map<string, FullTrackResult>();
    const quality = (track: FullTrackResult) =>
      (track.playbackKind === "audio" ? 4 : track.playbackKind === "youtube" || track.playbackKind === "soundcloud" ? 3 : 2) +
      (track.durationMs > 0 ? 0.1 : 0) +
      (track.licenseName ? 0.02 : 0);
    for (const track of providerResults.tracks) {
      const key = track.artist.normalize("NFKC").toLocaleLowerCase().replace(/\s+/g, " ").trim() +
        "::" + track.title.normalize("NFKC").toLocaleLowerCase().replace(/\s+/g, " ").trim();
      const previous = unique.get(key);
      if (!previous || quality(track) > quality(previous)) unique.set(key, track);
    }
    return [...unique.values()];
  }, [providerResults.tracks]);

  const searchArtists = useMemo(() => {
    const grouped = new Map<string, { name: string; artworkUrl?: string; trackCount: number }>();
    for (const track of displayProviderTracks) {
      const name = track.artist.trim();
      if (!name) continue;
      const key = name.toLocaleLowerCase();
      const existing = grouped.get(key);
      if (existing) {
        existing.trackCount += 1;
        if (!existing.artworkUrl && track.artworkUrl) existing.artworkUrl = track.artworkUrl;
      } else {
        grouped.set(key, { name, artworkUrl: track.artworkUrl, trackCount: 1 });
      }
    }
    return [...grouped.values()].map((artist) => ({
      ...artist,
      totalPopularity: importedArtists.find((item) => item.name.toLocaleLowerCase() === artist.name.toLocaleLowerCase())?.totalPopularity
        ?? artist.trackCount,
    })).sort((first, second) =>
      second.totalPopularity - first.totalPopularity || second.trackCount - first.trackCount
    );
  }, [displayProviderTracks, importedArtists]);

  const selectedSearchArtistTracks = useMemo(() => {
    const sourceTracks = artistProfileTracks.length ? artistProfileTracks : displayProviderTracks;
    const artist = selectedArtistName.trim().toLocaleLowerCase();
    return sourceTracks.filter((track) => track.artist.trim().toLocaleLowerCase() === artist);
  }, [artistProfileTracks, displayProviderTracks, selectedArtistName]);

  const currentPlaylist = playlists.find((playlist) => playlist.id === route.playlistId);
  const page: Page = route.page === "playlist" && !currentPlaylist ? "playlists" : route.page;
  const activePage = page === "playlist" ? "playlists" : page;

  useEffect(() => {
    if (page !== "artist" || selectedImportedArtist || !selectedArtistName.trim()) {
      setArtistProfileTracks([]);
      setArtistProfileLoading(false);
      return;
    }

    const controller = new AbortController();
    setArtistProfileTracks([]);
    setArtistProfileLoading(true);
    const providerPromise = searchFullTrackSources(selectedArtistName, controller.signal);
    const catalogPromise = searchCatalogNetwork(
      selectedArtistName,
      catalogAggregatorRef.current,
      controller.signal,
      enabledCatalogSources,
    );

    Promise.allSettled([providerPromise, catalogPromise]).then(([providerResult, catalogResult]) => {
      if (controller.signal.aborted) return;
      const tracks = [
        ...(providerResult.status === "fulfilled" ? providerResult.value.tracks : []),
        ...(catalogResult.status === "fulfilled" ? catalogResult.value.tracks : []),
      ];
      const unique = new Map<string, FullTrackResult>();
      for (const track of tracks) {
        const key = track.artist.normalize("NFKC").toLocaleLowerCase().replace(/\s+/g, " ").trim() +
          "::" + track.title.normalize("NFKC").toLocaleLowerCase().replace(/\s+/g, " ").trim();
        if (!unique.has(key)) unique.set(key, track);
      }
      setArtistProfileTracks([...unique.values()]);
    }).finally(() => {
      if (!controller.signal.aborted) setArtistProfileLoading(false);
    });

    return () => controller.abort();
  }, [page, selectedArtistName, selectedImportedArtist?.name, jamendoConfigVersion, enabledCatalogSources]);

  useEffect(() => {
    if (page !== "search") {
      setProviderSearchLoading(false);
      return;
    }
    if (query.trim().length < 2) {
      setProviderResults({ tracks: [], failures: [] });
      setProviderSearchLoading(false);
      return;
    }

    setProviderResults({ tracks: [], failures: [] });
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setProviderSearchLoading(true);
      const providerPromise = searchFullTrackSources(query, controller.signal);
      const catalogPromise = searchCatalogNetwork(
        query,
        catalogAggregatorRef.current,
        controller.signal,
        enabledCatalogSources,
      );

      providerPromise.then((providerResult) => {
        if (!controller.signal.aborted) setProviderResults(providerResult);
      }).catch(() => undefined);

      Promise.all([providerPromise, catalogPromise])
        .then(([providerResult, catalogResult]) => {
          const mergedResult: ProviderSearchResult = {
            tracks: [...providerResult.tracks, ...catalogResult.tracks],
            failures: [...providerResult.failures, ...catalogResult.failures],
          };
          if (controller.signal.aborted) return;
          setProviderResults(mergedResult);
          if (autoPlayQueryRef.current === query.trim()) {
            autoPlayQueryRef.current = null;
            const candidate = findBestTrackMatchForQuery(query, filterAutoPlayableResults(mergedResult.tracks));
            if (candidate) {
              void playFullTrack(candidate, mergedResult.tracks);
            } else {
              setCurrentFullTrack(null);
              setStreamStatus("error");
              setStreamMessage("Полная версия не найдена. Попробуй другое написание или источник.");
            }
          }
        })
        .catch((error: unknown) => {
          if (!controller.signal.aborted) {
            setProviderResults({
              tracks: [],
              failures: [{ providerId: "catalog-site", message: error instanceof Error ? error.message : "Ошибка поиска" }],
            });
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) setProviderSearchLoading(false);
        });
    }, 350);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, page, jamendoConfigVersion, enabledCatalogSources]);

  useEffect(() => writeStorage("openmusic:provider-startup-ms", providerStartupMs), [providerStartupMs]);

  const liveTrackById = useMemo(() => new Map(liveTracks.map((item) => [item.id, item])), [liveTracks]);

  const liveDemoTracks: Track[] = useMemo(() => liveTracks.map((item) => ({
    id: item.id,
    title: item.title ?? item.fullTrack.title,
    artist: item.artist,
    album: "",
    year: item.year ?? new Date().getFullYear(),
    artworkUrl: item.artworkUrl ?? item.fullTrack.artworkUrl ?? "",
    tags: item.tags,
    moods: item.moods,
    popularity: item.popularity,
    variants: [{
      id: item.id + ":full",
      name: "Trending · полная версия",
      provider: item.sourceLabel,
      format: "Full",
      duration: formatDuration(item.fullTrack.durationMs),
      access: "External",
    }],
  })), [liveTracks]);

  const chartEntries = useMemo(() => {
    const seen = new Set<string>();
    const merged: ChartEntry[] = [];
    for (const entry of [...worldChart, ...localChart]) {
      const key = (entry.artist + "::" + entry.title).toLocaleLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(entry);
    }
    return merged;
  }, [worldChart, localChart]);

  const chartTrackById = useMemo(() => {
    const map = new Map<string, ChartEntry>();
    for (const entry of chartEntries) {
      map.set("chart:" + entry.source + ":" + entry.id, entry);
    }
    return map;
  }, [chartEntries]);

  const chartTracks: Track[] = useMemo(() => chartEntries.map((entry) => {
    const id = "chart:" + entry.source + ":" + entry.id;
    const genres = entry.genres.map((genre) => genre.toLocaleLowerCase());
    return {
      id,
      title: entry.title,
      artist: entry.artist,
      album: entry.album ?? "",
      year: new Date().getFullYear(),
      artworkUrl: entry.artworkUrl ?? "",
      tags: genres,
      moods: genres.flatMap(chartGenreMoods),
      popularity: Math.max(20, Math.min(100, 100 - (entry.rank - 1) * 2)),
      variants: [{
        id: id + ":play",
        name: "Чарт №" + entry.rank,
        provider: entry.source === "apple" ? "Apple Music · чарт" : "Deezer · чарт",
        format: "Full",
        duration: entry.durationMs ? formatDuration(entry.durationMs) : "—",
        access: "External",
      }],
    };
  }), [chartEntries]);

  const chartTrackMap = useMemo(() => new Map(chartTracks.map((track) => [track.id, track])), [chartTracks]);

  /**
   * The wave pool is built from real, current music: public charts, live
   * trending uploads, and the demo catalogue only as a cold-start fallback or
   * for tracks the listener actually touched.
   */
  const waveCatalogue = useMemo(() => {
    const primary = [...chartTracks, ...liveDemoTracks];
    const touchedDemo = tracks.filter((track) => likedIds.includes(track.id) || recentIds.includes(track.id));
    const merged = primary.length >= 8 ? [...primary, ...touchedDemo] : [...primary, ...tracks];
    const seen = new Set<string>();
    return merged.filter((track) => {
      if (seen.has(track.id)) return false;
      seen.add(track.id);
      return true;
    });
  }, [chartTracks, liveDemoTracks, likedIds, recentIds]);
  const likedTracks = waveCatalogue.filter((track) => likedIds.includes(track.id));
  const recentTracks = recentIds.map((id) => waveCatalogue.find((track) => track.id === id)).filter((track): track is Track => Boolean(track));
  const playlistTrackIds = playlists.flatMap((playlist) => playlist.trackIds);
  const playlistTracks = (currentPlaylist?.trackIds ?? []).map((id) => waveCatalogue.find((track) => track.id === id)).filter((track): track is Track => Boolean(track));

  const selectedTrack = waveCatalogue.find((track) => track.id === selectedTrackId)
    ?? tracks.find((track) => track.id === selectedTrackId)
    ?? waveCatalogue[0]
    ?? tracks[0];
  const selectedVariant = selectedTrack.variants.find((variant) => variant.id === selectedVariantId) ?? selectedTrack.variants[0];

  /** Activity is a real filter: it contributes a preferred-mood list. */
  const activityMoods = useMemo(() => {
    const preset = WAVE_ACTIVITIES.find((item) => item.id === waveActivity);
    return preset ? preset.moods : [];
  }, [waveActivity]);

  const waveCandidates = useMemo(() => {
    const pool = waveCatalogue
      .filter((track) => {
        if (waveYears === "new") return (track.year ?? 0) >= 2020;
        if (waveYears === "classic") return Boolean(track.year) && (track.year ?? 0) <= 2015;
        return true;
      })
      .map((track) => ({
        id: track.id,
        title: track.title,
        artist: track.artist,
        album: track.album,
        tags: track.tags,
        moods: track.moods,
        popularity: track.popularity,
        year: track.year,
        artworkUrl: track.artworkUrl,
      }));
    // Never hand the wave an empty pool: a narrow year filter falls back instead.
    return pool.length ? pool : waveCatalogue.map((track) => ({
      id: track.id,
      title: track.title,
      artist: track.artist,
      album: track.album,
      tags: track.tags,
      moods: track.moods,
      popularity: track.popularity,
      year: track.year,
      artworkUrl: track.artworkUrl,
    }));
  }, [waveCatalogue, waveYears]);

  const waveSignals = useMemo(() => ({
    likedIds,
    recentIds,
    dislikedIds,
    playlistIds: playlistTrackIds,
    playCounts: importedLocalPlays,
    playlistMemberships: playlists.map((playlist) => playlist.trackIds),
    events: radioEvents,
  }), [likedIds, recentIds, dislikedIds, playlistTrackIds.join("|"), importedLocalPlays, playlists, radioEvents]);

  const recommendations = useMemo(() => {
    const seed = waveCatalogue.some((track) => track.id === radioSeedId)
      ? radioSeedId
      : recentIds.find((id) => waveCatalogue.some((track) => track.id === id))
        ?? waveCatalogue[0]?.id
        ?? selectedTrack.id;
    if (waveMode === "radio") {
      return buildRadioQueue(waveCandidates, waveSignals, {
        mood,
        limit: 18,
        rotation,
        seedTrackId: seed,
      });
    }
    return recommendTracks(waveCandidates, waveSignals, {
      mood,
      limit: 18,
      rotation,
      mode: "wave",
      waveMode,
      seedTrackId: seed,
      preferredMoods: activityMoods,
    });
  }, [waveCandidates, waveSignals, waveCatalogue, waveMode, radioSeedId, selectedTrack.id, mood, rotation, activityMoods]);

  const tasteTags = useMemo(
    () => getTasteTags(waveCandidates, waveSignals),
    [waveCandidates, waveSignals],
  );

  const importedWaveRecommendations = useMemo(() => {
    const importedPool = importedCatalogTracks.map((track) => ({
      id: track.id,
      artist: track.artist,
      album: track.album,
      localPlays: track.localPlays + (importedLocalPlays[track.id] ?? 0),
      tags: [] as string[],
      moods: [] as string[],
      popularity: Math.max(0, Math.min(100, track.totalPopularity)),
      importedTrack: track,
    }));
    return recommendTracks(
      importedPool,
      { ...waveSignals, playCounts: importedLocalPlays },
      { limit: 8, rotation, mode: "wave" },
    ).map((item) => item.track.importedTrack);
  }, [importedCatalogTracks, importedLocalPlays, waveSignals, rotation]);

  const filteredTracks = useMemo(() => {
    const term = query.trim().toLocaleLowerCase();
    if (!term) return tracks;
    return tracks.filter((track) =>
      [track.title, track.artist, track.album, ...track.tags, ...track.variants.map((variant) => variant.name)]
        .join(" ")
        .toLocaleLowerCase()
        .includes(term),
    );
  }, [query]);

  function recordProviderStartup(providerId: string, elapsedMs: number) {
    if (providerId === "audius") return;
    setProviderStartupMs((current) => {
      const previous = current[providerId];
      const nextValue = previous ? previous * 0.7 + elapsedMs * 0.3 : elapsedMs;
      return { ...current, [providerId]: Math.round(nextValue) };
    });
  }

  function recordChartView(track: { title: string; artist: string; artworkUrl?: string }) {
    void recordFanChartEvent(track, "view").finally(() => setChartRevision((value) => value + 1));
  }

  function toggleChartEntryLike(entry: FanChartEntry) {
    const nextLiked = !entry.likedByViewer;
    void recordFanChartEvent(entry, nextLiked ? "like" : "unlike").finally(() => setChartRevision((value) => value + 1));
    const matchingDemo = tracks.find((track) =>
      track.title.toLocaleLowerCase() === entry.title.toLocaleLowerCase() &&
      track.artist.toLocaleLowerCase() === entry.artist.toLocaleLowerCase(),
    );
    const matchingImported = importedCatalogTracks.find((track) =>
      track.title.toLocaleLowerCase() === entry.title.toLocaleLowerCase() &&
      track.artist.toLocaleLowerCase() === entry.artist.toLocaleLowerCase(),
    );
    const ids = [matchingDemo?.id, matchingImported?.id].filter((id): id is string => Boolean(id));
    setLikedIds((items) => nextLiked
      ? [...new Set([...ids, ...items])]
      : items.filter((id) => !ids.includes(id)));
  }

  function toggleImportedTrackLike(track: ImportedTrack) {
    const shouldLike = !likedIds.includes(track.id);
    setLikedIds((items) => shouldLike
      ? [track.id, ...items.filter((id) => id !== track.id)]
      : items.filter((id) => id !== track.id));
    void recordFanChartEvent(track, shouldLike ? "like" : "unlike").finally(() => setChartRevision((value) => value + 1));
  }

  function playChartEntry(entry: FanChartEntry) {
    const queryText = entry.artist + " " + entry.title;
    autoPlayQueryRef.current = queryText;
    setQuery(queryText);
    window.location.hash = "#/search";
  }

  /** Returns true when playback actually started (used by the wave to skip). */
  async function playFullTrack(
    track: FullTrackResult,
    availableResults: FullTrackResult[] = providerResults.tracks,
    excludedProviders: MusicSourceId[] = [],
  ): Promise<boolean> {
    if (track.playbackKind === "youtube" && track.youtubeVideoId) {
      audioRef.current?.pause();
      setSoundCloudTrack(null);
      setCurrentFullTrack(track);
      setYoutubeTrack(track);
      setEmbedNonce((value) => value + 1);
      setSoundCloudTrack(null);
      setCatalogSiteTrack(null);
      setPlaybackTime(0);
      setPlaybackDuration(track.durationMs / 1000);
      setStreamStatus("connecting");
      setStreamMessage("YouTube · звук идёт в плеер OpenMusic");
      recordChartView(track);
      return true;
    }

    if (track.playbackKind === "site") {
      // The catalogue only offered a page. Resolve the same song into a
      // full-length stream that our own player can run; the page stays as the
      // last resort and is shown only when nothing playable exists.
      const catalogueLabel = track.providerName;
      setPendingTrack({ id: track.id, title: track.title, artist: track.artist, artworkUrl: track.artworkUrl });
      audioRef.current?.pause();
      setYoutubeTrack(null);
      setSoundCloudTrack(null);
      setCatalogSiteTrack(null);
      setStreamStatus("connecting");
      setStreamMessage("Ищем воспроизводимую версию: " + track.title);

      const resolution = await resolvePlayableSource(track.artist, track.title, {
        aggregator: catalogAggregatorRef.current,
        catalogSourceIds: enabledCatalogSources,
      });
      if (resolution.track) {
        setPendingTrack(null);
        const pool = resolution.results?.tracks ?? [resolution.track];
        if (resolution.results) setProviderResults(resolution.results);
        const started = await playFullTrack(resolution.track, pool, excludedProviders);
        if (started) setStreamMessage(resolution.track.providerName + " · из каталога " + catalogueLabel);
        return started;
      }

      setPendingTrack(null);
      setCatalogSiteTrack(track);
      setCurrentFullTrack(track);
      setPlaybackTime(0);
      setPlaybackDuration(track.durationMs / 1000);
      setStreamStatus("error");
      setStreamMessage("Полного потока нет ни в каталогах, ни у провайдеров — открой страницу трека.");
      recordChartView(track);
      return false;
    }

    if (track.playbackKind === "soundcloud") {
      audioRef.current?.pause();
      setYoutubeTrack(null);
      setCatalogSiteTrack(null);
      setSoundCloudTrack(track);
      setEmbedNonce((value) => value + 1);
      setCurrentFullTrack(track);
      setPlaybackTime(0);
      setPlaybackDuration(track.durationMs / 1000);
      setStreamStatus("connecting");
      setStreamMessage("SoundCloud · звук идёт в плеер OpenMusic");
      recordChartView(track);
      return true;
    }

    setYoutubeTrack(null);
    setSoundCloudTrack(null);
    setCatalogSiteTrack(null);
    const candidates = getEquivalentFullTrackCandidates(track, availableResults)
      .filter((candidate) => !excludedProviders.includes(candidate.providerId));
    const fallbacks = candidates.slice(1).sort((first, second) => {
      const firstLatency = providerStartupMs[first.providerId] ?? 10000;
      const secondLatency = providerStartupMs[second.providerId] ?? 10000;
      return firstLatency - secondLatency;
    });
    const ordered = [track, ...fallbacks];
    let lastError = "Источник не ответил";

    setCurrentFullTrack(track);
    setPlaybackTime(0);
    setPlaybackDuration(track.durationMs / 1000);

    for (let index = 0; index < ordered.length; index += 1) {
      const candidate = ordered[index];
      const audio = audioRef.current;
      if (!audio) {
        lastError = "Аудиоплеер не инициализирован";
        break;
      }

      setCurrentFullTrack(candidate);
      audio.volume = volumePercent / 100;
      setStreamStatus("connecting");
      setStreamMessage(index === 0 ? "Подключаем " + candidate.providerName : "Резервный источник: " + candidate.providerName);
      const startedAt = performance.now();

      try {
        await new Promise<void>((resolve, reject) => {
          let settled = false;
          const timeout = window.setTimeout(() => finish(new Error("Тайм-аут подключения")), 12000);

          const cleanup = () => {
            window.clearTimeout(timeout);
            audio.removeEventListener("playing", onPlaying);
            audio.removeEventListener("error", onError);
          };

          const finish = (error?: Error) => {
            if (settled) return;
            settled = true;
            cleanup();
            if (error) reject(error);
            else resolve();
          };

          const onPlaying = () => finish();
          const onError = () => finish(new Error("Полный поток не открылся"));

          audio.pause();
          audio.addEventListener("playing", onPlaying);
          audio.addEventListener("error", onError);
          audio.src = candidate.streamUrl;
          audio.load();
          audio.play().catch((error: unknown) => {
            const name = error instanceof DOMException ? error.name : "";
            if (name === "AbortError") {
              // A newer source superseded this play() call. Not a failure: just
              // start again once the new element state has settled.
              window.setTimeout(() => {
                if (settled) return;
                audio.play().catch((retry: unknown) => {
                  const retryName = retry instanceof DOMException ? retry.name : "";
                  if (retryName === "NotAllowedError") {
                    audio.muted = true;
                    audio.play().then(() => {
                      audio.muted = false;
                      audio.volume = volumePercent / 100;
                    }).catch(() => {
                      audio.muted = false;
                      finish(new Error("Браузер не разрешил воспроизведение"));
                    });
                    return;
                  }
                  if (retryName === "AbortError") return;
                  finish(retry instanceof Error ? retry : new Error("Не удалось запустить воспроизведение"));
                });
              }, 140);
              return;
            }
            if (name !== "NotAllowedError") {
              finish(error instanceof Error ? error : new Error("Браузер не разрешил воспроизведение"));
              return;
            }
            // Autoplay policy rejected the programmatic play. Muted playback is
            // always allowed, so start muted and unmute as soon as it runs.
            audio.muted = true;
            audio.play().then(() => {
              audio.muted = false;
              audio.volume = volumePercent / 100;
            }).catch(() => {
              audio.muted = false;
              finish(new Error("Браузер не разрешил воспроизведение"));
            });
          });
        });

        if (candidate.playbackKind === "audio" || !candidate.playbackKind) markAudioPlayable(candidate.streamUrl);
        if (candidate.providerId !== "audius") {
          recordProviderStartup(candidate.providerId, performance.now() - startedAt);
        }
        setCurrentFullTrack(candidate);
        setPlaybackDuration(audio.duration || candidate.durationMs / 1000);
        setStreamStatus("playing");
        setStreamMessage(candidate.providerName + " · полный трек");
        recordChartView(candidate);
        return true;
      } catch (error) {
        const blockedByPolicy = error instanceof DOMException && error.name === "NotAllowedError";
        if ((candidate.playbackKind ?? "audio") === "audio" && !blockedByPolicy) markAudioDead(candidate.streamUrl);
        lastError = error instanceof Error ? error.message : "Не удалось открыть источник";
      }
    }

    setStreamStatus("error");
    setStreamMessage("Не удалось подключиться к источникам: " + lastError);
    return false;
  }

  /** Explicit listener choice: leave the wave and play exactly this result. */
  function playUserTrack(track: FullTrackResult, results?: FullTrackResult[]) {
    wavePlayRef.current = false;
    waveRunRef.current += 1;
    void playFullTrack(track, results);
  }

  /**
   * Turn the playback that just ended into a taste signal: a completed listen,
   * a long session on the track, or a skip. These events feed the wave.
   */
  function finalizePlaybackSignal() {
    const watch = playbackWatchRef.current;
    if (!watch || watch.recorded) return;
    watch.recorded = true;
    const listened = watch.maxSeconds;
    if (listened < 4) return;
    const duration = playbackDuration || 0;
    const ratio = duration > 0 ? Math.min(1, listened / duration) : 0;
    if (ratio >= 0.95) {
      recordListeningEvent(watch.trackId, "finish", 1);
      return;
    }
    if (listened >= 45 || ratio >= 0.6) {
      recordListeningEvent(watch.trackId, "dwell", ratio);
      return;
    }
    recordListeningEvent(watch.trackId, "skip", ratio);
  }

  function beginPlaybackWatch(trackId: string) {
    playbackWatchRef.current = { trackId, startedAt: Date.now(), maxSeconds: 0, recorded: false };
  }

  /**
   * Resolve a track that has no stream of its own. Providers and catalogues are
   * swept in parallel and the first verified stream wins, so a chart row or a
   * search hit plays from the same pipeline as the wave.
   */
  async function resolveFullTrack(artist: string, title: string): Promise<FullTrackResult | null> {
    try {
      const resolution = await resolvePlayableSource(artist, title, {
        aggregator: catalogAggregatorRef.current,
        catalogSourceIds: enabledCatalogSources,
      });
      if (resolution.results) setProviderResults(resolution.results);
      return resolution.track;
    } catch {
      return null;
    }
  }

  /**
   * Play a catalogue/recommendation track. Playback never navigates: the search
   * page keeps whatever the listener typed, and the wave stays on the wave.
   */
  async function selectDemoTrack(track: Track) {
    wavePlayRef.current = false;
    waveRunRef.current += 1;
    finalizePlaybackSignal();
    audioRef.current?.pause();
    setRadioSeedId(track.id);
    recordListeningEvent(track.id, "play");
    const live = liveTrackById.get(track.id);
    if (live) {
      setSelectedTrackId(track.id);
      setSelectedVariantId(track.variants[0].id);
      setRecentIds((items) => [track.id, ...items.filter((id) => id !== track.id)].slice(0, 40));
      void playFullTrack(live.fullTrack, [live.fullTrack]);
      return;
    }

    const chartEntry = chartTrackById.get(track.id);
    const artistName = chartEntry?.artist ?? track.artist;
    const titleName = chartEntry?.title ?? track.title;
    setSelectedTrackId(track.id);
    setSelectedVariantId(track.variants[0]?.id ?? "");
    setRecentIds((items) => [track.id, ...items.filter((id) => id !== track.id)].slice(0, 40));
    setYoutubeTrack(null);
    setSoundCloudTrack(null);
    setCatalogSiteTrack(null);
    setStreamStatus("connecting");
    setStreamMessage("Ищем полную версию: " + track.title);

    const resolved = await resolveFullTrack(artistName, titleName);
    if (resolved) {
      await playFullTrack(resolved, [resolved]);
      return;
    }

    setStreamStatus("error");
    setStreamMessage(
      "Полной записи не нашлось ни у провайдеров, ни в каталогах. Проверь источники в профиле или открой трек на странице каталога.",
    );
  }

  function addFullTrackToQueue(track: FullTrackResult) {
    setQueue((items) => {
      const duplicate = items.some((item) => item.sourceTrack && trackKey(item.sourceTrack) === trackKey(track));
      if (duplicate) return items;
      return [...items, {
        trackId: track.providerId + ":" + track.id,
        variantId: "full",
        sourceTrack: track,
      }];
    });
  }

  async function submitAuth(mode: "sign-in" | "sign-up") {
    setAuthBusy(true);
    setAuthMessage("");
    try {
      const result = mode === "sign-in"
        ? await signIn(authBackend, authEmail, authPassword)
        : await signUp(authBackend, authEmail, authPassword);
      if (result.ok) {
        setAccount(result.account);
        setProfileName(result.account.name);
        setAuthPassword("");
        setAuthMessage("Вошел как " + result.account.email);
      } else {
        setAuthMessage(result.error);
      }
    } finally {
      setAuthBusy(false);
    }
  }

  function leaveAccount() {
    signOut();
    setAccount(null);
    setAuthMessage("Аккаунт отключен, профиль остался локальным");
  }

  function configureJamendo(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (setJamendoClientId(jamendoSettingsInput)) {
      setJamendoConfigVersion((version) => version + 1);
      setJamendoSettingsInput("");
    }
  }

  /**
   * Ask every enabled catalogue for the same track and show what each one really
   * returned: a file in the markup, a track page that publishes one, cards
   * without audio, or a refusal. This is the only honest answer to "does it take
   * audio from my sources?".
   */
  async function runCatalogSourceCheck(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = sourceCheckQuery.trim();
    if (query.length < 2 || sourceCheckBusy) return;

    const targets = enabledCatalogSources.length ? enabledCatalogSources : DEFAULT_ENABLED_CATALOG_SOURCE_IDS;
    setSourceCheckBusy(true);
    setSourceCheckRows([]);
    setSourceCheckSummary("");
    setSourceCheckNotice("");
    setSourceCheckProgress("0 / " + targets.length);

    try {
      const rows = await diagnoseCatalogSources(query, catalogAggregatorRef.current, targets, {
        onProgress: (done, total) => setSourceCheckProgress(done + " / " + total),
      });
      setSourceCheckRows(rows);
      setSourceCheckSummary(summarizeDiagnostics(rows));
    } catch (error) {
      setSourceCheckNotice(error instanceof Error ? error.message : "Проверка не удалась.");
    } finally {
      setSourceCheckBusy(false);
      setSourceCheckProgress("");
    }
  }

  async function copySourceCheckReport() {
    const text = diagnosticsToText(sourceCheckQuery.trim(), sourceCheckRows);
    try {
      await navigator.clipboard.writeText(text);
      setSourceCheckNotice("Отчёт скопирован.");
    } catch {
      setSourceCheckNotice(text);
    }
  }

  function configureYouTube(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (setYouTubeApiKey(youtubeKeyInput)) {
      setYoutubeKeyConfigured(Boolean(youtubeKeyInput.trim()));
      setYoutubeKeyInput("");
      setJamendoConfigVersion((version) => version + 1);
    }
  }

  async function addOpenSubsonic(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setOpenSubsonicBusy(true);
    setOpenSubsonicMessage("Проверяем подключение...");
    try {
      await connectOpenSubsonicSource(openSubsonicName, openSubsonicUrl, openSubsonicKey);
      setOpenSubsonicItems(getOpenSubsonicSources());
      setOpenSubsonicName("");
      setOpenSubsonicUrl("");
      setOpenSubsonicKey("");
      setOpenSubsonicMessage("Сервер подключён. Ключ действует до закрытия приложения.");
      setJamendoConfigVersion((version) => version + 1);
    } catch (error) {
      setOpenSubsonicMessage(error instanceof Error ? error.message : "Не удалось подключить сервер");
    } finally {
      setOpenSubsonicBusy(false);
    }
  }

  function deleteOpenSubsonic(sourceId: string) {
    removeOpenSubsonicSource(sourceId);
    setOpenSubsonicItems(getOpenSubsonicSources());
    setJamendoConfigVersion((version) => version + 1);
  }

  function addCustomAudio(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      addDirectAudioSource({
        title: directTitle,
        artist: directArtist,
        url: directUrl,
        sourceUrl: directSourcePage || directUrl,
      });
      setDirectAudioItems(getDirectAudioSources());
      setDirectTitle("");
      setDirectArtist("");
      setDirectUrl("");
      setDirectSourcePage("");
      setDirectSourceMessage("Трек добавлен в личный каталог.");
      setJamendoConfigVersion((version) => version + 1);
    } catch (error) {
      setDirectSourceMessage(error instanceof Error ? error.message : "Не удалось добавить трек");
    }
  }

  function deleteCustomAudio(sourceId: string) {
    removeDirectAudioSource(sourceId);
    setDirectAudioItems(getDirectAudioSources());
    setJamendoConfigVersion((version) => version + 1);
  }

  async function handleImportFile(event: ChangeEvent<HTMLInputElement>) {
    const inputElement = event.currentTarget;
    const file = inputElement.files?.[0];
    if (!file) return;
    try {
      setImportValue(await file.text());
      setImportFileName(file.name);
      setImportFormat(/\.html?$/i.test(file.name) ? "universal-html" : "spotify-export");
      setImportFeedback("Файл загружен. Проверь источник и нажми «Перенести».");
    } catch {
      setImportFeedback("Не удалось прочитать выбранный файл.");
    }
    inputElement.value = "";
  }

  async function runCatalogImport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!importValue.trim()) {
      setImportFeedback("Добавь ссылку, JSON/CSV или HTML.");
      return;
    }

    setImportBusy(true);
    setImportFeedback("Читаю источник и проверяю доступность...");
    try {
      const htmlSource = ["universal-html", "mp3-archive-metadata", "artist-catalog-html"].includes(importFormat);
      const values = /^https?:\/\//i.test(importValue.trim()) && /\r?\n/.test(importValue.trim())
        ? importValue.split(/\r?\n/).map((value) => value.trim()).filter(Boolean)
        : [importValue.trim()];
      if (htmlSource && values.some((value) => /^https?:\/\//i.test(value))) {
        throw new Error("Браузер не может читать произвольные HTML-сайты без разрешения CORS. Сохрани страницу как HTML и загрузи файл; исходную ссылку добавь в поле URL страницы.");
      }

      const context = {
        youtubeApiKey: getYouTubeApiKey() || undefined,
        yandexToken: yandexTokenInput.trim() || undefined,
      };
      const inputs: SourceImportInput[] = values.map((value) => {
        const isUrl = /^https?:\/\//i.test(value);
        return {
          kind: htmlSource ? "html" : isUrl ? "url" : importFileName ? "file" : "text",
          value,
          fileName: importFileName || undefined,
          sourceUrl: importSourceUrl.trim() || undefined,
        };
      });
      const attempts = await Promise.allSettled(inputs.map((input) =>
        importFormat === "auto"
          ? catalogAggregatorRef.current.import(input, context)
          : catalogAggregatorRef.current.importFrom(importFormat, input, context),
      ));
      const collections = attempts
        .filter((result): result is PromiseFulfilledResult<ImportedCollection> => result.status === "fulfilled")
        .map((result) => result.value);
      const failures = attempts.filter((result): result is PromiseRejectedResult => result.status === "rejected");
      if (!collections.length) {
        const first = failures[0]?.reason;
        throw first instanceof Error ? first : new Error("Ни один источник не вернул треки.");
      }

      setImportedCollections((items) => [...collections.reverse(), ...items]);
      const trackCount = collections.reduce((sum, collection) => sum + collection.tracks.length, 0);
      const activeCount = collections.reduce(
        (sum, collection) => sum + collection.tracks.filter((track) => track.sources.some((source) => source.state === "active")).length,
        0,
      );
      setImportFeedback(
        "Импортировано " + trackCount + " треков из " + collections.length + " источников. " +
        activeCount + " треков имеют активный источник." +
        (failures.length ? " Не удалось импортировать: " + failures.length + "." : ""),
      );
      setImportValue("");
      setImportFileName("");
      setImportSourceUrl("");
    } catch (error) {
      setImportFeedback(error instanceof Error ? error.message : "Не удалось импортировать источник.");
    } finally {
      setImportBusy(false);
    }
  }

  function deleteImportedCollection(collectionId: string) {
    setImportedCollections((items) => items.filter((item) => item.id !== collectionId));
  }

  function countImportedPlay(trackId: string) {
    setImportedLocalPlays((items) => ({ ...items, [trackId]: (items[trackId] ?? 0) + 1 }));
    setRecentIds((items) => [trackId, ...items.filter((id) => id !== trackId)].slice(0, 80));
  }

  async function playImportedTrack(track: ImportedTrack) {
    wavePlayRef.current = false;
    waveRunRef.current += 1;
    recordListeningEvent(track.id, "play");
    setResolvingImportedId(track.id);
    setStreamStatus("connecting");
    setStreamMessage("Ищем доступную версию: " + track.title);
    try {
      const preferred = track.sources.find((source) => source.state === "active" && source.platform === "soundcloud" && source.embedUrl);
      const youtube = track.sources.find((source) => source.state === "active" && source.platform === "youtube" && source.embedUrl);
      const media = track.sources.find((source) => source.state === "active" && source.mediaUrl);

      if (preferred) {
        const fullTrack: FullTrackResult = {
          id: preferred.id,
          providerId: "soundcloud",
          providerName: "SoundCloud · официальный Widget",
          title: track.title,
          artist: track.artist,
          album: track.album,
          durationMs: track.durationMs ?? 0,
          artworkUrl: track.artworkUrl,
          sourceUrl: preferred.url,
          streamUrl: preferred.url,
          playbackKind: "soundcloud",
          tags: [],
          fullTrack: true,
        };
        await playFullTrack(fullTrack, []);
        countImportedPlay(track.id);
        return;
      }

      if (youtube) {
        const parsed = new URL(youtube.url);
        const videoId = parsed.searchParams.get("v") ?? (parsed.hostname === "youtu.be" ? parsed.pathname.slice(1) : "");
        if (videoId) {
          const fullTrack: FullTrackResult = {
            id: videoId,
            providerId: "youtube",
            providerName: "YouTube · официальный плеер",
            title: track.title,
            artist: track.artist,
            album: track.album,
            durationMs: track.durationMs ?? 0,
            artworkUrl: track.artworkUrl,
            sourceUrl: youtube.url,
            streamUrl: youtube.url,
            playbackKind: "youtube",
            youtubeVideoId: videoId,
            tags: [],
            fullTrack: true,
          };
          await playFullTrack(fullTrack, []);
          countImportedPlay(track.id);
          return;
        }
      }

      if (media?.mediaUrl) {
        const fullTrack: FullTrackResult = {
          id: media.id,
          providerId: "custom-url",
          providerName: media.label,
          title: track.title,
          artist: track.artist,
          album: track.album,
          durationMs: track.durationMs ?? 0,
          artworkUrl: track.artworkUrl,
          sourceUrl: media.url,
          streamUrl: media.mediaUrl,
          playbackKind: "audio",
          licenseUrl: media.licenseUrl,
          tags: [],
          fullTrack: true,
        };
        await playFullTrack(fullTrack, []);
        countImportedPlay(track.id);
        return;
      }

      const resolved = await resolveFullTrack(track.artist, track.title);
      if (resolved) {
        await playFullTrack(resolved, [resolved]);
        countImportedPlay(track.id);
      } else {
        const catalogPage = track.sources.find((source) =>
          source.platform === "mp3-archive" && /^https?:\/\//i.test(source.url),
        );
        if (catalogPage) {
          const sitePlayer: FullTrackResult = {
            id: catalogPage.id,
            providerId: "catalog-site",
            providerName: catalogPage.label + " · оригинальный плеер",
            title: track.title,
            artist: track.artist,
            album: track.album,
            durationMs: track.durationMs ?? 0,
            artworkUrl: track.artworkUrl,
            sourceUrl: catalogPage.url,
            streamUrl: catalogPage.url,
            playbackKind: "site",
            tags: [],
            fullTrack: true,
          };
          await playFullTrack(sitePlayer, []);
          countImportedPlay(track.id);
        } else {
          setStreamStatus("error");
          setStreamMessage("Не нашёл воспроизводимую версию. Открой оригинальную страницу источника из списка.");
        }
      }
    } catch (error) {
      setStreamStatus("error");
      setStreamMessage(error instanceof Error ? error.message : "Не удалось воспроизвести трек.");
    } finally {
      setResolvingImportedId("");
    }
  }

  /** Output routing only exists for a plain <audio> element, not for embeds. */
  const canSwitchOutput = typeof HTMLMediaElement !== "undefined" && "setSinkId" in HTMLMediaElement.prototype;

  function selectOutputDevice(deviceId: string) {
    setOutputDeviceId(deviceId);
    const audio = audioRef.current as (HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> }) | null;
    if (!audio?.setSinkId) return;
    void audio.setSinkId(deviceId === "default" ? "" : deviceId).catch(() => {
      setStreamMessage("Это устройство вывода недоступно");
    });
  }

  function cycleCoverSize() {
    setNpCoverSize((size) => (size === "m" ? "l" : size === "l" ? "s" : "m"));
  }

  /** True while YouTube or SoundCloud is the running source. */
  function embedIsActive(): boolean {
    return Boolean(youtubeTrack || soundCloudTrack) &&
      Boolean(embedBridgeRef.current) &&
      embedBridgeRef.current?.currentKind !== "none";
  }

  function togglePlayback() {
    const bridge = embedBridgeRef.current;

    if (embedIsActive() && bridge) {
      if (streamStatus === "playing") {
        bridge.pause();
        setStreamStatus("paused");
      } else {
        bridge.play();
        setStreamStatus("playing");
      }
      return;
    }

    const audio = audioRef.current;
    if (!audio || !currentFullTrack) return;

    if (audio.paused) {
      audio.play().then(() => setStreamStatus("playing")).catch(() => {
        setStreamStatus("error");
        setStreamMessage("Браузер не разрешил продолжить воспроизведение");
      });
    } else {
      audio.pause();
      setStreamStatus("paused");
    }
  }

  /** Jump inside whichever source is playing — local file or embed. */
  function seekPlayback(seconds: number) {
    const bridge = embedBridgeRef.current;
    if (embedIsActive() && bridge) {
      bridge.seek(seconds);
    } else if (audioRef.current) {
      audioRef.current.currentTime = seconds;
    }
    setPlaybackTime(Math.max(0, seconds));
  }

  /**
   * Back like in a real player: a short rewind restarts the track, a second
   * press goes to the track that was playing before it.
   */
  function playPreviousTrack() {
    if (playbackTime > 4) {
      seekPlayback(0);
      return;
    }

    const history = playbackHistoryRef.current;
    if (history.length > 1) {
      const current = history[history.length - 1];
      history.pop();
      const previous = history[history.length - 1];
      if (previous && previous.id !== current?.id) {
        wavePlayRef.current = false;
        void playFullTrack(previous, providerResults.tracks);
        return;
      }
    }

    seekPlayback(0);
  }

  /** Queue first, then the wave that is already running, then silence. */
  function advanceToNext(): boolean {
    if (queue.length) {
      const [head, ...rest] = queue;
      setQueue(rest);
      if (head.sourceTrack) {
        playUserTrack(head.sourceTrack);
        return true;
      }
      const track = tracks.find((entry) => entry.id === head.trackId);
      const variant = track?.variants.find((entry) => entry.id === head.variantId);
      if (track && variant) {
        selectTrack(track, variant);
        prefetchPlayableSource(track.artist, track.title, {
          aggregator: catalogAggregatorRef.current,
          catalogSourceIds: enabledCatalogSources,
        });
        return true;
      }
    }

    // A listener who started the wave keeps rolling with it.
    if (wavePlayRef.current && playNextWaveTrack()) return true;

    // Otherwise continue with the next playable result of the same search — one
    // entry per song, so a second source of the same track is not "the next track".
    const recentKeys = new Set(playbackHistoryRef.current.slice(-12).map(trackKey));
    const pool = uniqueBySong(providerResults.tracks)
      .filter((entry) => !recentKeys.has(trackKey(entry)) && !dislikedIds.includes(entry.id));
    if (currentFullTrack && pool.length > 1) {
      const index = pool.findIndex((entry) => entry.id === currentFullTrack.id);
      const next = pool[index + 1] ?? pool.find((entry) => entry.id !== currentFullTrack.id);
      if (next) {
        wavePlayRef.current = false;
        // Warm the two results after this one so "next" is instant again.
        for (const upcoming of pool.slice(index + 1, index + 3)) {
          prefetchPlayableSource(upcoming.artist, upcoming.title, {
            aggregator: catalogAggregatorRef.current,
            catalogSourceIds: enabledCatalogSources,
          });
        }
        void playFullTrack(next, pool);
        return true;
      }
    }

    if (playNextWaveTrack()) return true;

    setStreamStatus("paused");
    setStreamMessage("Дальше ничего нет");
    return false;
  }

  function selectTrack(track: Track, _variant: Variant) {
    const chartEntry = chartTrackById.get(track.id);
    if (chartEntry) {
      void playChartEntryTrack(chartEntry);
      return;
    }
    selectDemoTrack(track);
  }

  /**
   * Chart rows have no stream of their own. Resolve a full-length source through
   * the providers, which probe playability before returning. Previews are never
   * played: a 30-second demo is not the track the listener asked for.
   */
  async function playChartEntryTrack(entry: ChartEntry) {
    const trackId = "chart:" + entry.source + ":" + entry.id;
    wavePlayRef.current = false;
    waveRunRef.current += 1;
    finalizePlaybackSignal();
    audioRef.current?.pause();
    setSelectedTrackId(trackId);
    setSelectedVariantId(trackId + ":play");
    setRadioSeedId(trackId);
    setRecentIds((items) => [trackId, ...items.filter((id) => id !== trackId)].slice(0, 40));
    setYoutubeTrack(null);
    setSoundCloudTrack(null);
    setCatalogSiteTrack(null);
    recordListeningEvent(trackId, "play");
    setStreamStatus("connecting");
    setStreamMessage("Ищем полный поток: " + entry.title);
    beginPlaybackWatch(trackId);

    // Providers and catalogues are swept together; only a verified full-length
    // stream is auto-played, never a 30-second preview or a page to open.
    const resolved = await resolveFullTrack(entry.artist, entry.title);
    if (resolved) {
      await playFullTrack(resolved, [resolved]);
      return;
    }

    setStreamStatus("error");
    setStreamMessage(
      "Полной записи не нашлось: только предпросмотры или страницы сайтов. Открой трек в источнике из списка ниже.",
    );
  }

  /**
   * Wave playback works like a radio: a candidate is checked against the
   * providers *before* it reaches the player. If no full-length stream exists,
   * the wave silently moves to the next track, so the listener never sees a
   * skipped track or an empty player.
   */
  async function playWaveFrom(startId: string) {
    const pool = [...recommendedTracks];
    if (!pool.length) return false;

    const startIndex = Math.max(0, pool.findIndex((track) => track.id === startId));
    const ordered = [...pool.slice(startIndex), ...pool.slice(0, startIndex)];
    const attempts = Math.min(ordered.length, 6);
    const runId = ++waveRunRef.current;

    for (let index = 0; index < attempts; index += 1) {
      if (!wavePlayRef.current || runId !== waveRunRef.current) return false;
      const track = ordered[index];
      if (!track) continue;

      const live = liveTrackById.get(track.id);
      if (live) {
        setRadioSeedId(track.id);
        setSelectedTrackId(track.id);
        setSelectedVariantId(track.variants[0]?.id ?? "");
        setRecentIds((items) => [track.id, ...items.filter((id) => id !== track.id)].slice(0, 40));
        recordListeningEvent(track.id, "play");
        if (await playFullTrack(live.fullTrack, [live.fullTrack])) return true;
        continue;
      }

      const chartEntry = chartTrackById.get(track.id);
      const artist = chartEntry?.artist ?? track.artist;
      const title = chartEntry?.title ?? track.title;
      setPendingTrack({ id: track.id, title, artist, artworkUrl: liveTrackById.get(track.id)?.fullTrack.artworkUrl });
      const resolution = await resolvePlayableSource(artist, title, {
        aggregator: catalogAggregatorRef.current,
        catalogSourceIds: enabledCatalogSources,
      });
      if (!wavePlayRef.current || runId !== waveRunRef.current) return false;
      if (!resolution.track) continue;

      // Only now does the track reach the player.
      if (wavePlayRef.current && runId === waveRunRef.current) {
        setPendingTrack(null);
        finalizePlaybackSignal();
        setRadioSeedId(track.id);
        setSelectedTrackId(track.id);
        setSelectedVariantId(track.variants[0]?.id ?? "");
        setRecentIds((items) => [track.id, ...items.filter((id) => id !== track.id)].slice(0, 40));
        recordListeningEvent(track.id, "play");
        if (resolution.results) setProviderResults(resolution.results);
        const started = await playFullTrack(resolution.track, resolution.results?.tracks ?? [resolution.track]);
        if (started) {
          setStreamMessage(resolution.track.providerName + " · волна");
          // Warm the next candidates while this one plays: the transition stays
          // instant, and a track without a stream is already known as a miss.
          const upcoming = ordered.slice(index + 1, index + 4).filter((candidate) => candidate.id !== track.id);
          for (const candidate of upcoming) {
            const candidateChart = chartTrackById.get(candidate.id);
            prefetchPlayableSource(
              candidateChart?.artist ?? candidate.artist,
              candidateChart?.title ?? candidate.title,
              { aggregator: catalogAggregatorRef.current, catalogSourceIds: enabledCatalogSources },
            );
          }
          return true;
        }
      }
    }

    if (runId === waveRunRef.current && wavePlayRef.current) {
      setStreamStatus("error");
      setStreamMessage("Волна не нашла полных потоков: все источники молчат. Проверь подключение и попробуй ещё раз.");
    }
    return false;
  }

  function playWaveTrack(track: Track) {
    wavePlayRef.current = true;
    void playWaveFrom(track.id);
  }

  function startWavePlayback() {
    if (streamStatus === "playing") {
      togglePlayback();
      return;
    }
    if (streamStatus === "paused" && currentFullTrack) {
      togglePlayback();
      return;
    }
    wavePlayRef.current = true;
    const next = recommendedTracks.find((track) => track.id !== selectedTrackId) ?? recommendedTracks[0];
    if (next) void playWaveFrom(next.id);
  }

  function playNextWaveTrack() {
    const next = recommendedTracks.find((track) => track.id !== selectedTrackId);
    if (!next) return false;
    wavePlayRef.current = true;
    void playWaveFrom(next.id);
    return true;
  }

  function selectWaveMode(nextMode: WaveMode) {
    setWaveMode(nextMode);
    setRotation((value) => value + 1);
  }

  function recordListeningEvent(trackId: string, type: ListeningEvent["type"], positionRatio?: number) {
    if (!trackId) return;
    setRadioEvents((current) => [...current, { trackId, type, at: Date.now(), positionRatio }].slice(-400));
  }

  function toggleLike(trackId: string) {
    const track = tracks.find((item) => item.id === trackId) ?? waveCatalogue.find((item) => item.id === trackId);
    const shouldLike = !likedIds.includes(trackId);
    setLikedIds((items) => shouldLike ? [trackId, ...items] : items.filter((id) => id !== trackId));
    setDislikedIds((items) => items.filter((id) => id !== trackId));
    recordListeningEvent(trackId, shouldLike ? "like" : "unlike");
    if (track) {
      void recordFanChartEvent(track, shouldLike ? "like" : "unlike").finally(() => setChartRevision((value) => value + 1));
    }
  }

  function dislikeTrack(trackId: string) {
    if (!trackId) return;
    setDislikedIds((items) => items.includes(trackId) ? items : [trackId, ...items]);
    setLikedIds((items) => items.filter((id) => id !== trackId));
    recordListeningEvent(trackId, "dislike");
    // Yandex-style: disliking the track that is playing moves on at once, so the
    // feedback is audible instead of only stored in the taste model.
    const playingId = currentFullTrack?.id ?? selectedTrackId;
    if (trackId === playingId) advanceToNext();
  }

  function addToQueue(track: Track, variant: Variant) {
    setQueue((items) => [...items, { trackId: track.id, variantId: variant.id }]);
  }

  function createPlaylist(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = playlistName.trim();
    if (!name) return;

    const id = "playlist-" + Date.now();
    setPlaylists((items) => [...items, { id, name, trackIds: [] }]);
    setPlaylistName("");
    setCreatingPlaylist(false);
    window.location.hash = "#/playlist/" + encodeURIComponent(id);
  }

  function updatePlaylist(playlistId: string, update: (playlist: Playlist) => Playlist) {
    setPlaylists((items) => items.map((playlist) => playlist.id === playlistId ? update(playlist) : playlist));
  }

  function addTrackToPlaylist(trackId: string) {
    if (!currentPlaylist) return;
    updatePlaylist(currentPlaylist.id, (playlist) => ({
      ...playlist,
      trackIds: playlist.trackIds.includes(trackId) ? playlist.trackIds : [...playlist.trackIds, trackId],
    }));
    recordListeningEvent(trackId, "playlist");
  }

  function removeTrackFromPlaylist(trackId: string) {
    if (!currentPlaylist) return;
    updatePlaylist(currentPlaylist.id, (playlist) => ({
      ...playlist,
      trackIds: playlist.trackIds.filter((id) => id !== trackId),
    }));
  }

  function deletePlaylist() {
    if (!currentPlaylist) return;
    setPlaylists((items) => items.filter((playlist) => playlist.id !== currentPlaylist.id));
    window.location.hash = "#/playlists";
  }

  function renderTrackRows(items: Track[], reasons?: Map<string, string>, onRemove?: (trackId: string) => void) {
    if (!items.length) {
      return <div className="empty-state"><Disc3 size={27} /><strong>Пока здесь пусто</strong></div>;
    }

    return (
      <div className="track-list">
        {items.map((track) => (
          <TrackRow
            key={track.id}
            track={track}
            selected={selectedTrack.id === track.id}
            liked={likedIds.includes(track.id)}
            reason={reasons?.get(track.id)}
            badge={liveTrackById.has(track.id) ? "LIVE" : undefined}
            onSelect={selectTrack}
            onLike={toggleLike}
            onDislike={dislikeTrack}
            onAdd={addToQueue}
            onRemove={onRemove}
          />
        ))}
      </div>
    );
  }

  function renderPlaylistIndex() {
    return (
      <>
        <div className="playlist-toolbar">
          <span>{playlists.length} {playlists.length === 1 ? "плейлист" : "плейлистов"}</span>
          <button className="primary-button" onClick={() => setCreatingPlaylist((value) => !value)}>
            <Plus size={16} /> Создать плейлист
          </button>
        </div>

        {creatingPlaylist && (
          <form className="playlist-create" onSubmit={createPlaylist}>
            <input
              autoFocus
              value={playlistName}
              onChange={(event) => setPlaylistName(event.target.value)}
              placeholder="Название плейлиста"
              aria-label="Название плейлиста"
              maxLength={60}
            />
            <button className="primary-button" type="submit" disabled={!playlistName.trim()}>Создать</button>
            <button className="icon-button" type="button" onClick={() => setCreatingPlaylist(false)} aria-label="Отмена"><X size={17} /></button>
          </form>
        )}

        {playlists.length === 0 ? (
          <div className="empty-state"><ListMusic size={27} /><strong>Создайте первый плейлист</strong></div>
        ) : (
          <div className="playlist-grid">
            {playlists.map((playlist) => {
              const firstTrack = playlist.trackIds.map((id) => waveCatalogue.find((item) => item.id === id)).find(Boolean);
              return (
                <a className="playlist-card" href={"#/playlist/" + encodeURIComponent(playlist.id)} key={playlist.id}>
                  <div className="playlist-card-art">
                    {firstTrack?.artworkUrl ? <img src={firstTrack.artworkUrl} alt="" loading="lazy" /> : <ListMusic size={24} />}
                  </div>
                  <div><strong>{playlist.name}</strong><span>{playlist.trackIds.length} треков</span></div>
                  <ArrowRight size={16} />
                </a>
              );
            })}
          </div>
        )}
      </>
    );
  }

  const recommendationReasons = new Map(recommendations.map((item) => [item.track.id, item.reason]));
  const activeWaveMode = WAVE_MODES.find((mode) => mode.id === waveMode) ?? WAVE_MODES[0];
  const recommendedTracks = uniqueBySong(
    recommendations
      .map((item) => waveCatalogue.find((track) => track.id === item.track.id))
      .filter((track): track is Track => Boolean(track)),
  );

  /** The two preset pills under the hero title, filled with live covers. */
  const wavePresets = useMemo(() => ([
    { id: "for-you" as WaveMode, label: "Для вас", tracks: recommendedTracks.slice(0, 2) },
    {
      id: "familiar" as WaveMode,
      label: "Тренды",
      tracks: [...recommendedTracks].sort((first, second) => second.popularity - first.popularity).slice(0, 2),
    },
  ]), [recommendedTracks]);

  const waveActivityPreset = WAVE_ACTIVITIES.find((item) => item.id === waveActivity) ?? null;
  const waveSummary = [
    activeWaveMode.hint,
    waveActivityPreset?.label,
    WAVE_MOODS.find((item) => item.id === mood)?.label,
    waveYears === "any" ? "" : WAVE_YEARS.find((item) => item.id === waveYears)?.label,
  ].filter(Boolean).join(" · ");

  function applyWavePreset(mode: WaveMode) {
    selectWaveMode(mode);
    setWaveSettingsOpen(false);
  }

  function resetWaveSettings() {
    setWaveActivity(null);
    setWaveYears("any");
    setMood("");
    setWaveMode("for-you");
    setRotation((value) => value + 1);
  }
  /**
   * The dock renders the track the listener just pressed straight away and
   * swaps in the real stream when it arrives — "instant skip" without waiting
   * for a source to answer.
   */
  const displayTitle = pendingTrack?.title ?? currentFullTrack?.title ?? selectedTrack.title;
  const displayArtist = pendingTrack?.artist ?? currentFullTrack?.artist ?? selectedTrack.artist;
  const displayCover = pendingTrack?.artworkUrl ?? currentFullTrack?.artworkUrl;
  // Like/dislike must follow the track the user just asked for, even while the
  // stream is still being resolved (pendingTrack covers that window).
  const playerTrackId = pendingTrack?.id ?? currentFullTrack?.id ?? selectedTrack.id;

  const waveNow = currentFullTrack
    ? { title: currentFullTrack.title, artist: currentFullTrack.artist, artworkUrl: currentFullTrack.artworkUrl ?? "" }
    : recommendedTracks[0] ?? selectedTrack;

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="#/discover" aria-label="OpenMusic — главная">
          <span className="brand-mark"><SparkMark size={26} /></span>
          <span>open<span className="brand-light">music</span></span>
        </a>

        <nav className="nav-group" aria-label="Навигация">
          {mainLinks.map((item) => (
            <NavigationLink key={item.page} href={item.href} label={item.label} icon={item.icon} active={activePage === item.page} />
          ))}
        </nav>

        <div className="sidebar-divider" />
        <div className="sidebar-caption">ТВОЯ МУЗЫКА</div>
        <nav className="nav-group" aria-label="Коллекция">
          {collectionLinks.map((item) => (
            <NavigationLink key={item.page} href={item.href} label={item.label} icon={item.icon} active={activePage === item.page} />
          ))}
        </nav>

        <div className="sidebar-divider" />
        <div className="sidebar-caption sidebar-playlists-heading">
          <span>ПЛЕЙЛИСТЫ</span>
          <button className="icon-button" onClick={() => { window.location.hash = "#/playlists"; setCreatingPlaylist(true); }} aria-label="Создать плейлист"><Plus size={15} /></button>
        </div>
        <nav className="sidebar-playlists">
          {playlists.slice(0, 5).map((playlist) => (
            <a href={"#/playlist/" + encodeURIComponent(playlist.id)} key={playlist.id} className={route.playlistId === playlist.id ? "active" : ""}>
              <ListMusic size={15} /><span>{playlist.name}</span>
            </a>
          ))}
          {!playlists.length && <span className="sidebar-empty">Плейлистов пока нет</span>}
        </nav>

        <div className="sidebar-bottom">
          <button className="profile profile-button" onClick={() => { window.location.hash = "#/settings"; }} aria-label="Открыть профиль и источники">
            <div className="profile-avatar">{(profileName.trim()[0] || "O").toLocaleUpperCase()}</div>
            <div><strong>{profileName.trim() || "Гость"}</strong><span>Профиль и источники</span></div>
            <MoreHorizontal size={17} />
          </button>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <label className="global-search">
            <Search size={17} />
            <input
              value={query}
              onChange={(event) => { setQuery(event.target.value); if (page !== "search") window.location.hash = "#/search"; }}
              onFocus={() => { if (page !== "search") window.location.hash = "#/search"; }}
              placeholder="Трек, исполнитель или альбом"
              aria-label="Поиск музыки"
            />
            {query && <button type="button" onClick={() => setQuery("")} aria-label="Очистить поиск"><X size={15} /></button>}
          </label>
          <div className="topbar-actions">
            {releaseUpdate && (
              <div className="update-notice-wrap">
                <button className="update-notice" onClick={() => setUpdateMenuOpen((open) => !open)} aria-expanded={updateMenuOpen}>
                  <Download size={14} />
                  <span>Обновление {releaseUpdate.version}</span>
                  <i aria-hidden="true" />
                </button>
                {updateMenuOpen && (
                  <div className="update-popover">
                    <div className="update-popover-head">
                      <div><strong>OpenMusic {releaseUpdate.version}</strong><span>Новая версия опубликована на GitHub</span></div>
                      <button className="icon-button" onClick={() => setUpdateMenuOpen(false)} aria-label="Закрыть уведомление"><X size={14} /></button>
                    </div>
                    {releaseUpdate.notes && <p>{releaseUpdate.notes.replace(/\s+/g, " ").slice(0, 220)}</p>}
                    {releaseUpdate.installerUrl
                      ? (
                        <button
                          type="button"
                          className="update-download"
                          onClick={() => openExternalPage(releaseUpdate.installerUrl as string)}
                        >
                          <Download size={14} /> Скачать установщик
                        </button>
                      )
                      : (
                        <button type="button" className="update-download" onClick={() => openExternalPage(releaseUpdate.releaseUrl)}>
                          <ExternalLink size={14} /> Открыть релиз
                        </button>
                      )}
                    <div className="update-popover-footer">
                      <button type="button" className="link-button" onClick={() => openExternalPage(releaseUpdate.releaseUrl)}>Что нового</button>
                      <button onClick={() => {
                        writeStorage("openmusic:dismissed-update", releaseUpdate.tag);
                        setReleaseUpdate(null);
                        setUpdateMenuOpen(false);
                      }}>Напомнить позже</button>
                    </div>
                  </div>
                )}
              </div>
            )}
            <button className="profile-chip" onClick={() => { window.location.hash = "#/settings"; }} aria-label="Профиль и источники">
              <span className="profile-chip-name">{profileName.trim() || "Гость"}</span>
              <span className="top-avatar">{(profileName.trim()[0] || "O").toLocaleUpperCase()}</span>
            </button>
          </div>
        </header>

        <div className="content">
          {(page === "discover" || page === "wave") && (
            <>
              <section className={"wave-hero" + (waveSettingsOpen ? " is-configuring" : "")} id="wave">
                {waveNow.artworkUrl && (
                  <span
                    className="wave-hero-glow"
                    style={{ backgroundImage: "url(" + waveNow.artworkUrl + ")" }}
                    aria-hidden="true"
                  />
                )}
                {/* The flash sits in the centre of the wave: the identity's
                    "solarity" principle, still, but slowly turning. */}
                <span className="wave-solar" aria-hidden="true"><SparkMark size={460} /></span>

                <div className="wave-hero-core">
                  <span className="wave-eyebrow"><SparkMark size={12} /> МОЯ ВОЛНА</span>
                  <h1 className="wave-title">{activeWaveMode.id === "for-you" ? "Моя волна" : activeWaveMode.label}</h1>
                  <p className="wave-hero-sub">{waveSummary}</p>
                  <div className="wave-hero-actions">
                    <button className="wave-listen" onClick={startWavePlayback}>
                      {streamStatus === "playing" ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" />}
                      {streamStatus === "playing" ? "Пауза" : "Слушать"}
                    </button>
                    <button
                      className={"wave-configure" + (waveSettingsOpen ? " is-open" : "")}
                      onClick={() => setWaveSettingsOpen(true)}
                    >
                      <SlidersHorizontal size={16} /> Настроить
                    </button>
                  </div>

                  <div className="wave-presets">
                    {wavePresets.map((preset) => (
                      <button
                        key={preset.id}
                        className={"wave-preset" + (waveMode === preset.id ? " active" : "")}
                        onClick={() => applyWavePreset(preset.id)}
                      >
                        <span className="wave-preset-faces">
                          {(preset.tracks.length ? preset.tracks : [null, null]).slice(0, 2).map((track, index) => (
                            track ? (
                              <RemoteCover
                                key={track.id}
                                artist={track.artist}
                                title={track.title}
                                album={track.album}
                                knownUrl={track.artworkUrl}
                                className="wave-preset-face"
                              />
                            ) : (
                              <span key={"blank-" + index} className="wave-preset-face is-blank"><SparkMark size={14} /></span>
                            )
                          ))}
                        </span>
                        <span className="wave-preset-copy">
                          <strong>{preset.label}</strong>
                          <small>{preset.tracks.length ? preset.tracks.map((track) => track.artist).join(", ") : "Собираем подборку"}</small>
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="wave-quickcards">
                  <a className="wave-quickcard" href="#/liked">
                    <span className="wave-quickcard-art is-liked"><Heart size={22} fill="currentColor" /></span>
                    <span className="wave-quickcard-copy">
                      <strong>Мне нравится</strong>
                      <small>{likedIds.length} {plural(likedIds.length, "трек", "трека", "треков")}</small>
                    </span>
                    <ArrowRight size={16} className="wave-quickcard-arrow" />
                  </a>
                  <a className="wave-quickcard" href="#/history">
                    <span className="wave-quickcard-art is-history"><Clock3 size={20} /></span>
                    <span className="wave-quickcard-copy">
                      <strong>История</strong>
                      <small>{recentIds.length ? "Недавние треки" : "Пока пусто"}</small>
                    </span>
                    <ArrowRight size={16} className="wave-quickcard-arrow" />
                  </a>
                </div>
              </section>

              <div className="wave-moodrow">
                <span className="wave-moodrow-caption">Настроение</span>
                <div className="mood-filter-row wave-moods">
                  {moodFilters.map((item) => (
                    <button className={mood === item.id ? "active" : ""} key={item.id} onClick={() => setMood(item.id)}>{item.label}</button>
                  ))}
                </div>
              </div>

              <section className="wave-next">
                <div className="section-heading">
                  <h2>Дальше в волне</h2>
                  <button className="section-refresh" onClick={() => setRotation((value) => value + 1)}>
                    <RotateCcw size={13} /> Обновить
                  </button>
                </div>
                {/* One list, always mounted: skeleton rows are replaced by real
                    rows inside the same grid, so the list keeps its height and
                    the page never re-lays-out when the feed arrives. */}
                <ol className={"wave-upnext" + (recommendedTracks.length ? " is-ready" : "")}>
                  {recommendedTracks.length > 0
                    ? recommendedTracks.slice(0, 5).map((track, index) => (
                      <li key={track.id}>
                        <button onClick={() => playWaveTrack(track)}>
                          <span className="wave-upnext-index">{index + 1}</span>
                          <RemoteCover artist={track.artist} title={track.title} album={track.album} knownUrl={track.artworkUrl} className="wave-upnext-art" />
                          <span className="wave-upnext-copy">
                            <strong>{track.title}</strong>
                            <span>{track.artist}</span>
                          </span>
                        </button>
                      </li>
                    ))
                    : [0, 1, 2, 3, 4].map((slot) => (
                      <li key={"slot-" + slot} aria-hidden="true">
                        <div className="wave-upnext-placeholder">
                          <span className="wave-upnext-art" />
                          <span className="wave-upnext-copy">
                            <span className="skeleton-line" />
                            <span className="skeleton-line short" />
                          </span>
                        </div>
                      </li>
                    ))}
                </ol>
              </section>

              {worldChart.length > 0 && (
                <section className="home-section">
                  <SectionHeading title="Популярно в мире" href="#/charts" action="Весь чарт" />
                  <div className="shelf">
                    {worldChart.slice(0, 10).map((entry) => {
                      const track = chartTrackMap.get("chart:" + entry.source + ":" + entry.id);
                      return track ? (
                        <TrackTile key={track.id} track={track} subtitle={track.artist + " · №" + entry.rank} onSelect={selectTrack} onAdd={addToQueue} />
                      ) : null;
                    })}
                  </div>
                </section>
              )}

              {localChart.length > 0 && (
                <section className="home-section">
                  <SectionHeading title={"Популярно сейчас · " + country.name} href="#/charts" action="Весь чарт" />
                  <div className="shelf">
                    {localChart.slice(0, 10).map((entry) => {
                      const track = chartTrackMap.get("chart:" + entry.source + ":" + entry.id);
                      return track ? (
                        <TrackTile key={track.id} track={track} subtitle={track.artist + " · №" + entry.rank} onSelect={selectTrack} onAdd={addToQueue} />
                      ) : null;
                    })}
                  </div>
                </section>
              )}

              {recommendedTracks.length > 0 && (
                <section className="home-section">
                  <SectionHeading title="Дальше в волне" href="#/discover" action={recommendedTracks.length + " треков"} />
                  {renderTrackRows(recommendedTracks.slice(0, 10), recommendationReasons)}
                </section>
              )}

              {importedWaveRecommendations.length > 0 && (
                <section className="home-section imported-wave-section">
                  <SectionHeading title="Из твоей библиотеки" action="По лайкам и прослушиваниям" />
                  <div className="imported-track-list">
                    {importedWaveRecommendations.map((track) => (
                      <article className="imported-track-card" key={track.id}>
                        <div className="imported-track-main">
                          <RemoteCover artist={track.artist} title={track.title} album={track.album ?? ""} knownUrl={track.artworkUrl} className="imported-track-cover" />
                          <div className="imported-track-copy">
                            <strong>{track.title}</strong>
                            <span>{track.artist}{track.album ? " · " + track.album : ""}</span>
                          </div>
                          <button className={"subtle-icon imported-track-like" + (likedIds.includes(track.id) ? " active" : "")}
                            onClick={() => toggleImportedTrackLike(track)}
                            aria-label={likedIds.includes(track.id) ? "Убрать лайк" : "Нравится"}>
                            <Heart size={15} fill={likedIds.includes(track.id) ? "currentColor" : "none"} />
                          </button>
                          <button className="primary-button imported-play-button"
                            onClick={() => { void playImportedTrack(track); }}
                            disabled={resolvingImportedId === track.id}>
                            <Play size={14} fill="currentColor" /> {resolvingImportedId === track.id ? "Ищем…" : "Play"}
                          </button>
                        </div>
                      </article>
                    ))}
                  </div>
                </section>
              )}

              {recentTracks.length > 0 && (
                <section className="home-section">
                  <SectionHeading title="Недавно слушал" href="#/history" />
                  <div className="shelf shelf-compact">
                    {recentTracks.slice(0, 6).map((track) => (
                      <TrackTile key={track.id} track={track} onSelect={selectTrack} onAdd={addToQueue} />
                    ))}
                  </div>
                </section>
              )}
            </>
          )}

          {page === "charts" && (
            <>
              <div className="page-intro chart-page-intro">
                <h1>Чарты</h1>
                <div className="mode-switch" role="tablist" aria-label="Источник чарта">
                  <button className={openMusicChart ? "active" : ""} onClick={() => setOpenMusicChart(true)}>OpenMusic</button>
                  <button
                    className={!openMusicChart && chartScope === "world" ? "active" : ""}
                    onClick={() => { setOpenMusicChart(false); setChartScope("world"); }}
                  >Мир</button>
                  <button
                    className={!openMusicChart && chartScope === "local" ? "active" : ""}
                    onClick={() => { setOpenMusicChart(false); setChartScope("local"); }}
                  >{country.name}</button>
                </div>
              </div>

              {openMusicChart ? (
                chartSnapshot.entries.length ? (
                  <div className="fan-chart-list">
                    {chartSnapshot.entries.map((entry, index) => (
                      <article className={"fan-chart-row" + (index === 0 ? " leader" : "")} key={entry.id}>
                        <span className="fan-chart-rank">{String(index + 1).padStart(2, "0")}</span>
                        {entry.artworkUrl
                          ? <img className="fan-chart-art" src={entry.artworkUrl} alt="" loading="lazy" />
                          : <div className="fan-chart-art fan-chart-art-empty"><AudioLines size={20} /></div>}
                        <button className="fan-chart-track" onClick={() => playChartEntry(entry)}>
                          <strong>{censorExplicitText(entry.title)}</strong>
                          <span>{censorExplicitText(entry.artist)}</span>
                        </button>
                        <div className="fan-chart-stats">
                          <strong>{entry.score.toLocaleString("ru-RU")}</strong>
                          <span>{entry.views.toLocaleString("ru-RU")} просм. · {entry.likes.toLocaleString("ru-RU")} лайков</span>
                        </div>
                        <button className={"fan-chart-like" + (entry.likedByViewer ? " active" : "")}
                          onClick={() => toggleChartEntryLike(entry)}
                          aria-label={entry.likedByViewer ? "Убрать лайк" : "Нравится"}>
                          <Heart size={16} fill={entry.likedByViewer ? "currentColor" : "none"} />
                        </button>
                      </article>
                    ))}
                  </div>
                ) : (
                  <div className="empty-state chart-empty-state">
                    <Trophy size={28} />
                    <strong>Чарт этого месяца пока пуст</strong>
                  </div>
                )
              ) : (
                <>
                  <div className="chart-toolbar">
                    <div className="chart-genres">
                      {CHART_GENRES.map((genre) => (
                        <button
                          key={genre.id || "all"}
                          className={chartGenre === genre.id ? "active" : ""}
                          onClick={() => setChartGenre(genre.id)}
                        >{genre.label}</button>
                      ))}
                    </div>
                    <label className="chart-country">
                      <Globe size={14} />
                      <select
                        value={country.code}
                        onChange={(event) => setCountry(saveCountry(event.target.value))}
                        aria-label="Страна локального чарта"
                      >
                        {COUNTRY_CHOICES.map((code) => <option key={code} value={code}>{countryName(code)}</option>)}
                      </select>
                    </label>
                  </div>

                  {chartFeedLoading && !chartFeed.length ? (
                    <div className="provider-loading"><span className="loading-spinner" /> Загружаем чарт…</div>
                  ) : chartFeed.length ? (
                    <div className="fan-chart-list">
                      {chartFeed.map((entry, index) => {
                        const track = chartTrackMap.get("chart:" + entry.source + ":" + entry.id);
                        return (
                          <article className={"fan-chart-row" + (index === 0 ? " leader" : "")} key={entry.id}>
                            <span className="fan-chart-rank">{String(index + 1).padStart(2, "0")}</span>
                            <RemoteCover artist={entry.artist} title={entry.title} knownUrl={entry.artworkUrl ?? ""} className="fan-chart-art" />
                            <button className="fan-chart-track" onClick={() => { if (track) selectTrack(track, track.variants[0]); }}>
                              <strong>{entry.title}</strong>
                              <span>{entry.artist}{entry.album ? " · " + entry.album : ""}</span>
                            </button>
                            <div className="fan-chart-stats">
                              <strong>№{entry.rank}</strong>
                              <span>{entry.genres.slice(0, 2).join(" · ") || (chartScope === "local" ? country.name : "Мир")}</span>
                            </div>
                            <button className="fan-chart-like" onClick={() => { if (track) selectTrack(track, track.variants[0]); }} aria-label="Слушать">
                              <Play size={15} fill="currentColor" />
                            </button>
                          </article>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="empty-state chart-empty-state">
                      <Globe size={26} />
                      <strong>Чарт пока не загрузился</strong>
                    </div>
                  )}
                </>
              )}
            </>
          )}

          {page === "search" && (
            <>
              <div className="page-intro"><h1>Поиск</h1></div>
              <label className="search-large">
                <Search size={19} />
                <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Что будем искать?" autoFocus />
                {query && <button onClick={() => setQuery("")} aria-label="Очистить"><X size={17} /></button>}
              </label>
              {!query && <div className="search-hints"><span>Примеры:</span>{["Платина Король", "MORGENSHTERN Cadillac", "trip-hop", "darkwave"].map((tag) => <button key={tag} onClick={() => setQuery(tag)}>{tag}</button>)}</div>}

              <section className="home-section search-local-section">
                <div className="section-heading">
                  <h2>Каталог</h2>
                </div>
                {filteredTracks.length > 0 && renderTrackRows(filteredTracks)}
                {displayProviderTracks.length > 0 && (
                  <div className="provider-track-list">
                    {displayProviderTracks.map((track) => (
                      <ProviderTrackRow
                        key={track.providerId + ":" + track.id}
                        track={track}
                        active={currentFullTrack?.providerId === track.providerId && currentFullTrack.id === track.id}
                        onPlay={(item) => playUserTrack(item)}
                      />
                    ))}
                  </div>
                )}
                {providerSearchLoading && query.trim().length >= 2 && (
                  <div className="provider-loading"><span className="loading-spinner" /> Ищем треки и проверяем потоки…</div>
                )}
                {!providerSearchLoading && providerResults.checked && providerResults.checked.probed > 0 && (
                  <div className="provider-probe-note">
                    Проверено потоков: {providerResults.checked.probed}
                    {providerResults.checked.dropped > 0 ? " · убрано нерабочих: " + providerResults.checked.dropped : " · все рабочие"}
                  </div>
                )}
                {!providerSearchLoading && query.trim().length >= 2 && filteredTracks.length === 0 && displayProviderTracks.length === 0 && (
                  <div className="provider-empty">Ничего не найдено</div>
                )}
                {!query.trim() && filteredTracks.length === 0 && renderTrackRows(filteredTracks)}
                {searchArtists.length > 0 && (
                  <div className="search-artists">
                    <div className="section-heading"><h2>Artists</h2></div>
                    <div className="search-artist-list">
                      {searchArtists.map((artist) => (
                        <button
                          className="search-artist-item"
                          key={artist.name}
                          onClick={() => { window.location.hash = "#/artist/" + encodeURIComponent(artist.name); }}
                        >
                          {artist.artworkUrl ? <img src={artist.artworkUrl} alt="" loading="lazy" /> : <span className="search-artist-fallback"><UserRound size={17} /></span>}
                          <span><strong>{artist.name}</strong><small>{artist.trackCount} треков</small></span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </section>
            </>
          )}

          {page === "library" && (
            <>
              <div className="page-intro"><h1>Моя музыка</h1></div>
              <div className="library-grid">
                <a href="#/liked" className="library-card"><div className="library-card-icon liked-icon"><Heart size={22} /></div><div><strong>Мне нравится</strong><span>{likedTracks.length} треков</span></div><ArrowRight size={17} /></a>
                <a href="#/history" className="library-card"><div className="library-card-icon history-icon"><Clock3 size={22} /></div><div><strong>История</strong><span>{recentTracks.length} треков</span></div><ArrowRight size={17} /></a>
                <a href="#/playlists" className="library-card"><div className="library-card-icon playlists-icon"><ListMusic size={22} /></div><div><strong>Плейлисты</strong><span>{playlists.length} подборок</span></div><ArrowRight size={17} /></a>
              </div>
              {recentTracks.length > 0 && <section className="home-section"><SectionHeading title="Недавно выбирал" href="#/history" />{renderTrackRows(recentTracks.slice(0, 8))}</section>}
            </>
          )}

          {page === "liked" && (
            <>
              <div className="page-intro"><h1>Мне нравится</h1><span>{likedTracks.length} треков</span></div>
              {renderTrackRows(likedTracks)}
            </>
          )}

          {page === "history" && (
            <>
              <div className="page-intro"><h1>История</h1><span>{recentTracks.length} треков</span></div>
              {renderTrackRows(recentTracks)}
            </>
          )}

          {page === "playlists" && (
            <>
              <div className="page-intro"><h1>Плейлисты</h1></div>
              {renderPlaylistIndex()}
            </>
          )}

          {page === "playlist" && currentPlaylist && (
            <>
              <div className="page-intro">
                <div><a className="back-link" href="#/playlists">← Все плейлисты</a><h1>{currentPlaylist.name}</h1><span>{playlistTracks.length} треков</span></div>
                <button className="delete-playlist" onClick={deletePlaylist}><Trash2 size={15} /> Удалить</button>
              </div>
              {renderTrackRows(playlistTracks, undefined, removeTrackFromPlaylist)}
              <section className="home-section add-to-playlist">
                <SectionHeading title="Добавить треки" />
                <div className="add-track-list">
                  {tracks.filter((track) => !currentPlaylist.trackIds.includes(track.id)).map((track) => (
                    <div className="add-track-row" key={track.id}>
                      <CoverArt track={track} className="add-track-cover" />
                      <div><strong>{track.title}</strong><span>{track.artist}</span></div>
                      <button className="subtle-icon" onClick={() => addTrackToPlaylist(track.id)} aria-label={"Добавить " + track.title}>
                        <Plus size={17} />
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            </>
          )}


          {page === "imports" && (
            <>
              <div className="page-intro">
                <div><h1>Перенос музыки</h1><span>Плейлисты Spotify, Яндекса, SoundCloud и YouTube — в одной библиотеке</span></div>
              </div>

              <section className="settings-panel import-panel">
                <div className="settings-panel-title"><ListMusic size={18} /><div><strong>Импорт плейлиста или каталога</strong></div></div>
                <form className="import-form" onSubmit={(event) => { void runCatalogImport(event); }}>
                  <label className="settings-field">
                    <span>Тип источника</span>
                    <select value={importFormat} onChange={(event) => setImportFormat(event.target.value)}>
                      <option value="auto">Определить автоматически</option>
                      <option value="spotify-export">Spotify · официальный JSON / CSV экспорт</option>
                      <option value="yandex-public-playlist">Яндекс Музыка · публичный плейлист</option>
                      <option value="soundcloud-embed">SoundCloud · публичный трек / плейлист</option>
                      <option value="youtube-playlist">YouTube / YouTube Music · видео / плейлист</option>
                      <option value="mp3-archive-metadata">HTML-каталог / архив MP3 · только метаданные</option>
                      <option value="artist-catalog-html">Каталог артиста · Audio.com / Mdundo стиль</option>
                      <option value="universal-html">Любой HTML · Schema.org / OpenGraph</option>
                    </select>
                  </label>
                  <label className="settings-field">
                    <span>Ссылка, JSON/CSV или HTML</span>
                    <textarea
                      value={importValue}
                      onChange={(event) => setImportValue(event.target.value)}
                      placeholder="Вставь ссылку на публичный плейлист или содержимое экспортированного файла…"
                      rows={5}
                    />
                  </label>
                  <div className="import-form-row">
                    <label className="settings-field">
                      <span>Или выбери файл</span>
                      <input type="file" accept=".json,.csv,.txt,.html,.htm" onChange={(event) => { void handleImportFile(event); }} />
                    </label>
                    <label className="settings-field">
                      <span>URL исходной HTML-страницы (опционально)</span>
                      <input type="url" value={importSourceUrl} onChange={(event) => setImportSourceUrl(event.target.value)} placeholder="https://example.com/artist" />
                    </label>
                  </div>
                  {importFileName && <p className="settings-feedback">Файл: {importFileName}</p>}
                  <label className="settings-field">
                    <span>Яндекс OAuth token (опционально, только для закрытых плейлистов)</span>
                    <input type="password" autoComplete="off" value={yandexTokenInput} onChange={(event) => setYandexTokenInput(event.target.value)} placeholder="Оставь пустым для публичного плейлиста" />
                  </label>
                  <div className="import-actions">
                    <button className="primary-button" type="submit" disabled={importBusy || !importValue.trim()}>
                      {importBusy ? "Импортируем…" : "Перенести в OpenMusic"}
                    </button>
                    <a className="import-secondary-link" href="https://www.spotify.com/account/privacy/" target="_blank" rel="noreferrer">Запросить экспорт Spotify <ExternalLink size={13} /></a>
                  </div>
                  {importFeedback && <p className="settings-feedback">{importFeedback}</p>}
                </form>
              </section>

              {importedCollections.length > 0 && (
                <section className="home-section import-collections-section">
                  <SectionHeading title="Импортированные коллекции" action={String(importedCollections.length) + " источников"} />
                  <div className="import-collection-list">
                    {importedCollections.map((collection) => (
                      <article className="import-collection-card" key={collection.id}>
                        <div>
                          <strong>{collection.name}</strong>
                          <span>{collection.platform.toLocaleUpperCase()} · {collection.tracks.length} треков · {new Date(collection.importedAt).toLocaleDateString()}</span>
                        </div>
                        {collection.sourceUrl && <a href={collection.sourceUrl} target="_blank" rel="noreferrer" aria-label="Открыть исходный плейлист"><ExternalLink size={15} /></a>}
                        <button className="subtle-icon" onClick={() => deleteImportedCollection(collection.id)} aria-label="Удалить импорт"><Trash2 size={15} /></button>
                        {collection.notes?.map((note, index) => <small key={index}>{note}</small>)}
                      </article>
                    ))}
                  </div>
                </section>
              )}

              {importedArtists.length > 0 && (
                <section className="home-section">
                  <SectionHeading title="Artists" action="Сортировка по популярности" />
                  <div className="imported-artists-grid">
                    {importedArtists.map((artist) => (
                      <a className="imported-artist-card" href={"#/artist/" + encodeURIComponent(artist.name)} key={artist.name}>
                        <span className="imported-artist-avatar">
                          {artist.avatarUrl ? <img src={artist.avatarUrl} alt="" loading="lazy" /> : artist.name.slice(0, 1).toLocaleUpperCase()}
                        </span>
                        <strong>{artist.name}</strong>
                        <small>{artist.trackCount} треков · {Math.round(artist.totalPopularity)} score</small>
                      </a>
                    ))}
                  </div>
                </section>
              )}

              {rankedImportedTracks.length > 0 && (
                <section className="home-section">
                  <SectionHeading title="Общий импортированный каталог" action={String(rankedImportedTracks.length) + " треков"} />
                  <div className="imported-track-list">
                    {rankedImportedTracks.map((track) => {
                      const artistChips = importedArtists
                        .filter((artist) => artist.tracks.some((item) => item.id === track.id))
                        .sort((first, second) => second.totalPopularity - first.totalPopularity);
                      return (
                        <article className="imported-track-card" key={track.id}>
                          <div className="imported-track-main">
                            <RemoteCover artist={track.artist} title={track.title} album={track.album ?? ""} knownUrl={track.artworkUrl} className="imported-track-cover" />
                            <div className="imported-track-copy">
                              <strong>{track.title}</strong>
                              <span>{track.artist}{track.album ? " · " + track.album : ""}</span>
                              <small>{track.sources.map((source) => source.label).join(" · ")}</small>
                            </div>
                            <div className="imported-track-stat"><strong>{Math.round(track.totalPopularity)}</strong><small>score</small></div>
                            <button className={"subtle-icon imported-track-like" + (likedIds.includes(track.id) ? " active" : "")} onClick={() => toggleImportedTrackLike(track)} aria-label={likedIds.includes(track.id) ? "Убрать лайк" : "Нравится"}><Heart size={15} fill={likedIds.includes(track.id) ? "currentColor" : "none"} /></button>
                            <button className="primary-button imported-play-button" onClick={() => { void playImportedTrack(track); }} disabled={resolvingImportedId === track.id}>
                              <Play size={14} fill="currentColor" /> {resolvingImportedId === track.id ? "Ищем…" : "Play"}
                            </button>
                          </div>
                          <div className="imported-track-artists">
                            <span>Artists</span>
                            {artistChips.map((artist) => (
                              <a href={"#/artist/" + encodeURIComponent(artist.name)} className="artist-chip" key={artist.name} title={"Popularity " + Math.round(artist.totalPopularity)}>
                                <span>{artist.avatarUrl ? <img src={artist.avatarUrl} alt="" loading="lazy" /> : artist.name.slice(0, 1).toLocaleUpperCase()}</span>
                                {artist.name}
                              </a>
                            ))}
                          </div>
                          <div className="imported-track-sources">
                            {track.sources.map((source) => (
                              <a href={source.url} target="_blank" rel="noreferrer" key={source.platform + source.id} className={"imported-source-pill " + source.state}>
                                {source.platform} · {source.state === "active" ? "active" : source.state === "degraded" ? "degraded" : "inactive"}
                              </a>
                            ))}
                            <small>{track.localPlays} local plays</small>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </section>
              )}
            </>
          )}

          {page === "artist" && (
            <>
              <div className="page-intro artist-profile-intro">
                <div>
                  <a className="back-link" href={selectedImportedArtist ? "#/imports" : "#/search"}>{selectedImportedArtist ? "← Перенос музыки" : "← Результаты поиска"}</a>
                  <h1>{selectedImportedArtist?.name ?? selectedArtistName}</h1>
                  <span>
                    {selectedImportedArtist
                      ? selectedImportedArtist.trackCount + " треков · popularity " + Math.round(selectedImportedArtist.totalPopularity)
                      : selectedSearchArtistTracks.length
                        ? selectedSearchArtistTracks.length + " треков из найденных источников"
                        : "Артист не найден в доступных результатах"}
                  </span>
                </div>
                {(selectedImportedArtist?.avatarUrl || selectedSearchArtistTracks.find((track) => track.artworkUrl)?.artworkUrl) && (
                  <img
                    src={selectedImportedArtist?.avatarUrl ?? selectedSearchArtistTracks.find((track) => track.artworkUrl)?.artworkUrl}
                    alt=""
                  />
                )}
              </div>
              {selectedImportedArtist && (
                <div className="imported-track-list">
                  {selectedImportedArtist.tracks.map((track) => (
                    <article className="imported-track-card" key={track.id}>
                      <div className="imported-track-main">
                        <RemoteCover artist={track.artist} title={track.title} album={track.album ?? ""} knownUrl={track.artworkUrl} className="imported-track-cover" />
                        <div className="imported-track-copy">
                          <strong>{track.title}</strong><span>{track.artist}</span>
                          <small>{track.sources.map((source) => source.label).join(" · ")}</small>
                        </div>
                        <button className={"subtle-icon imported-track-like" + (likedIds.includes(track.id) ? " active" : "")} onClick={() => toggleImportedTrackLike(track)} aria-label={likedIds.includes(track.id) ? "Убрать лайк" : "Нравится"}><Heart size={15} fill={likedIds.includes(track.id) ? "currentColor" : "none"} /></button>
                        <button className="primary-button imported-play-button" onClick={() => { void playImportedTrack(track); }} disabled={resolvingImportedId === track.id}>
                          <Play size={14} fill="currentColor" /> {resolvingImportedId === track.id ? "Ищем…" : "Play"}
                        </button>
                      </div>
                      <div className="imported-track-sources">
                        {track.sources.map((source) => (
                          <a href={source.url} target="_blank" rel="noreferrer" key={source.platform + source.id} className={"imported-source-pill " + source.state}>
                            {source.platform} · {source.state}
                          </a>
                        ))}
                      </div>
                    </article>
                  ))}
                </div>
              )}
              {!selectedImportedArtist && artistProfileLoading && selectedSearchArtistTracks.length === 0 && (
                <div className="provider-loading"><span className="loading-spinner" /> Ищем треки артиста…</div>
              )}
              {!selectedImportedArtist && selectedSearchArtistTracks.length > 0 && (
                <div className="provider-track-list">
                  {selectedSearchArtistTracks.map((track) => (
                    <ProviderTrackRow
                      key={track.providerId + ":" + track.id}
                      track={track}
                      active={currentFullTrack?.providerId === track.providerId && currentFullTrack.id === track.id}
                      onPlay={(item) => playUserTrack(item)}
                    />
                  ))}
                </div>
              )}
            </>
          )}

          {page === "settings" && (
            <>
              <div className="page-intro settings-intro">
                <h1>Профиль и источники</h1>
              </div>

              <section className="settings-panel profile-settings-panel">
                <div className="settings-panel-title"><UserRound size={18} /><div><strong>Профиль</strong></div></div>
                <label className="settings-field">
                  <span>Имя профиля</span>
                  <input value={profileName} onChange={(event) => setProfileName(event.target.value)} placeholder="Как тебя показывать?" maxLength={32} />
                </label>

                <div className="settings-subhead" style={{ marginTop: 14 }}>
                  <ShieldCheck size={16} />
                  <div>
                    <strong>{account ? "Аккаунт подключен" : "Аккаунт · необязательно"}</strong>
                    <span className="settings-subnote">
                      {account
                        ? account.email + " · " + account.backend
                        : "Любой бэкенд с двумя эндпоинтами /auth/sign-in и /auth/sign-up. Supabase не обязателен"}
                    </span>
                  </div>
                </div>

                {account ? (
                  <button className="ghost-button" type="button" onClick={leaveAccount}>Выйти из аккаунта</button>
                ) : (
                  <form className="settings-inline-form" onSubmit={(event) => { event.preventDefault(); void submitAuth("sign-in"); }}>
                    <label className="settings-field">
                      <span>Адрес бэкенда</span>
                      <input
                        value={authBackend}
                        onChange={(event) => setAuthBackend(event.target.value)}
                        placeholder="https://music-api.example.com"
                        autoComplete="off"
                      />
                    </label>
                    <label className="settings-field">
                      <span>Почта</span>
                      <input
                        type="email"
                        value={authEmail}
                        onChange={(event) => setAuthEmail(event.target.value)}
                        placeholder="you@example.com"
                        autoComplete="username"
                      />
                    </label>
                    <label className="settings-field">
                      <span>Пароль</span>
                      <input
                        type="password"
                        value={authPassword}
                        onChange={(event) => setAuthPassword(event.target.value)}
                        placeholder="Минимум 6 символов"
                        autoComplete="current-password"
                      />
                    </label>
                    <button className="primary-button" type="submit" disabled={authBusy || !authEmail.trim() || authPassword.length < 6}>
                      {authBusy ? "Подключаем…" : "Войти"}
                    </button>
                    <button
                      className="ghost-button"
                      type="button"
                      disabled={authBusy || !authEmail.trim() || authPassword.length < 6}
                      onClick={() => { void submitAuth("sign-up"); }}
                    >
                      Создать
                    </button>
                  </form>
                )}
                {authMessage && <p className="settings-feedback">{authMessage}</p>}
              </section>

              <section className="settings-panel rec-settings-panel">
                <div className="settings-panel-title"><SlidersHorizontal size={18} /><div><strong>Алгоритм рекомендаций</strong></div></div>
                <div className="rec-metrics">
                  <div><strong>{radioEvents.length}</strong><span>событий прослушивания</span></div>
                  <div><strong>{tasteTags.length}</strong><span>тегов в профиле вкуса</span></div>
                  <div><strong>{liveTracks.length}</strong><span>живых треков в пуле</span></div>
                </div>
                <div className="import-actions">
                  <button className="manage-sources-link" onClick={() => setRadioEvents([])} disabled={!radioEvents.length}>Сбросить историю рекомендаций</button>
                  <button className="manage-sources-link" onClick={() => setRotation((value) => value + 3)}>Перестроить волну</button>
                </div>
              </section>

              <section className="settings-panel">
                <div className="settings-panel-title"><Server size={18} /><div><strong>Каталоги и музыкальные серверы</strong></div></div>

                <div className="source-provider-list">
                  {getMusicProviders().map((provider) => (
                    <div className="source-provider-card" key={provider.id}>
                      <span className={"source-status-dot" + (provider.state === "ready" ? " ready" : "")} />
                      <div><strong>{provider.name}</strong><small>{provider.detail}</small></div>
                      <span className={"source-provider-state" + (provider.configured ? " connected" : "")}>{provider.configured ? "Доступен" : "Настройка"}</span>
                    </div>
                  ))}
                </div>

                <div className="settings-subsection catalog-source-settings">
                  <div className="settings-subhead"><Search size={17} /><div><strong>Источники поиска</strong></div></div>
                  <div className="catalog-source-manager">
                    <div className="catalog-source-manager-head">
                      <strong>Подключено к поиску</strong>
                      <span>{enabledCatalogSources.length} из {CATALOG_SEARCH_SOURCES.length}</span>
                    </div>
                    <div className="catalog-source-grid">
                      {CATALOG_SEARCH_SOURCES.filter((source) => source.defaultEnabled).map((source) => (
                        <label className="catalog-source-toggle" key={source.id}>
                          <input
                            type="checkbox"
                            checked={enabledCatalogSources.includes(source.id)}
                            onChange={(event) => setEnabledCatalogSources((current) =>
                              event.target.checked
                                ? [...current, source.id]
                                : current.filter((id) => id !== source.id)
                            )}
                          />
                          <span><strong>{source.name}</strong><small>{source.host} · {catalogAudioModeLabel(source.id, source.host, source.name)}</small></span>
                        </label>
                      ))}
                    </div>
                    <details className="catalog-source-more">
                      <summary>Ещё сайты-кандидаты ({CATALOG_SEARCH_SOURCES.filter((source) => !source.defaultEnabled).length})</summary>
                      <div className="catalog-source-grid">
                        {CATALOG_SEARCH_SOURCES.filter((source) => !source.defaultEnabled).map((source) => (
                          <label className="catalog-source-toggle" key={source.id}>
                            <input
                              type="checkbox"
                              checked={enabledCatalogSources.includes(source.id)}
                              onChange={(event) => setEnabledCatalogSources((current) =>
                                event.target.checked
                                  ? [...current, source.id]
                                  : current.filter((id) => id !== source.id)
                              )}
                            />
                            <span><strong>{source.name}</strong><small>{source.host} · {catalogAudioModeLabel(source.id, source.host, source.name)}</small></span>
                          </label>
                        ))}
                      </div>
                    </details>
                  </div>

                  <form className="source-check-form" onSubmit={runCatalogSourceCheck}>
                    <label className="settings-field">
                      <span>Проверка источников: что реально отдаёт аудио</span>
                      <input
                        type="text"
                        value={sourceCheckQuery}
                        onChange={(event) => setSourceCheckQuery(event.target.value)}
                        placeholder="Исполнитель и трек"
                      />
                    </label>
                    <button className="primary-button" type="submit" disabled={sourceCheckBusy || sourceCheckQuery.trim().length < 2}>
                      {sourceCheckBusy ? "Проверяем " + sourceCheckProgress : "Проверить"}
                    </button>
                  </form>

                  {sourceCheckSummary && (
                    <div className="source-check-summary">
                      <span>{sourceCheckSummary}</span>
                      <button type="button" className="ghost-button" onClick={() => void copySourceCheckReport()}>Скопировать отчёт</button>
                    </div>
                  )}
                  {sourceCheckNotice && <p className="source-check-notice">{sourceCheckNotice}</p>}

                  {sourceCheckRows.length > 0 && (
                    <ul className="source-check-list">
                      {sourceCheckRows.map((row) => (
                        <li className={"source-check-row state-" + row.state} key={row.sourceId}>
                          <span className="source-check-dot" />
                          <div>
                            <strong>{row.name}</strong>
                            <small>{row.host} · {row.detail}</small>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="settings-subsection">
                  <div className="settings-subhead"><Youtube size={17} /><div><strong>YouTube · источник звука</strong><span className="settings-subnote">Официальный плеер YouTube работает без окна: звук и громкость идут в общий плеер OpenMusic</span></div></div>
                  <form className="settings-inline-form" onSubmit={configureYouTube}>
                    <label className="settings-field">
                      <span>YouTube Data API v3 key · необязательно</span>
                      <input type="password" autoComplete="off" value={youtubeKeyInput} onChange={(event) => setYoutubeKeyInput(event.target.value)} placeholder={youtubeKeyConfigured ? "Ключ задан на эту сессию" : "Без ключа поиск тоже работает"} />
                    </label>
                    <button className="primary-button" type="submit" disabled={!youtubeKeyInput.trim()}>Подключить</button>
                  </form>
                  <div className="quick-source-examples">
                    <button type="button" onClick={() => { setQuery("Платина Король"); window.location.hash = "#/search"; }}>Платина — Король</button>
                    <button type="button" onClick={() => { setQuery("MORGENSHTERN Cadillac"); window.location.hash = "#/search"; }}>MORGENSHTERN — Cadillac</button>
                  </div>
                </div>

                <div className="settings-subsection">
                  <div className="settings-subhead"><AudioLines size={17} /><div><strong>SoundCloud · источник звука</strong><span className="settings-subnote">Виджет SoundCloud также отдаёт звук в общий плеер</span></div></div>
                  <a className="manage-sources-link" href="#/imports"><Link2 size={14} /> Импортировать SoundCloud <ArrowRight size={14} /></a>
                </div>

                <div className="settings-subsection">
                  <div className="settings-subhead"><AudioLines size={17} /><div><strong>Jamendo</strong></div></div>
                  <form className="settings-inline-form" onSubmit={configureJamendo}>
                    <label className="settings-field">
                      <span>Jamendo Client ID</span>
                      <input value={jamendoSettingsInput} onChange={(event) => setJamendoSettingsInput(event.target.value)} placeholder="Client ID" />
                    </label>
                    <button className="primary-button" type="submit" disabled={!jamendoSettingsInput.trim()}>Сохранить</button>
                  </form>
                </div>

                <div className="settings-subsection">
                  <div className="settings-subhead"><Server size={17} /><div><strong>OpenSubsonic / Navidrome / Subsonic</strong></div></div>
                  <form className="source-connect-form" onSubmit={(event) => { void addOpenSubsonic(event); }}>
                    <label className="settings-field"><span>Название</span><input value={openSubsonicName} onChange={(event) => setOpenSubsonicName(event.target.value)} placeholder="Мой Navidrome" /></label>
                    <label className="settings-field"><span>Адрес сервера</span><input type="url" value={openSubsonicUrl} onChange={(event) => setOpenSubsonicUrl(event.target.value)} placeholder="https://music.example.com" /></label>
                    <label className="settings-field"><span>API key</span><input type="password" autoComplete="off" value={openSubsonicKey} onChange={(event) => setOpenSubsonicKey(event.target.value)} placeholder="nds_..." /></label>
                    <button className="primary-button" type="submit" disabled={openSubsonicBusy || !openSubsonicName.trim() || !openSubsonicUrl.trim() || !openSubsonicKey.trim()}>
                      {openSubsonicBusy ? "Проверяем…" : "Проверить и подключить"}
                    </button>
                  </form>
                  {openSubsonicMessage && <p className="settings-feedback">{openSubsonicMessage}</p>}
                  <div className="connected-source-list">
                    {openSubsonicItems.map((source) => (
                      <div className="connected-source" key={source.id}>
                        <span className="source-status-dot" />
                        <div><strong>{source.name}</strong><small>{source.baseUrl}</small></div>
                        <button className="subtle-icon" onClick={() => deleteOpenSubsonic(source.id)} aria-label={"Удалить " + source.name}><Trash2 size={15} /></button>
                      </div>
                    ))}
                    {!openSubsonicItems.length && <p className="settings-empty">Пока нет подключённых серверов.</p>}
                  </div>
                </div>
              </section>

              <section className="settings-panel">
                <div className="settings-panel-title"><Link2 size={18} /><div><strong>Свои аудиоссылки</strong></div></div>
                <form className="source-connect-form custom-audio-form" onSubmit={addCustomAudio}>
                  <label className="settings-field"><span>Название трека</span><input value={directTitle} onChange={(event) => setDirectTitle(event.target.value)} placeholder="Название" /></label>
                  <label className="settings-field"><span>Исполнитель</span><input value={directArtist} onChange={(event) => setDirectArtist(event.target.value)} placeholder="Исполнитель" /></label>
                  <label className="settings-field"><span>Прямая ссылка на аудио</span><input type="url" value={directUrl} onChange={(event) => setDirectUrl(event.target.value)} placeholder="https://example.com/track.mp3" /></label>
                  <label className="settings-field"><span>Страница источника (необязательно)</span><input type="url" value={directSourcePage} onChange={(event) => setDirectSourcePage(event.target.value)} placeholder="https://example.com/track" /></label>
                  <button className="primary-button" type="submit" disabled={!directTitle.trim() || !directArtist.trim() || !directUrl.trim()}>Добавить в каталог</button>
                </form>
                {directSourceMessage && <p className="settings-feedback">{directSourceMessage}</p>}
                <div className="connected-source-list">
                  {directAudioItems.map((source) => (
                    <div className="connected-source" key={source.id}>
                      <span className="source-status-dot ready" />
                      <div><strong>{source.title}</strong><small>{source.artist} · {source.sourceUrl}</small></div>
                      <button className="subtle-icon" onClick={() => deleteCustomAudio(source.id)} aria-label={"Удалить " + source.title}><Trash2 size={15} /></button>
                    </div>
                  ))}
                  {!directAudioItems.length && <p className="settings-empty">Свои прямые аудиоссылки.</p>}
                </div>
              </section>

              <section className="settings-panel">
                <div className="settings-panel-title"><ShieldCheck size={18} /><div><strong>О приватности</strong></div></div>
              </section>
            </>
          )}
        </div>
      </main>

      {/*
        No second player on screen: the official YouTube / SoundCloud players
        run inside this off-screen sink and feed the dock at the bottom. The
        source attribution stays in Настройки → Источники.
      */}
      <div className="embed-sink" ref={embedHostRef} aria-hidden="true" />

      <audio
        ref={audioRef}
        preload="auto"
        onPlay={() => setStreamStatus((status) => (status === "connecting" ? "playing" : status))}
        onTimeUpdate={(event) => {
          const time = event.currentTarget.currentTime;
          setPlaybackTime(time);
          const watch = playbackWatchRef.current;
          if (watch) watch.maxSeconds = Math.max(watch.maxSeconds, time);
        }}
        onLoadedMetadata={(event) => {
          const duration = event.currentTarget.duration;
          setPlaybackDuration(Number.isFinite(duration) ? duration : (currentFullTrack?.durationMs ?? 0) / 1000);
        }}
        onEnded={() => {
          setStreamStatus("paused");
          recordListeningEvent(selectedTrack.id, "finish", 1);
          if (playbackWatchRef.current) playbackWatchRef.current.recorded = true;
          // Continuous listening: queue first, then the running wave.
          window.setTimeout(() => {
            advanceToNext();
          }, 350);
        }}
        onError={() => {
          if (streamStatus !== "playing" || !currentFullTrack || (currentFullTrack.playbackKind && currentFullTrack.playbackKind !== "audio")) return;
          const failedProvider = currentFullTrack.providerId;
          const fallback = getEquivalentFullTrackCandidates(currentFullTrack, providerResults.tracks)
            .find((candidate) => candidate.providerId !== failedProvider);
          if (fallback) void playFullTrack(fallback, providerResults.tracks, [failedProvider]);
          else if (wavePlayRef.current) {
            setStreamMessage("Поток прервался · переключаем волну");
            playNextWaveTrack();
          } else {
            setStreamStatus("error");
            setStreamMessage("Поток прервался, подходящего резервного источника не найдено");
          }
        }}
      />

      {nowPlayingOpen && (
        <section className={"now-playing np-size-" + npCoverSize} role="dialog" aria-modal="true" aria-label="Сейчас играет">
          {displayCover && (
            <div
              className="np-backdrop"
              style={{ backgroundImage: "url(" + displayCover + ")" }}
              aria-hidden="true"
            />
          )}
          <div className="np-body">
            <header className="np-bar">
              <button className="np-icon" onClick={() => setNowPlayingOpen(false)} aria-label="Свернуть плеер">
                <ChevronDown size={22} />
              </button>
              <div className="np-bar-title">
                <span>Сейчас играет</span>
                <strong>{currentFullTrack?.providerName ?? "OpenMusic"}</strong>
              </div>
              <button className={"np-icon" + (queueOpen ? " active" : "")} onClick={() => setQueueOpen((value) => !value)} aria-label="Очередь">
                <ListMusic size={20} />
              </button>
            </header>

            <div className="np-extra">
              <label
                className="np-chip"
                title={embedIsActive() ? "Устройство вывода доступно для локальных файлов" : "Устройство вывода звука"}
              >
                <Volume2 size={13} />
                <select
                  className="np-device"
                  value={outputDeviceId}
                  onChange={(event) => selectOutputDevice(event.target.value)}
                  disabled={!canSwitchOutput || embedIsActive()}
                  aria-label="Устройство вывода"
                >
                  <option value="default">По умолчанию</option>
                  {outputDevices.map((device) => (
                    <option key={device.id} value={device.id}>{device.label}</option>
                  ))}
                </select>
              </label>
              <button className="np-chip" onClick={cycleCoverSize} title="Размер обложки">
                Обложка: {npCoverSize === "s" ? "S" : npCoverSize === "l" ? "L" : "M"}
              </button>
            </div>

            <div className="np-stage">
              <div className={"np-orbit" + (streamStatus === "playing" ? " is-playing" : "")}>
                <span className="np-ring" aria-hidden="true" />
                <span className="np-orb" aria-hidden="true" />
                <RemoteCover
                  artist={displayArtist}
                  title={displayTitle}
                  knownUrl={displayCover}
                  className="np-cover"
                />
              </div>
            </div>

            <div className="np-meta">
              <h2>{displayTitle}</h2>
              <p>{displayArtist}</p>
              {(streamStatus === "error" || streamStatus === "connecting") && streamMessage && (
                <span className={"np-note" + (streamStatus === "error" ? " is-error" : "")}>{streamMessage}</span>
              )}
            </div>

            <div className="np-progress">
              <input
                type="range"
                min={0}
                max={Math.max(1, playbackDuration)}
                step={0.1}
                value={Math.min(playbackTime, playbackDuration || 0)}
                disabled={!currentFullTrack || !Number.isFinite(playbackDuration) || playbackDuration <= 0}
                onChange={(event) => seekPlayback(Number(event.target.value))}
                aria-label="Позиция воспроизведения"
              />
              <div className="np-times">
                <span>{formatDuration(playbackTime * 1000)}</span>
                <span>{formatDuration((playbackDuration || 0) * 1000)}</span>
              </div>
            </div>

            <div className="np-controls">
              <button
                className={"np-side" + (likedIds.includes(playerTrackId) ? " active" : "")}
                onClick={() => toggleLike(playerTrackId)}
                aria-label="Нравится"
              >
                <Heart size={20} fill={likedIds.includes(playerTrackId) ? "currentColor" : "none"} />
              </button>
              <button className="np-skip" onClick={playPreviousTrack} aria-label="Предыдущий трек">
                <SkipBack size={26} fill="currentColor" />
              </button>
              <button
                className="np-play"
                onClick={togglePlayback}
                disabled={!currentFullTrack || streamStatus === "connecting" || currentFullTrack.playbackKind === "site"}
                aria-label={streamStatus === "playing" ? "Пауза" : "Воспроизвести"}
              >
                {streamStatus === "playing" ? <Pause size={30} fill="currentColor" /> : <Play size={30} fill="currentColor" />}
              </button>
              <button className="np-skip" onClick={() => { advanceToNext(); }} aria-label="Следующий трек">
                <SkipForward size={26} fill="currentColor" />
              </button>
              <button
                className={"np-side" + (dislikedIds.includes(playerTrackId) ? " active-dislike" : "")}
                onClick={() => dislikeTrack(playerTrackId)}
                aria-label="Не нравится"
              >
                <ThumbsDown size={20} />
              </button>
              <button className="np-side" onClick={() => setVolumePercent((value) => (value > 0 ? 0 : 80))} aria-label="Выключить звук">
                {volumePercent === 0 ? <VolumeX size={20} /> : volumePercent < 50 ? <Volume1 size={20} /> : <Volume2 size={20} />}
              </button>
            </div>

            <label className="np-volume">
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={volumePercent}
                onChange={(event) => setVolumePercent(Number(event.target.value))}
                aria-label="Громкость"
              />
            </label>
          </div>
        </section>
      )}

      {waveSettingsOpen && (
        <>
          <button className="drawer-scrim" onClick={() => setWaveSettingsOpen(false)} aria-label="Закрыть настройки волны" />
          <aside className="wave-drawer" role="dialog" aria-modal="true" aria-label="Настроить Мою волну">
            <header className="wd-head">
              <h2>Настроить Мою волну</h2>
              <div className="wd-head-actions">
                <button className="wd-icon" onClick={() => setRotation((value) => value + 1)} aria-label="Обновить волну" title="Обновить">
                  <RotateCcw size={15} />
                </button>
                <button className="wd-icon" onClick={() => setWaveSettingsOpen(false)} aria-label="Закрыть">
                  <X size={15} />
                </button>
              </div>
            </header>

            <div className="wd-scroll">
              <section className="wd-section">
                <h3>Под занятие</h3>
                <div className="wd-chips">
                  {WAVE_ACTIVITIES.map((item) => {
                    const Icon = item.icon;
                    const active = waveActivity === item.id;
                    return (
                      <button
                        key={item.id}
                        className={"wd-chip" + (active ? " active" : "")}
                        aria-pressed={active}
                        onClick={() => setWaveActivity(active ? null : item.id)}
                      >
                        <Icon size={14} /> {item.label}
                      </button>
                    );
                  })}
                </div>
              </section>

              <section className="wd-section">
                <h3>По характеру</h3>
                <div className="wd-tiles">
                  {WAVE_CHARACTERS.map((item) => {
                    const Icon = item.icon;
                    const active = waveMode === item.id;
                    return (
                      <button
                        key={item.id}
                        className={"wd-tile" + (active ? " active" : "")}
                        aria-pressed={active}
                        title={item.hint}
                        onClick={() => selectWaveMode(item.id)}
                      >
                        <span className="wd-tile-icon"><Icon size={19} /></span>
                        {item.label}
                      </button>
                    );
                  })}
                </div>
              </section>

              <section className="wd-section">
                <h3>По настроению</h3>
                <div className="wd-moods">
                  {WAVE_MOODS.map((item) => {
                    const active = mood === item.id;
                    return (
                      <button
                        key={item.id}
                        className={"wd-mood" + (active ? " active" : "")}
                        aria-pressed={active}
                        onClick={() => setMood(active ? "" : item.id)}
                      >
                        <span className="wd-swatch" style={{ background: item.color }} />
                        {item.label}
                      </button>
                    );
                  })}
                </div>
              </section>

              <section className="wd-section">
                <h3>По годам</h3>
                <div className="wd-chips">
                  {WAVE_YEARS.map((item) => (
                    <button
                      key={item.id}
                      className={"wd-chip" + (waveYears === item.id ? " active" : "")}
                      aria-pressed={waveYears === item.id}
                      onClick={() => setWaveYears(item.id)}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </section>

              <p className="wd-note">
                Настройки влияют на подбор: занятие поднимает треки нужного настроения,
                характер меняет баланс вкуса и новизны, годы отсекают каталог.
              </p>
            </div>

            <footer className="wd-foot">
              <button className="wd-reset" onClick={resetWaveSettings}>Сбросить</button>
              <button
                className="wd-apply"
                onClick={() => { setWaveSettingsOpen(false); startWavePlayback(); }}
              >
                <Play size={15} fill="currentColor" /> Включить волну
              </button>
            </footer>
          </aside>
        </>
      )}

      <footer className="player-bar">
        <span
          className="player-progress-edge"
          style={{ width: (playbackDuration > 0 ? Math.min(100, (playbackTime / playbackDuration) * 100) : 0) + "%" }}
          aria-hidden="true"
        />
        <div
          className="player-track"
          role="button"
          tabIndex={0}
          onClick={() => setNowPlayingOpen(true)}
          onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") setNowPlayingOpen(true); }}
          aria-label="Открыть плеер"
        >
          {displayCover ? (
            <img className="player-cover remote-player-cover" src={displayCover} alt="" />
          ) : currentFullTrack ? (
            <div className="player-cover remote-player-fallback"><AudioLines size={20} /></div>
          ) : <CoverArt track={selectedTrack} className="player-cover" />}
          <div className={"player-equalizer" + (streamStatus === "playing" ? " active" : "")} aria-hidden="true" ref={equalizerRef}>
            <span /><span /><span /><span /><span /><span /><span />
          </div>
          <div className="player-track-copy">
            <strong>{displayTitle}</strong>
            <span>{displayArtist}</span>
            {(streamStatus === "error" || streamStatus === "connecting") && streamMessage && (
              <span className={"player-note" + (streamStatus === "error" ? " is-error" : "")}>{streamMessage}</span>
            )}
            {catalogSiteTrack && streamStatus !== "playing" && (
              <button
                className="player-note player-note-action"
                onClick={(event) => { event.stopPropagation(); openExternalPage(catalogSiteTrack.sourceUrl); }}
              >
                Только страница трека · открыть <ExternalLink size={11} />
              </button>
            )}
          </div>
          <button
            className={"player-like" + (likedIds.includes(playerTrackId) ? " active" : "")}
            onClick={(event) => { event.stopPropagation(); toggleLike(playerTrackId); }}
            aria-label="Нравится"
          >
            <Heart size={17} fill={likedIds.includes(playerTrackId) ? "currentColor" : "none"} />
          </button>
          <button
            className={"player-like player-dislike" + (dislikedIds.includes(playerTrackId) ? " active" : "")}
            onClick={(event) => { event.stopPropagation(); dislikeTrack(playerTrackId); }}
            aria-label="Не нравится"
          >
            <ThumbsDown size={16} />
          </button>
          <ChevronUp size={15} className="player-expand" aria-hidden="true" />
        </div>

        <div className="player-center">
          <div className="player-controls">
            <button className="player-skip" onClick={playPreviousTrack} aria-label="Предыдущий трек" title="Предыдущий">
              <SkipBack size={18} fill="currentColor" />
            </button>
            <button
              className="player-play"
              onClick={togglePlayback}
              disabled={!currentFullTrack || streamStatus === "connecting" || currentFullTrack.playbackKind === "site"}
              aria-label={streamStatus === "playing" ? "Пауза" : "Воспроизвести"}
            >
              {streamStatus === "playing" ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" />}
            </button>
            <button className="player-skip" onClick={() => { advanceToNext(); }} aria-label="Следующий трек" title="Следующий">
              <SkipForward size={18} fill="currentColor" />
            </button>
          </div>
          <div className="player-progress-row">
            <span className="player-time">{formatDuration(playbackTime * 1000)}</span>
            <input
              className="player-progress"
              type="range"
              min={0}
              max={Math.max(1, playbackDuration)}
              step={0.1}
              value={Math.min(playbackTime, playbackDuration || 0)}
              disabled={!currentFullTrack || !Number.isFinite(playbackDuration) || playbackDuration <= 0}
              onChange={(event) => seekPlayback(Number(event.target.value))}
              aria-label="Позиция воспроизведения"
            />
            <span className="player-time">{formatDuration((playbackDuration || 0) * 1000)}</span>
          </div>
        </div>

        <div className="player-end">
          <label className="player-volume-control" title={"Громкость: " + volumePercent + "%"}>
            {volumePercent === 0 ? <VolumeX size={16} /> : volumePercent < 50 ? <Volume1 size={16} /> : <Volume2 size={16} />}
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={volumePercent}
              onChange={(event) => setVolumePercent(Number(event.target.value))}
              aria-label="Громкость воспроизведения"
            />
            <span>{volumePercent}%</span>
          </label>
          <button onClick={() => currentFullTrack ? addFullTrackToQueue(currentFullTrack) : addToQueue(selectedTrack, selectedVariant)} aria-label="Добавить в очередь">
            <Plus size={16} />
          </button>
          <button className={queueOpen ? "active" : ""} onClick={() => setQueueOpen((value) => !value)} aria-label="Открыть очередь">
            <ListMusic size={18} /><span>{queue.length}</span>
          </button>
        </div>
      </footer>

      {queueOpen && (
        <aside className="queue-drawer">
          <div className="queue-drawer-head"><h2>Очередь</h2><button className="icon-button" onClick={() => setQueueOpen(false)} aria-label="Закрыть"><X size={17} /></button></div>
          {queue.length === 0 ? <div className="queue-empty">Очередь пуста</div> : queue.map((item, index) => {
            if (item.sourceTrack) {
              const sourceTrack = item.sourceTrack;
              return (
                <div className="queue-drawer-row" key={item.trackId + index}>
                  <button onClick={() => playUserTrack(sourceTrack)}><strong>{sourceTrack.title}</strong><span>{sourceTrack.artist} · {sourceTrack.providerName}</span></button>
                  <button className="icon-button" onClick={() => setQueue((items) => items.filter((_, itemIndex) => itemIndex !== index))} aria-label="Убрать из очереди"><X size={14} /></button>
                </div>
              );
            }

            const track = tracks.find((entry) => entry.id === item.trackId);
            const variant = track?.variants.find((entry) => entry.id === item.variantId);
            if (!track || !variant) return null;
            return (
              <div className="queue-drawer-row" key={item.trackId + item.variantId + index}>
                <button onClick={() => selectTrack(track, variant)}><strong>{track.title}</strong><span>{track.artist} · {variant.name}</span></button>
                <button className="icon-button" onClick={() => setQueue((items) => items.filter((_, itemIndex) => itemIndex !== index))} aria-label="Убрать из очереди"><X size={14} /></button>
              </div>
            );
          })}
        </aside>
      )}

      <nav className="mobile-nav" aria-label="Основная навигация">
        {[
          { label: "Главная", page: "discover" as Page, href: "#/discover", icon: Home },
          { label: "Моя волна", page: "wave" as Page, href: "#/wave", icon: Waves },
          { label: "Чарт", page: "charts" as Page, href: "#/charts", icon: Trophy },
          { label: "Поиск", page: "search" as Page, href: "#/search", icon: Search },
          { label: "Музыка", page: "library" as Page, href: "#/library", icon: Library },
          { label: "Перенос", page: "imports" as Page, href: "#/imports", icon: ListMusic },
        ].map((item) => (
          <NavigationLink key={item.page} href={item.href} label={item.label} icon={item.icon} active={activePage === item.page} />
        ))}
      </nav>
    </div>
  );
}
