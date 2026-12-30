export type CatalogPlatform =
  | "spotify"
  | "yandex"
  | "youtube"
  | "soundcloud"
  | "mp3-archive"
  | "audio-com"
  | "mdundo"
  | "html"
  | "custom";

export type SourceState = "active" | "degraded" | "inactive";

export type ExternalMetrics = {
  popularity?: number;
  playCount?: number;
  viewCount?: number;
  downloadCount?: number;
  followers?: number;
};

export type ImportedTrackSource = {
  id: string;
  platform: CatalogPlatform;
  label: string;
  url: string;
  state: SourceState;
  stateMessage?: string;
  embedUrl?: string;
  mediaUrl?: string;
  licenseUrl?: string;
  metrics?: ExternalMetrics;
};

export type ImportedTrack = {
  id: string;
  title: string;
  artist: string;
  album?: string;
  durationMs?: number;
  artworkUrl?: string;
  sources: ImportedTrackSource[];
  localPlays: number;
  externalPopularity: number;
  totalPopularity: number;
};

export type ImportedCollection = {
  id: string;
  name: string;
  platform: CatalogPlatform;
  sourceUrl?: string;
  importedAt: number;
  tracks: ImportedTrack[];
  notes?: string[];
};

export type SourceImportInput = {
  kind: "url" | "file" | "html" | "text";
  value: string;
  fileName?: string;
  sourceUrl?: string;
};

export type SourceImportContext = {
  youtubeApiKey?: string;
  yandexToken?: string;
  signal?: AbortSignal;
  /** Skip per-card HEAD probes for transient search results. */
  skipValidation?: boolean;
};

export type SourceImportResult = {
  name: string;
  platform: CatalogPlatform;
  sourceUrl?: string;
  tracks: ImportedTrack[];
  notes: string[];
};

export interface IMetadataSource {
  readonly id: string;
  readonly label: string;
  canHandle(input: SourceImportInput): boolean;
  import(input: SourceImportInput, context: SourceImportContext): Promise<SourceImportResult>;
}

export type ArtistPopularity = {
  name: string;
  totalPopularity: number;
  localPlays: number;
  trackCount: number;
  avatarUrl?: string;
  tracks: ImportedTrack[];
};
