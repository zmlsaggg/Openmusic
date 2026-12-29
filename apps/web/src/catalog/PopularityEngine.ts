import type { ArtistPopularity, ImportedTrack } from "./types";

const WEIGHTS = {
  popularity: 1,
  plays: 0.0008,
  views: 0.00008,
  downloads: 0.0015,
  followers: 0.02,
} as const;

function logarithmic(value: number | undefined): number {
  return value && Number.isFinite(value) && value > 0 ? Math.log10(value + 1) : 0;
}

export class PopularityEngine {
  score(track: ImportedTrack, localPlays = track.localPlays): ImportedTrack {
    const validSources = track.sources.filter((source) => source.state === "active");
    const externalPopularity = validSources.reduce((total, source) => {
      const metrics = source.metrics;
      if (!metrics) return total;
      return total +
        Math.max(0, metrics.popularity ?? 0) * WEIGHTS.popularity +
        logarithmic(metrics.playCount) * 100 * WEIGHTS.plays +
        logarithmic(metrics.viewCount) * 100 * WEIGHTS.views +
        logarithmic(metrics.downloadCount) * 100 * WEIGHTS.downloads +
        logarithmic(metrics.followers) * 100 * WEIGHTS.followers;
    }, 0);

    return {
      ...track,
      localPlays: Math.max(0, localPlays),
      externalPopularity,
      totalPopularity: Math.max(0, localPlays) + externalPopularity,
    };
  }

  rank(tracks: ImportedTrack[], localPlays: Record<string, number> = {}): ImportedTrack[] {
    return tracks
      .map((track) => this.score(track, localPlays[track.id] ?? track.localPlays))
      .sort((first, second) => second.totalPopularity - first.totalPopularity);
  }

  artists(tracks: ImportedTrack[], localPlays: Record<string, number> = {}): ArtistPopularity[] {
    const artists = new Map<string, ImportedTrack[]>();
    const ranked = this.rank(tracks, localPlays);

    for (const track of ranked) {
      const names = track.artist.split(/\s*(?:,|;| feat\.? | ft\.? | x )\s*/i).filter(Boolean);
      for (const name of names) {
        const key = name.trim().toLocaleLowerCase();
        if (!key) continue;
        const existing = artists.get(key) ?? [];
        existing.push(track);
        artists.set(key, existing);
      }
    }

    return [...artists.entries()].map(([key, artistTracks]) => {
      const name = artistTracks[0].artist
        .split(/\s*(?:,|;| feat\.? | ft\.? | x )\s*/i)
        .find((item) => item.trim().toLocaleLowerCase() === key)?.trim() ?? key;
      const scored = artistTracks.reduce((sum, track) => sum + track.totalPopularity, 0);
      return {
        name,
        totalPopularity: scored,
        localPlays: artistTracks.reduce((sum, track) => sum + track.localPlays, 0),
        trackCount: artistTracks.length,
        avatarUrl: artistTracks.find((track) => track.artworkUrl)?.artworkUrl,
        tracks: artistTracks,
      };
    }).sort((first, second) => second.totalPopularity - first.totalPopularity);
  }
}
