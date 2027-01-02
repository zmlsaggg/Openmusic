/**
 * OpenMusic taste engine — hybrid content-based + behavioral radio ranking.
 *
 * No hardcoded recommendation lists and no hash-based randomness as a ranking
 * signal. Every candidate is scored from:
 *   1. A time-decayed, weighted listening profile (likes, completions, plays,
 *      skips, dislikes, playlist additions) projected into an IDF-weighted
 *      feature space (tags, moods, genres, artists, albums, era, title tokens).
 *   2. k-nearest-neighbour similarity to the listener's positively interacted
 *      tracks (captures narrow taste clusters a centroid would flatten).
 *   3. Playlist / listening-session co-occurrence.
 *   4. A radio seed transition: cosine similarity to the current track so the
 *      station flows coherently instead of jumping at random.
 *   5. Maximal Marginal Relevance (MMR) re-ranking for diversity, artist
 *      spacing and controlled exploration.
 */

export type RecommendationCandidate = {
  id: string;
  title?: string;
  artist: string;
  album?: string;
  tags: string[];
  moods: string[];
  genres?: string[];
  popularity: number;
  year?: number;
  bpm?: number;
  localPlays?: number;
  artworkUrl?: string;
};

export type ListeningEvent = {
  trackId: string;
  type: "play" | "finish" | "skip" | "dwell" | "like" | "unlike" | "dislike" | "playlist";
  at: number;
  positionRatio?: number;
};

export type RecommendationSignals = {
  likedIds: string[];
  recentIds: string[];
  dislikedIds: string[];
  playlistIds?: string[];
  playCounts?: Record<string, number>;
  playlistMemberships?: string[][];
  events?: ListeningEvent[];
  now?: number;
};

/**
 * Wave modes are listener-facing switches, not decoration:
 * - for-you   balanced taste profile (default)
 * - taste     purest "your taste": closest to what you actually love
 * - discover  novelty: low artist/popularity bias, high exploration
 * - familiar  trusted rotation: artists you already return to
 * - radio     continuous similarity walk from the current seed
 */
export type WaveMode = "for-you" | "taste" | "discover" | "familiar" | "radio";

export type RecommendationOptions = {
  mood?: string;
  limit?: number;
  rotation?: number;
  seedTrackId?: string;
  mode?: "wave" | "radio";
  waveMode?: WaveMode;
  /** Soft preference list (the wave's «под занятие» presets). */
  preferredMoods?: string[];
  excludeIds?: string[];
  exploration?: number;
};

export type RankedRecommendation<T> = {
  track: T;
  score: number;
  reason: string;
  similarity?: number;
};

type SparseVector = Map<string, number>;
type Scored<T> = {
  track: T;
  score: number;
  relevance: number;
  similarity: number;
  reason: string;
  sharedFeatures: string[];
};

const HALF_LIFE_DAYS = 24;
const DAY_MS = 86_400_000;

const EVENT_WEIGHT: Record<ListeningEvent["type"], number> = {
  like: 6,
  playlist: 3.6,
  finish: 2.8,
  dwell: 1.9,
  play: 0.95,
  skip: -1.5,
  unlike: -1.5,
  dislike: -9,
};

function normalize(value: string): string {
  return value
    .normalize("NFKD")
    .toLocaleLowerCase()
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[’'`]/g, "")
    .replace(/[^a-z0-9а-яё]+/gi, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function hash(value: string): number {
  let result = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    result ^= value.charCodeAt(index);
    result = Math.imul(result, 16777619);
  }
  return result >>> 0;
}

function featureKey(prefix: string, value: string): string {
  return prefix + ":" + normalize(value);
}

function extractFeatures<T extends RecommendationCandidate>(track: T): SparseVector {
  const vector: SparseVector = new Map();
  const add = (key: string, weight: number) => {
    if (!key || weight <= 0) return;
    vector.set(key, (vector.get(key) ?? 0) + weight);
  };

  for (const tag of track.tags ?? []) add(featureKey("tag", tag), 1.45);
  for (const mood of track.moods ?? []) add(featureKey("mood", mood), 1.35);
  for (const genre of track.genres ?? []) add(featureKey("genre", genre), 1.3);
  add(featureKey("artist", track.artist), 1.9);
  if (track.album) add(featureKey("album", track.album), 0.85);
  if (track.year) add("era:" + Math.floor(track.year / 10) * 10, 0.55);
  if (track.bpm) add("tempo:" + (track.bpm < 95 ? "slow" : track.bpm < 120 ? "mid" : "fast"), 0.45);

  // For imported tracks without curated tags, title/artist words still carry
  // signal ("night", "live", "remix", "synth", "love", ...).
  const titleTokens = normalize(track.title ?? "").split(" ").filter((word) => word.length > 2);
  const tokenWeight = track.tags?.length ? 0.22 : 0.6;
  for (const token of new Set(titleTokens)) add("word:" + token, tokenWeight);

  return vector;
}

function buildIdf<T extends RecommendationCandidate>(catalogue: T[]): Map<string, number> {
  const documentFrequency = new Map<string, number>();
  for (const track of catalogue) {
    for (const key of extractFeatures(track).keys()) {
      documentFrequency.set(key, (documentFrequency.get(key) ?? 0) + 1);
    }
  }
  const total = Math.max(1, catalogue.length);
  const idf = new Map<string, number>();
  for (const [key, count] of documentFrequency) {
    idf.set(key, Math.log(1 + total / (1 + count)) / Math.log(1 + total) + 0.35);
  }
  return idf;
}

function applyIdf(vector: SparseVector, idf: Map<string, number>): SparseVector {
  const result: SparseVector = new Map();
  let normSq = 0;
  for (const [key, weight] of vector) {
    const value = weight * (idf.get(key) ?? 1);
    result.set(key, value);
    normSq += value * value;
  }
  const length = Math.sqrt(normSq) || 1;
  for (const [key, value] of result) result.set(key, value / length);
  return result;
}

function cosine(first: SparseVector, second: SparseVector): number {
  if (!first.size || !second.size) return 0;
  const [small, large] = first.size <= second.size ? [first, second] : [second, first];
  let dot = 0;
  for (const [key, value] of small) {
    const other = large.get(key);
    if (other) dot += value * other;
  }
  return Math.max(-1, Math.min(1, dot));
}

function topSharedFeatures(first: SparseVector, second: SparseVector, limit = 2): string[] {
  const shared: Array<{ label: string; value: number }> = [];
  for (const [key, value] of first) {
    const other = second.get(key);
    if (!other) continue;
    const separator = key.indexOf(":");
    const prefix = key.slice(0, separator);
    if (prefix === "artist" || prefix === "album" || prefix === "word" || prefix.startsWith("era") || prefix.startsWith("tempo")) continue;
    shared.push({ label: key.slice(separator + 1), value: value * other });
  }
  return shared
    .sort((a, b) => b.value - a.value)
    .slice(0, limit)
    .map((item) => item.label);
}

function timeDecay(at: number, now: number): number {
  const ageDays = Math.max(0, (now - at) / DAY_MS);
  return Math.exp(-ageDays / HALF_LIFE_DAYS);
}

function buildTrackWeights<T extends RecommendationCandidate>(
  catalogue: T[],
  signals: RecommendationSignals,
): Map<string, number> {
  const byId = new Map(catalogue.map((track) => [track.id, track]));
  const now = signals.now ?? Date.now();
  const weights = new Map<string, number>();
  const add = (id: string, value: number) => weights.set(id, Math.max(-12, Math.min(12, (weights.get(id) ?? 0) + value)));

  if (signals.events?.length) {
    for (const event of signals.events) {
      if (!byId.has(event.trackId)) continue;
      const decay = timeDecay(event.at, now);
      if (decay < 0.03) continue;
      let weight = EVENT_WEIGHT[event.type] * decay;
      if (event.type === "skip" && event.positionRatio !== undefined && event.positionRatio > 0.65) weight *= 0.3;
      add(event.trackId, weight);
    }
  } else {
    // Backwards-compatible path when a caller only supplies id lists.
    for (const id of signals.likedIds) add(id, EVENT_WEIGHT.like);
    for (const id of signals.playlistIds ?? []) add(id, EVENT_WEIGHT.playlist);
    signals.recentIds.slice(0, 24).forEach((id, index) => {
      add(id, EVENT_WEIGHT.finish / (1 + index * 0.18));
    });
  }

  for (const [id, count] of Object.entries(signals.playCounts ?? {})) {
    if (!byId.has(id) || !Number.isFinite(count) || count <= 0) continue;
    add(id, Math.min(5.5, Math.log2(count + 1) * 1.25));
  }
  for (const id of signals.dislikedIds) {
    if (byId.has(id)) add(id, -9);
  }
  for (const id of signals.likedIds) {
    if (byId.has(id) && (weights.get(id) ?? 0) < 3) add(id, 3.5);
  }
  return weights;
}

function combineVectors(vectors: Array<{ vector: SparseVector; weight: number }>): SparseVector {
  const combined: SparseVector = new Map();
  for (const { vector, weight } of vectors) {
    if (weight <= 0) continue;
    for (const [key, value] of vector) {
      combined.set(key, (combined.get(key) ?? 0) + value * weight);
    }
  }
  let normSq = 0;
  for (const value of combined.values()) normSq += value * value;
  const length = Math.sqrt(normSq) || 1;
  for (const [key, value] of combined) combined.set(key, value / length);
  return combined;
}

function buildCooccurrence(signals: RecommendationSignals): Map<string, Set<string>> {
  const graph = new Map<string, Set<string>>();
  const link = (a: string, b: string) => {
    if (a === b) return;
    if (!graph.has(a)) graph.set(a, new Set());
    if (!graph.has(b)) graph.set(b, new Set());
    graph.get(a)!.add(b);
    graph.get(b)!.add(a);
  };

  for (const membership of signals.playlistMemberships ?? []) {
    for (let index = 0; index < membership.length; index += 1) {
      for (let other = index + 1; other < Math.min(membership.length, index + 12); other += 1) {
        link(membership[index], membership[other]);
      }
    }
  }

  const events = [...(signals.events ?? [])].sort((first, second) => first.at - second.at);
  for (let index = 1; index < events.length; index += 1) {
    const previous = events[index - 1];
    const current = events[index];
    if (current.at - previous.at < 30 * 60_000 && previous.type !== "skip" && current.type !== "skip") {
      link(previous.trackId, current.trackId);
    }
  }
  return graph;
}

function readableLabel(feature: string): string {
  const colon = feature.indexOf(":");
  return colon >= 0 ? feature.slice(colon + 1) : feature;
}

function buildReason(
  shared: string[],
  seedTitle: string | undefined,
  artist: string,
  artistScore: number,
  cooccurrence: boolean,
  coldStart: boolean,
  exploration: boolean,
  mood: string | undefined,
): string {
  if (shared.length) {
    const prefix = seedTitle ? `Похоже на «${seedTitle}»` : "В твоём звучании";
    return `${prefix}: ${shared.join(" · ")}`;
  }
  if (cooccurrence) return "Встречается рядом с твоими треками";
  if (artistScore > 0.6) return `Больше от ${artist}`;
  if (exploration) return "Открытие за пределами обычного вкуса";
  if (mood) return "Ближе к выбранному настроению";
  if (coldStart) return "Сильный трек для начала волны";
  return "Подходит к твоей волне";
}

export function getTasteTags<T extends RecommendationCandidate>(
  catalogue: T[],
  signals: RecommendationSignals,
  limit = 5,
): string[] {
  const byId = new Map(catalogue.map((track) => [track.id, track]));
  const affinity = new Map<string, number>();
  const weights = buildTrackWeights(catalogue, signals);
  const idf = buildIdf(catalogue);

  for (const [id, weight] of weights) {
    if (weight <= 0.15) continue;
    const track = byId.get(id);
    if (!track) continue;
    for (const key of extractFeatures(track).keys()) {
      const separator = key.indexOf(":");
      const prefix = key.slice(0, separator);
      if (prefix !== "tag" && prefix !== "mood" && prefix !== "genre") continue;
      const label = readableLabel(key);
      affinity.set(label, (affinity.get(label) ?? 0) + weight * (idf.get(key) ?? 1));
    }
  }

  return [...affinity.entries()]
    .filter(([, weight]) => weight > 0.2)
    .sort((first, second) => second[1] - first[1])
    .slice(0, limit)
    .map(([label]) => label);
}

function mmrSelect<T extends RecommendationCandidate>(
  scored: Scored<T>[],
  limit: number,
  vectors: Map<string, SparseVector>,
  options: { exploration: number; nowSeed: number },
): Scored<T>[] {
  const remaining = [...scored];
  const selected: Scored<T>[] = [];
  const artistCounts = new Map<string, number>();
  const featureCounts = new Map<string, number>();
  const lambda = 0.34;

  while (remaining.length && selected.length < limit) {
    let bestIndex = 0;
    let bestValue = Number.NEGATIVE_INFINITY;
    const lastSelected = selected[selected.length - 1];

    for (let index = 0; index < remaining.length; index += 1) {
      const item = remaining[index];
      const artist = normalize(item.track.artist);
      const artistCount = artistCounts.get(artist) ?? 0;
      const vector = vectors.get(item.track.id);

      let maxSimilarity = 0;
      for (const chosen of selected) {
        const similarity = cosine(vector ?? new Map(), vectors.get(chosen.track.id) ?? new Map());
        if (similarity > maxSimilarity) maxSimilarity = similarity;
      }

      const adjacentArtistPenalty = lastSelected && normalize(lastSelected.track.artist) === artist ? 2.4 : 0;
      const artistCapPenalty = artistCount === 0 ? 0 : artistCount === 1 ? 1.1 : 4.5;
      const featureSaturation = item.sharedFeatures.reduce(
        (sum, label) => sum + Math.min(3, featureCounts.get(normalize(label)) ?? 0) * 0.16,
        0,
      );
      const tieBreak = (hash(item.track.id + ":" + options.nowSeed + ":" + selected.length) % 1000) / 100000;
      // MMR balances relevance against redundancy with already-selected tracks.
      const mmr = (1 - lambda) * item.relevance - lambda * maxSimilarity * 3.6;
      const value = mmr - artistCapPenalty - adjacentArtistPenalty - featureSaturation + tieBreak;

      if (value > bestValue) {
        bestValue = value;
        bestIndex = index;
      }
    }

    const [chosen] = remaining.splice(bestIndex, 1);
    selected.push(chosen);
    const artist = normalize(chosen.track.artist);
    artistCounts.set(artist, (artistCounts.get(artist) ?? 0) + 1);
    for (const label of chosen.sharedFeatures) {
      const key = normalize(label);
      featureCounts.set(key, (featureCounts.get(key) ?? 0) + 1);
    }
  }
  return selected;
}

type WaveModeTuning = {
  taste: number;
  neighbours: number;
  seed: number;
  cooccurrence: number;
  artist: number;
  popularity: number;
  exploration?: number;
  novelty?: number;
};

const WAVE_MODE_TUNING: Record<WaveMode, WaveModeTuning> = {
  "for-you": { taste: 1, neighbours: 1, seed: 1, cooccurrence: 1, artist: 1, popularity: 1 },
  taste: { taste: 1.35, neighbours: 1.25, seed: 0, cooccurrence: 1.3, artist: 1.1, popularity: 0.35, exploration: 0.02 },
  discover: { taste: 1.05, neighbours: 0.9, seed: 0.4, cooccurrence: 0.5, artist: 0.15, popularity: 0.45, exploration: 0.55, novelty: 1.5 },
  familiar: { taste: 1, neighbours: 1.1, seed: 1.1, cooccurrence: 1.4, artist: 1.9, popularity: 1.35, exploration: 0.05 },
  radio: { taste: 1, neighbours: 1, seed: 1, cooccurrence: 1, artist: 1, popularity: 1 },
};

export function recommendTracks<T extends RecommendationCandidate>(
  catalogue: T[],
  signals: RecommendationSignals,
  options: RecommendationOptions = {},
): RankedRecommendation<T>[] {
  const { mood, limit = 12, rotation = 0, mode = "wave", excludeIds = [] } = options;
  const preferredMoods = (options.preferredMoods ?? []).map(normalize);
  if (!catalogue.length) return [];

  const byId = new Map(catalogue.map((track) => [track.id, track]));
  const idf = buildIdf(catalogue);
  const vectors = new Map<string, SparseVector>();
  for (const track of catalogue) vectors.set(track.id, applyIdf(extractFeatures(track), idf));

  const weights = buildTrackWeights(catalogue, signals);
  const positive = [...weights.entries()]
    .filter(([id, weight]) => weight > 0.4 && byId.has(id))
    .sort((first, second) => second[1] - first[1]);
  const disliked = new Set(signals.dislikedIds);
  const excluded = new Set(excludeIds);
  const recent = new Map(signals.recentIds.map((id, index) => [id, index]));
  const cooccurrence = buildCooccurrence(signals);

  const tasteVector = combineVectors(
    positive.map(([id, weight]) => ({ vector: vectors.get(id)!, weight })),
  );
  const positiveNeighbours = positive.slice(0, 12);
  const artistAffinity = new Map<string, number>();
  const artistAvoidance = new Map<string, number>();
  for (const [id, weight] of positive) {
    const artist = normalize(byId.get(id)!.artist);
    artistAffinity.set(artist, (artistAffinity.get(artist) ?? 0) + Math.min(5, weight));
  }
  for (const id of signals.dislikedIds) {
    const track = byId.get(id);
    if (track) {
      const artist = normalize(track.artist);
      artistAvoidance.set(artist, (artistAvoidance.get(artist) ?? 0) + 1);
    }
  }

  const seedId = options.seedTrackId && byId.has(options.seedTrackId)
    ? options.seedTrackId
    : mode === "radio"
      ? signals.recentIds.find((id) => byId.has(id))
      : undefined;
  const seedTrack = seedId ? byId.get(seedId) : undefined;
  const seedVector = seedId ? vectors.get(seedId) : undefined;

  const hasTasteProfile = positive.length > 0;
  const waveMode: WaveMode = options.waveMode ?? (mode === "radio" ? "radio" : "for-you");
  const modeTuning = WAVE_MODE_TUNING[waveMode];
  const defaultExploration = modeTuning.exploration ?? (hasTasteProfile ? 0.16 : 0.3);
  const exploration = Math.max(0, Math.min(1, options.exploration ?? defaultExploration));
  const targetMood = mood ? normalize(mood) : "";
  const eligible = catalogue.filter((track) =>
    !disliked.has(track.id) &&
    !excluded.has(track.id) &&
    (track.id === seedId || (!signals.likedIds.includes(track.id) && !signals.recentIds.slice(0, 3).includes(track.id))),
  );
  const moodFiltered = targetMood
    ? eligible.filter((track) => track.moods.some((value) => normalize(value) === targetMood))
    : eligible;
  const pool = moodFiltered.length ? moodFiltered : eligible;

  const scored: Scored<T>[] = pool.map((track) => {
    const vector = vectors.get(track.id)!;
    const artist = normalize(track.artist);

    const tasteSimilarity = cosine(vector, tasteVector);
    const neighbourSimilarity = positiveNeighbours.length
      ? positiveNeighbours.reduce(
          (sum, [id, weight]) => sum + Math.max(0, cosine(vector, vectors.get(id)!)) * Math.min(5, weight),
          0,
        ) / positiveNeighbours.reduce((sum, [, weight]) => sum + Math.min(5, weight), 0)
      : 0;
    const seedSimilarity = seedVector ? cosine(vector, seedVector) : 0;
    const sharedWithSeed = seedVector ? topSharedFeatures(vector, seedVector) : [];
    const sharedWithTaste = topSharedFeatures(vector, tasteVector);

    let cooccurrenceScore = 0;
    let cooccurrenceHit = false;
    for (const [id, weight] of positive.slice(0, 20)) {
      if (cooccurrence.get(id)?.has(track.id)) {
        cooccurrenceScore += Math.min(1.5, 0.35 + weight * 0.12);
        cooccurrenceHit = true;
      }
    }

    const artistScore = Math.min(6, Math.log2(1 + (artistAffinity.get(artist) ?? 0)) * 1.35 * modeTuning.artist);
    const avoidance = artistAvoidance.get(artist) ?? 0;
    const recentIndex = recent.get(track.id);
    const repeatPenalty = recentIndex === undefined ? 0 : Math.max(1.1, 4.5 - recentIndex * 0.22);
    const popularity = Math.max(0, Math.min(100, track.popularity)) / 100;
    const qualityPrior = Math.log2(1 + popularity * 100) * (hasTasteProfile ? 0.24 : 0.62) * modeTuning.popularity;
    const noveltyBonus = modeTuning.novelty && !recent.has(track.id) && !(artistAffinity.get(artist) ?? 0)
      ? modeTuning.novelty
      : 0;
    const playBoost = Math.min(1.8, Math.log2((track.localPlays ?? 0) + 1) * 0.36);

    const moodBonus = targetMood && track.moods.some((value) => normalize(value) === targetMood) ? 1.8 : 0;
    // An activity preset is a nudge, not a hard filter: it lifts matching moods
    // without hiding everything else the listener might want.
    const preferredBonus = preferredMoods.length && track.moods.some((value) => preferredMoods.includes(normalize(value)))
      ? 1.35
      : 0;
    // Small deterministic spread keeps ties from always resolving in catalogue order.
    const jitter = (hash(track.id + ":" + seedId) % 1000) / 1000 * 0.18;

    const components = hasTasteProfile
      ? {
          taste: tasteSimilarity * (mode === "radio" ? 3.6 : 5.2) * modeTuning.taste,
          neighbours: neighbourSimilarity * 2.6 * modeTuning.neighbours,
          seed: seedSimilarity * (mode === "radio" ? 4.8 : 1.2) * modeTuning.seed,
          cooccurrence: Math.min(1.8, cooccurrenceScore) * modeTuning.cooccurrence,
          artist: artistScore * 0.55,
          prior: qualityPrior + playBoost,
        }
      : {
          taste: 0,
          neighbours: 0,
          seed: seedSimilarity * 2.2,
          cooccurrence: 0,
          artist: 0,
          prior: qualityPrior + playBoost,
        };

    const isExploration = hasTasteProfile && tasteSimilarity < 0.16 && popularity < 0.75;
    const explorationBonus = isExploration ? exploration * 0.65 : 0;
    const relevance =
      components.taste +
      components.neighbours +
      components.seed +
      components.cooccurrence +
      components.artist +
      components.prior +
      moodBonus +
      preferredBonus +
      noveltyBonus +
      explorationBonus -
      avoidance * 4.2 -
      repeatPenalty +
      jitter;

    // Attribute the row to whichever signal actually drove it: the radio seed
    // when the transition is strong, the listener's taste profile otherwise.
    const seedDriven = Boolean(seedTrack) && seedSimilarity >= Math.max(0.12, tasteSimilarity * 0.9);
    const shared = seedDriven
      ? sharedWithSeed
      : sharedWithTaste.length
        ? sharedWithTaste
        : sharedWithSeed;

    const reason = buildReason(
      shared,
      seedDriven ? seedTrack?.title : undefined,
      track.artist,
      artistScore,
      cooccurrenceHit,
      !hasTasteProfile,
      isExploration,
      mood ?? undefined,
    );

    return {
      track,
      score: relevance,
      relevance,
      similarity: seedVector ? Math.max(0, seedSimilarity) : Math.max(0, tasteSimilarity),
      reason,
      sharedFeatures: shared,
    };
  }).sort((first, second) => second.relevance - first.relevance);

  if (!scored.length) {
    return catalogue
      .filter((track) => !disliked.has(track.id) && !excluded.has(track.id))
      .sort((first, second) => second.popularity - first.popularity)
      .slice(0, limit)
      .map((track) => ({ track, score: track.popularity, reason: "Популярное в каталоге" }));
  }

  const diverse = mmrSelect(scored, Math.min(limit, scored.length), vectors, {
    exploration,
    nowSeed: signals.now ?? Date.now(),
  });

  const normalizedRotation = ((rotation % Math.max(1, diverse.length)) + diverse.length) % Math.max(1, diverse.length);
  const rotated = normalizedRotation
    ? [...diverse.slice(normalizedRotation), ...diverse.slice(0, normalizedRotation)]
    : diverse;

  return rotated.map(({ track, score, similarity, reason }) => ({ track, score, similarity, reason }));
}

/**
 * Continuous radio queue: start from a seed track and walk the similarity
 * graph, re-seeding every step so consecutive transitions stay coherent while
 * MMR and artist spacing prevent a loop of one artist or one genre.
 */
export function buildRadioQueue<T extends RecommendationCandidate>(
  catalogue: T[],
  signals: RecommendationSignals,
  options: Omit<RecommendationOptions, "mode"> & { seedTrackId: string },
): RankedRecommendation<T>[] {
  const seed = catalogue.find((track) => track.id === options.seedTrackId);
  if (!seed) return recommendTracks(catalogue, signals, { ...options, mode: "radio" });

  const limit = Math.min(options.limit ?? 20, Math.max(1, catalogue.length - 1));
  const chosen: RankedRecommendation<T>[] = [{ track: seed, score: 10, reason: "Сейчас играет · точка старта", similarity: 1 }];
  const used = new Set<string>([seed.id, ...(options.excludeIds ?? [])]);

  for (let step = 0; step < limit; step += 1) {
    const previous = chosen[chosen.length - 1].track;
    const next = recommendTracks(catalogue, signals, {
      ...options,
      mode: "radio",
      limit: 1,
      seedTrackId: previous.id,
      excludeIds: [...used],
    })[0];
    if (!next) break;
    used.add(next.track.id);
    chosen.push(next);
  }
  return chosen;
}
