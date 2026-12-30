export type TrackMatchCandidate = {
  title: string;
  artist: string;
  album?: string;
  tags?: string[];
};

const QUERY_NOISE = new Set([
  "the", "a", "an", "and", "of", "by", "song", "track", "music",
  "listen", "stream", "official", "audio", "video", "lyrics", "full", "hd",
]);

const ALTERNATE_VERSION_MARKERS = [
  "instrumental",
  "karaoke",
  "nightcore",
  "sped up",
  "speed up",
  "slowed",
  "slowed reverb",
  "bass boosted",
  "8d",
  "remix",
  "remixed",
  "remaster",
  "acoustic",
  "live",
  "demo",
  "bootleg",
  "mashup",
  "rework",
  "cover",
  "radio edit",
  "club mix",
  "extended mix",
];

function fold(value: string): string {
  return value
    .normalize("NFKD")
    .toLocaleLowerCase()
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/#[\p{L}\p{N}_-]+/gu, " ")
    .replace(/[^a-z0-9а-яё]+/gi, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function tokens(value: string): string[] {
  return fold(value).split(" ").filter((token) => token.length > 1 && !QUERY_NOISE.has(token));
}

function containsPhrase(value: string, phrase: string): boolean {
  if (!phrase) return false;
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
  return new RegExp("(^|[^a-z0-9])" + escaped + "($|[^a-z0-9])", "i").test(value);
}

function hasUnrequestedVersion(candidate: TrackMatchCandidate, query: string): boolean {
  const title = candidate.title.toLocaleLowerCase();
  const tags = (candidate.tags ?? []).join(" ").toLocaleLowerCase();
  const queryText = query.toLocaleLowerCase();

  return ALTERNATE_VERSION_MARKERS.some((marker) => {
    if (containsPhrase(queryText, marker)) return false;
    const inTitle = containsPhrase(title, marker);
    const inTags = containsPhrase(tags, marker);
    if (!inTitle && !inTags) return false;

    // Avoid interpreting legitimate titles such as "Live Forever" or "Cover Me Up"
    // as alternate recordings unless the marker is presented as a version suffix.
    if (marker === "live" || marker === "cover" || marker === "edit") {
      const suffix = new RegExp("(?:\\([^)]*|\\[[^\\]]*|[-–—|:]\\s*)\\b" + marker + "\\b|\\b" + marker + "\\s+(?:version|recording|mix)\\b", "i");
      return suffix.test(title) || inTags;
    }
    return true;
  });
}

function isSingleTypoMatch(first: string, second: string): boolean {
  if (first.length < 6 || second.length < 6 || Math.abs(first.length - second.length) > 1) return false;
  let left = 0;
  let right = 0;
  let edits = 0;
  while (left < first.length && right < second.length) {
    if (first[left] === second[right]) {
      left += 1;
      right += 1;
      continue;
    }
    edits += 1;
    if (edits > 1) return false;
    if (first.length > second.length) left += 1;
    else if (second.length > first.length) right += 1;
    else {
      left += 1;
      right += 1;
    }
  }
  if (left < first.length || right < second.length) edits += 1;
  return edits <= 1;
}

function fieldScore(queryTokens: string[], field: string): number {
  if (!queryTokens.length || !field.trim()) return 0;
  const fieldTokens = tokens(field);
  const compact = fold(field).replace(/\s+/g, "");
  const matched = queryTokens.filter((term) =>
    fieldTokens.includes(term) ||
    fieldTokens.some((candidateToken) => isSingleTypoMatch(term, candidateToken)) ||
    (term.length >= 6 && compact.includes(term)),
  ).length;
  if (!matched) return 0;

  const coverage = matched / queryTokens.length;
  const precision = matched / Math.max(1, fieldTokens.length);
  return coverage * 0.6 + Math.min(1, precision) * 0.4;
}

function splitScore(queryTokens: string[], artist: string, title: string): number {
  if (queryTokens.length < 2) return 0;

  let best = 0;
  for (let split = 1; split < queryTokens.length; split += 1) {
    const artistPrefix = queryTokens.slice(0, split).join(" ");
    const titleSuffix = queryTokens.slice(split).join(" ");
    const prefixScore = fieldScore(tokens(artistPrefix), artist);
    const suffixScore = fieldScore(tokens(titleSuffix), title);
    best = Math.max(best, prefixScore * 0.48 + suffixScore * 0.52);

    const titlePrefix = queryTokens.slice(0, split).join(" ");
    const artistSuffix = queryTokens.slice(split).join(" ");
    const reverseTitleScore = fieldScore(tokens(titlePrefix), title);
    const reverseArtistScore = fieldScore(tokens(artistSuffix), artist);
    best = Math.max(best, reverseTitleScore * 0.52 + reverseArtistScore * 0.48);
  }
  return best;
}

/**
 * Conservative confidence score for auto-play.
 * Hashtags are ignored as they are promotional metadata, not proof of artist identity.
 * Scores below 0.84 should be shown as uncertain results, never auto-played.
 */
export function scoreTrackMatch(query: string, candidate: TrackMatchCandidate): number {
  const queryTokens = tokens(query);
  if (!queryTokens.length || !candidate.title.trim() || !candidate.artist.trim()) return 0;
  if (hasUnrequestedVersion(candidate, query)) return 0;

  const titleScore = fieldScore(queryTokens, candidate.title);
  const split = splitScore(queryTokens, candidate.artist, candidate.title);
  const albumScore = candidate.album ? fieldScore(queryTokens, candidate.album) * 0.35 : 0;
  return Math.min(1, Math.max(titleScore, split, albumScore));
}

export function isConfidentTrackMatch(query: string, candidate: TrackMatchCandidate): boolean {
  return scoreTrackMatch(query, candidate) >= 0.84;
}
