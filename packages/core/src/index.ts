export type PlaybackAvailability = "stream" | "preview" | "external" | "unavailable";

export interface TrackVariant {
  id: string;
  providerId: string;
  providerName: string;
  providerTrackId: string;
  sourceUrl: string;
  availability: PlaybackAvailability;
  quality?: string;
  durationMs?: number;
  retrievedAt: string;
}

export interface CanonicalTrack {
  id: string;
  title: string;
  normalizedTitle: string;
  artistNames: string[];
  albumTitle?: string;
  releaseYear?: number;
  isrc?: string;
  variants: TrackVariant[];
}

export interface ProviderCapabilities {
  search: boolean;
  metadata: boolean;
  stream: boolean;
  preview: boolean;
  artwork: boolean;
  externalLink: boolean;
}

export interface MusicProvider {
  id: string;
  displayName: string;
  capabilities: ProviderCapabilities;
  search(query: string, signal?: AbortSignal): Promise<CanonicalTrack[]>;
}

export function canPlayVariant(variant: TrackVariant): boolean {
  return variant.availability === "stream" || variant.availability === "preview";
}
