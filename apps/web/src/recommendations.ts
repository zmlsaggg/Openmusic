export type RecommendationCandidate = {
  id: string;
  artist: string;
  tags: string[];
  moods: string[];
  popularity: number;
};

export type RecommendationSignals = {
  likedIds: string[];
  recentIds: string[];
  dislikedIds: string[];
  playlistIds?: string[];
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
  liked: 3.2,
  playlist: 2.4,
  recent: 1.25,
  disliked: 3.8,
} as const;

function addAffinity(target: Map<string, number>, values: string[], weight: number) {
  for (const value of values) {
    target.set(value, (target.get(value) ?? 0) + weight);
  }
}

function hash(value: string) {
  let result = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    result ^= value.charCodeAt(index);
    result = Math.imul(result, 16777619);
  }
  return result >>> 0;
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

  for (const id of signals.recentIds) {
    const track = byId.get(id);
    if (track) addAffinity(affinity, [...track.tags, ...track.moods], SIGNAL_WEIGHT.recent);
  }

  for (const id of signals.playlistIds ?? []) {
    const track = byId.get(id);
    if (track) addAffinity(affinity, [...track.tags, ...track.moods], SIGNAL_WEIGHT.playlist);
  }

  for (const id of signals.dislikedIds) {
    const track = byId.get(id);
    if (track) addAffinity(affinity, [...track.tags, ...track.moods], -SIGNAL_WEIGHT.disliked);
  }

  return [...affinity.entries()]
    .filter(([, weight]) => weight > 0)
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
  const byId = new Map(catalogue.map((track) => [track.id, track]));
  const liked = new Set(signals.likedIds);
  const recent = new Set(signals.recentIds);
  const disliked = new Set(signals.dislikedIds);
  const playlist = new Set(signals.playlistIds ?? []);
  const affinity = new Map<string, number>();
  const artistAffinity = new Map<string, number>();
  const artistAvoidance = new Map<string, number>();

  for (const [ids, weight] of [
    [signals.likedIds, SIGNAL_WEIGHT.liked],
    [signals.recentIds, SIGNAL_WEIGHT.recent],
    [signals.playlistIds ?? [], SIGNAL_WEIGHT.playlist],
  ] as const) {
    for (const id of ids) {
      const track = byId.get(id);
      if (!track) continue;
      addAffinity(affinity, [...track.tags, ...track.moods], weight);
      artistAffinity.set(track.artist, (artistAffinity.get(track.artist) ?? 0) + weight);
    }
  }

  for (const id of signals.dislikedIds) {
    const track = byId.get(id);
    if (!track) continue;
    addAffinity(affinity, [...track.tags, ...track.moods], -SIGNAL_WEIGHT.disliked);
    artistAvoidance.set(track.artist, (artistAvoidance.get(track.artist) ?? 0) + 1);
  }

  const hasTasteProfile = liked.size + recent.size + playlist.size > 0;
  const preferredTags = [...affinity.entries()]
    .filter(([, weight]) => weight > 0.15)
    .sort((first, second) => second[1] - first[1])
    .slice(0, 3)
    .map(([tag]) => tag);

  const ranked = catalogue
    .filter((track) => !liked.has(track.id) && !disliked.has(track.id))
    .filter((track) => !mood || track.moods.includes(mood))
    .map((track) => {
      const matchingTags = track.tags.filter((tag) => (affinity.get(tag) ?? 0) > 0);
      const matchingMoods = track.moods.filter((tag) => (affinity.get(tag) ?? 0) > 0);
      const affinityScore = [...track.tags, ...track.moods].reduce(
        (sum, tag) => sum + Math.max(0, affinity.get(tag) ?? 0),
        0,
      );
      const artistScore = artistAffinity.get(track.artist) ?? 0;
      const avoidance = artistAvoidance.get(track.artist) ?? 0;
      const alreadyPlayedPenalty = recent.has(track.id) ? 2.4 : 0;
      const inPlaylistPenalty = playlist.has(track.id) ? 1.2 : 0;
      const novelty = 0.4 + (hash(track.id) % 100) / 500;
      const popularityScore = track.popularity * (hasTasteProfile ? 0.035 : 0.12);

      const score =
        affinityScore * 1.35 +
        Math.min(artistScore, 4) * 0.45 +
        popularityScore +
        novelty -
        avoidance * 2.2 -
        alreadyPlayedPenalty -
        inPlaylistPenalty;

      let reason = "Популярное в каталоге";
      if (hasTasteProfile && preferredTags.length > 0) {
        const matched = [...matchingTags, ...matchingMoods].slice(0, 2);
        if (matched.length > 0) {
          reason = "Похоже на ваши интересы: " + matched.join(" · ");
        } else if (artistScore > 0) {
          reason = "Рядом с тем, что вы выбирали";
        } else {
          reason = "Новая музыка для вас";
        }
      } else if (track.popularity >= 80) {
        reason = "Часто выбирают";
      } else {
        reason = "Можно открыть для себя";
      }

      return { track, score, reason };
    })
    .sort((first, second) => second.score - first.score);

  if (ranked.length === 0) return [];

  const normalizedRotation = ((rotation % ranked.length) + ranked.length) % ranked.length;
  const rotated = normalizedRotation
    ? [...ranked.slice(normalizedRotation), ...ranked.slice(0, normalizedRotation)]
    : ranked;

  return rotated.slice(0, limit);
}
