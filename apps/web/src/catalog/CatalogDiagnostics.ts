/**
 * Per-source health check for the catalogue network.
 *
 * "Ничего не нашлось" says nothing about *which* of the enabled catalogues are
 * down, blocked by a bot check, or answering without any audio. This runs the
 * real search path (same transport, same parser, same track-page hop as
 * playback) against every enabled source and reports what each one produced:
 *
 *   audio   — the results markup already contains a playable file;
 *   page    — the track page publishes the file, we just have to read it;
 *   empty   — cards but no audio anywhere (or nothing parsed at all);
 *   blocked — the source refused us (HTTP error, robots.txt, no search path);
 *   skipped — the transport is not available in this build.
 */

import type { CatalogAggregatorService } from "./CatalogAggregatorService";
import { CATALOG_SEARCH_SOURCES, searchOneCatalog } from "./CatalogNetworkSearch";
import { fetchCatalogPage } from "./catalogPage";
import { filesFromTrackPage } from "./pageMedia";

export type DiagnosticState = "audio" | "page" | "empty" | "blocked" | "skipped";

export type CatalogSourceDiagnostic = {
  sourceId: string;
  name: string;
  host: string;
  state: DiagnosticState;
  detail: string;
  cards: number;
  pageUrl?: string;
};

const CONCURRENCY = 4;

function cardsLabel(count: number): string {
  const last = count % 10;
  const lastTwo = count % 100;
  if (last === 1 && lastTwo !== 11) return count + " карточка";
  if (last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14)) return count + " карточки";
  return count + " карточек";
}

function cardPageUrl(track: { sources: Array<{ platform?: string; url?: string }> }): string | undefined {
  return track.sources.find(
    (source) => source.platform === "mp3-archive" && Boolean(source.url) && /^https?:\/\//i.test(source.url ?? ""),
  )?.url;
}

async function diagnoseOne(
  sourceId: string,
  query: string,
  aggregator: CatalogAggregatorService,
  signal: AbortSignal | undefined,
  checkPages: boolean,
): Promise<CatalogSourceDiagnostic> {
  const source = CATALOG_SEARCH_SOURCES.find((item) => item.id === sourceId);
  const base = {
    sourceId,
    name: source?.name ?? sourceId,
    host: source?.host ?? "",
    cards: 0,
  };

  try {
    const result = await searchOneCatalog(sourceId, query, aggregator, signal);
    if (result.skipped) {
      return { ...base, state: "skipped", detail: result.reason ?? "источник пропущен" };
    }
    if (result.silent) {
      return {
        ...base,
        state: "empty",
        detail: result.reason ?? "страница без плеера и без ссылок на треки",
      };
    }

    const cards = result.tracks.length;
    const declared = result.tracks.filter((track) =>
      track.sources.some((entry) => Boolean(entry.mediaUrl)),
    ).length;
    if (declared > 0) {
      return {
        ...base,
        cards,
        state: "audio",
        detail: cardsLabel(cards) + " · " + declared + " с файлом в вёрстке",
      };
    }

    if (checkPages && cards > 0) {
      for (const track of result.tracks.slice(0, 2)) {
        const pageUrl = cardPageUrl(track);
        if (!pageUrl) continue;
        const page = await fetchCatalogPage(pageUrl, signal);
        if (!page) continue;
        const files = await filesFromTrackPage(page.html, page.pageUrl, signal);
        if (files.length) {
          return {
            ...base,
            cards,
            state: "page",
            pageUrl,
            detail: "страница трека отдаёт файл (" + files.length + " ссылок, включая download/play)",
          };
        }
      }
    }

    return {
      ...base,
      cards,
      state: "empty",
      detail: cards
        ? cardsLabel(cards) + ", но файла нет ни в вёрстке, ни на странице трека"
        : "поиск ответил, но карточек не распознано",
    };
  } catch (error) {
    return {
      ...base,
      state: "blocked",
      detail: error instanceof Error ? error.message : "источник не ответил",
    };
  }
}

export async function diagnoseCatalogSources(
  query: string,
  aggregator: CatalogAggregatorService,
  sourceIds: string[],
  options: {
    signal?: AbortSignal;
    checkPages?: boolean;
    onProgress?: (done: number, total: number, last: CatalogSourceDiagnostic) => void;
  } = {},
): Promise<CatalogSourceDiagnostic[]> {
  const ids = [...new Set(sourceIds)];
  const total = ids.length;
  const rows: CatalogSourceDiagnostic[] = [];
  let cursor = 0;
  let done = 0;

  const worker = async () => {
    while (cursor < ids.length) {
      if (options.signal?.aborted) return;
      const index = cursor++;
      const row = await diagnoseOne(
        ids[index],
        query,
        aggregator,
        options.signal,
        options.checkPages ?? true,
      );
      rows.push(row);
      done += 1;
      options.onProgress?.(done, total, row);
    }
  };

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, ids.length) }, worker));

  // Keep the visual order of the source list rather than completion order.
  const order = new Map(ids.map((id, index) => [id, index]));
  return rows.sort((first, second) => (order.get(first.sourceId) ?? 0) - (order.get(second.sourceId) ?? 0));
}

export function summarizeDiagnostics(rows: CatalogSourceDiagnostic[]): string {
  const count = (state: DiagnosticState) => rows.filter((row) => row.state === state).length;
  return [
    "аудио: " + count("audio"),
    "через страницу трека: " + count("page"),
    "без результата: " + count("empty"),
    "недоступно: " + count("blocked"),
    "пропущено: " + count("skipped"),
  ].join(" · ");
}

export function diagnosticsToText(query: string, rows: CatalogSourceDiagnostic[]): string {
  const lines = [
    "OpenMusic · проверка источников",
    "запрос: " + query,
    "итог: " + summarizeDiagnostics(rows),
    "",
    ...rows.map((row) => [row.state, row.name, row.host, row.detail].filter(Boolean).join(" | ")),
  ];
  return lines.join("\n");
}
