export type RecommendationCandidate = {
  id: string;
  artist: string;
  tags: string[];
  moods: string[];
  popularity: number;
  album?: string;
  localPlays?: number;
};

export type RecommendationSignals = {
  likedIds: string[];
  recentIds: string[];
  dislikedIds: string[];
  playlistIds?: string[];
  playCounts?: Record<string, number>;
};

export type RecommendationOptions = {
  mood?: string;
  limit?: number;
  rotation?: number;
};

export type RankedRecommendation<T> = {
  track: T;
  score: number;
  reason: string;
};

const SIGNAL_WEIGHT = {
  liked: 4.5,
  playlist: 2.8,
  recent: 1.35,
  disliked: 5.2,
} as const;

function normalize(value: string): string {
  return value.normalize("NFKD")
    .toLocaleLowerCase()
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[’']/g, "'")
    .replace(/[^a-z0-9а-яё]+/gi, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function addAffinity(target: Map<string, number>, values: string[], weight: number) {
  for (const raw of values) {
    const value = normalize(raw);
    if (value) target.set(value, (target.get(value) ?? 0) + weight);
  }
}

function hash(value: string): number {
  let result = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    result ^= value.charCodeAt(index);
    result = Math.imul(result, 16777619);
  }
  return result >>> 0;
}

function dailySeed(): number {
  return hash(new Date().toISOString().slice(0, 10));
}

function diversitySelect<T extends RecommendationCandidate>(
  ranked: RankedRecommendation<T>[],
  limit: number,
  daySeed: number,
): RankedRecommendation<T>[] {
  const remaining = [...ranked];
  const selected: RankedRecommendation<T>[] = [];
  const artistCounts = new Map<string, number>();
  const seenTags = new Map<string, number>();

  while (remaining.length && selected.length < limit) {
    let bestIndex = 0;
    let bestScore = Number.NEGATIVE_INFINITY;
    for (let index = 0; index < remaining.length; index += 1) {
      const item = remaining[index];
      const artist = normalize(item.track.artist);
      const artistCount = artistCounts.get(artist) ?? 0;
      const repeatedArtistPenalty = artistCount === 0 ? 0 : artistCount === 1 ? 2.8 : 7.5;
      const repeatedTagPenalty = item.track.tags.reduce((sum, tag) => {
        const count = seenTags.get(normalize(tag)) ?? 0;
        return sum + Math.min(count, 3) * 0.22;
      }, 0);
      const candidateTieBreak = (hash(item.track.id + ":" + daySeed) % 1000) / 100000;
      const score = item.score - repeatedArtistPenalty - repeatedTagPenalty + candidateTieBreak;
      if (score > bestScore) {
        bestScore = score;
        bestIndex = index;
      }
    }

    const [chosen] = remaining.splice(bestIndex, 1);
    selected.push(chosen);
    const artist = normalize(chosen.track.artist);
    artistCounts.set(artist, (artistCounts.get(artist) ?? 0) + 1);
    for (const tag of chosen.track.tags) {
      const key = normalize(tag);
      if (key) seenTags.set(key, (seenTags.get(key) ?? 0) + 1);
    }
  }

  return selected;
}

export function getTasteTags<T extends RecommendationCandidate>(
  catalogue: T[],
  signals: RecommendationSignals,
  limit = 5,
) {
  const byId = new Map(catalogue.map((track) => [track.id, track]));
  const affinity = new Map<string, number>();

  for (const id of signals.likedIds) {
    const track = byId.get(id);
    if (track) addAffinity(affinity, [...track.tags, ...track.moods], SIGNAL_WEIGHT.liked);
  }
  for (const id of signals.playlistIds ?? []) {
    const track = byId.get(id);
    if (track) addAffinity(affinity, [...track.tags, ...track.moods], SIGNAL_WEIGHT.playlist);
  }
  signals.recentIds.slice(0, 16).forEach((id, index) => {
    const track = byId.get(id);
    if (track) addAffinity(affinity, [...track.tags, ...track.moods], SIGNAL_WEIGHT.recent / (1 + index * 0.16));
  });
  for (const id of signals.dislikedIds) {
    const track = byId.get(id);
    if (track) addAffinity(affinity, [...track.tags, ...track.moods], -SIGNAL_WEIGHT.disliked);
  }

  return [...affinity.entries()]
    .filter(([, weight]) => weight > 0.15)
    .sort((first, second) => second[1] - first[1])
    .slice(0, limit)
    .map(([tag]) => tag);
}

export function recommendTracks<T extends RecommendationCandidate>(
  catalogue: T[],
  signals: RecommendationSignals,
  options: RecommendationOptions = {},
): RankedRecommendation<T>[] {
  const { mood, limit = 12, rotation = 0 } = options;
  if (!catalogue.length) return [];

  const byId = new Map(catalogue.map((track) => [track.id, track]));
  const liked = new Set(signals.likedIds);
  const recent = new Map(signals.recentIds.map((id, index) => [id, index]));
  const disliked = new Set(signals.dislikedIds);
  const playlist = new Set(signals.playlistIds ?? []);
  const affinity = new Map<string, number>();
  const artistAffinity = new Map<string, number>();
  const albumAffinity = new Map<string, number>();
  const artistAvoidance = new Map<string, number>();

  for (const id of signals.likedIds) {
    const track = byId.get(id);
    if (!track) continue;
    addAffinity(affinity, [...track.tags, ...track.moods], SIGNAL_WEIGHT.liked);
    const artist = normalize(track.artist);
    artistAffinity.set(artist, (artistAffinity.get(artist) ?? 0) + SIGNAL_WEIGHT.liked);
    const album = normalize(track.album ?? "");
    if (album) albumAffinity.set(album, (albumAffinity.get(album) ?? 0) + SIGNAL_WEIGHT.liked);
  }
  for (const id of signals.playlistIds ?? []) {
    const track = byId.get(id);
    if (!track) continue;
    addAffinity(affinity, [...track.tags, ...track.moods], SIGNAL_WEIGHT.playlist);
    const artist = normalize(track.artist);
    artistAffinity.set(artist, (artistAffinity.get(artist) ?? 0) + SIGNAL_WEIGHT.playlist);
    const album = normalize(track.album ?? "");
    if (album) albumAffinity.set(album, (albumAffinity.get(album) ?? 0) + SIGNAL_WEIGHT.playlist);
  }
  signals.recentIds.slice(0, 24).forEach((id, index) => {
    const track = byId.get(id);
    if (!track) return;
    const weight = SIGNAL_WEIGHT.recent / (1 + index * 0.22);
    addAffinity(affinity, [...track.tags, ...track.moods], weight);
    const artist = normalize(track.artist);
    artistAffinity.set(artist, (artistAffinity.get(artist) ?? 0) + weight * 0.4);
    const album = normalize(track.album ?? "");
    if (album) albumAffinity.set(album, (albumAffinity.get(album) ?? 0) + weight * 0.55);
  });

  for (const [id, count] of Object.entries(signals.playCounts ?? {})) {
    const track = byId.get(id);
    if (!track || !Number.isFinite(count) || count <= 0) continue;
    const weight = Math.min(7, Math.log2(count + 1) * 1.15);
    const artist = normalize(track.artist);
    artistAffinity.set(artist, (artistAffinity.get(artist) ?? 0) + weight);
    const album = normalize(track.album ?? "");
    if (album) albumAffinity.set(album, (albumAffinity.get(album) ?? 0) + weight * 0.65);
  }

  for (const id of signals.dislikedIds) {
    const track = byId.get(id);
    if (!track) continue;
    addAffinity(affinity, [...track.tags, ...track.moods], -SIGNAL_WEIGHT.disliked);
    const artist = normalize(track.artist);
    artistAvoidance.set(artist, (artistAvoidance.get(artist) ?? 0) + 1);
  }

  const hasTasteProfile = liked.size + recent.size + playlist.size > 0 ||
    Object.values(signals.playCounts ?? {}).some((count) => count > 0);
  const daySeed = dailySeed();
  const moodCandidates = catalogue.filter((track) =>
    !liked.has(track.id) && !disliked.has(track.id) && (!mood || track.moods.includes(mood)),
  );
  const candidatePool = moodCandidates.length
    ? moodCandidates
    : catalogue.filter((track) => !liked.has(track.id) && !disliked.has(track.id));

  const ranked = candidatePool.map((track) => {
    const tags = track.tags.map(normalize);
    const moods = track.moods.map(normalize);
    const matchingTags = tags.filter((tag) => (affinity.get(tag) ?? 0) > 0.1);
    const matchingMoods = moods.filter((tag) => (affinity.get(tag) ?? 0) > 0.1);
    const affinityScore = [...tags, ...moods].reduce(
      (sum, tag) => sum + Math.max(-2.5, Math.min(6, affinity.get(tag) ?? 0)),
      0,
    );
    const artist = normalize(track.artist);
    const artistScore = Math.min(12, artistAffinity.get(artist) ?? 0);
    const albumScore = Math.min(6, albumAffinity.get(normalize(track.album ?? "")) ?? 0);
    const localPlayBoost = Math.min(2.5, Math.log2((track.localPlays ?? 0) + 1) * 0.5);
    const avoidance = artistAvoidance.get(artist) ?? 0;
    const recentIndex = recent.get(track.id);
    const recencyPenalty = recentIndex === undefined
      ? 0
      : Math.max(1.4, 8 - recentIndex * 0.24);
    const playlistPenalty = playlist.has(track.id) ? 2.2 : 0;
    const normalizedPopularity = Math.max(0, Math.min(100, track.popularity)) / 100;
    const popularityScore = normalizedPopularity * (hasTasteProfile ? 2.1 : 4.2);
    const novelty = (hash(track.id + ":" + daySeed) % 1000) / 1000;
    const explorationBoost = normalizedPopularity < 0.45 ? 1.1 : 0;

    const score =
      affinityScore * 1.2 +
      artistScore * 0.42 +
      albumScore * 0.38 +
      popularityScore +
      localPlayBoost +
      novelty * 0.95 +
      explorationBoost -
      avoidance * 3.2 -
      recencyPenalty -
      playlistPenalty;

    let reason = "Открытие дня";
    if (hasTasteProfile && matchingTags.length + matchingMoods.length > 0) {
      reason = "В твоём звучании: " + [...matchingTags, ...matchingMoods].slice(0, 2).join(" · ");
    } else if (hasTasteProfile && artistScore > 0) {
      reason = "Рядом с выбранными исполнителями";
    } else if (track.popularity >= 80) {
      reason = "Популярное среди слушателей";
    } else if (explorationBoost > 0) {
      reason = "Новый артист для знакомства";
    }
    if (mood && !track.moods.includes(mood)) reason = "Альтернативный вариант по вкусу";

    return { track, score, reason };
  }).sort((first, second) => second.score - first.score);

  if (!ranked.length) {
    return catalogue
      .filter((track) => !disliked.has(track.id))
      .sort((first, second) => second.popularity - first.popularity)
      .slice(0, limit)
      .map((track) => ({ track, score: track.popularity, reason: "Популярное в каталоге" }));
  }

  const diverse = diversitySelect(ranked, Math.min(limit, ranked.length), daySeed);
  if (!diverse.length) return [];

  const normalizedRotation = ((rotation % diverse.length) + diverse.length) % diverse.length;
  return normalizedRotation
    ? [...diverse.slice(normalizedRotation), ...diverse.slice(0, normalizedRotation)]
    : diverse;
}
