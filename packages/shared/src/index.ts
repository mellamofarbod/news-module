export type NewsMode = 'live' | 'demo';
export type SourceKind = 'LOCAL' | 'SOCIAL' | 'INTERNATIONAL' | 'DISCOVERY' | 'WORLD' | 'TRENDS' | 'MANUAL';
export type NewsTab = 'feed' | 'events' | 'breaking' | 'unread' | 'bookmarks' | 'intel' | 'world' | 'discovery' | 'watches' | 'saved' | 'sources' | 'groups' | 'generate' | 'drafts';

export interface EndpointStatus {
  id: string;
  label: string;
  url: string;
  enabled: boolean;
  health: string;
  lastAttempt: string | null;
  lastSuccess: string | null;
  error: string | null;
}

export interface NewsSource {
  id: string;
  name: string;
  kind: SourceKind;
  site: string;
  color: string;
  enabled: boolean;
  endpoints?: EndpointStatus[];
  activity?: { unread: number; today: number; latest: string | null; sections: string[] };
}

export interface Report {
  id: string;
  title: string;
  summary: string;
  text: string;
  url: string;
  imageUrl: string | null;
  publishedAt: string | null;
  observedAt: string;
  sortAt: string;
  source: NewsSource;
  language: string;
  sections: string[];
  collections: string[];
  access: 'HEADLINE' | 'EXCERPT' | 'TEXT';
  via: string;
  breaking: boolean;
  read: boolean;
  bookmarked: boolean;
  eventId: string | null;
  translation: string | null;
  forwardUrl: string | null;
  forwardLabel: string | null;
  engagementViews: number | null;
  media: string[];
  demo: boolean;
}

export interface Revision { id: string; observedAt: string; title: string; summary: string; text: string }
export type EvidenceKind = 'ATTRIBUTION' | 'FORWARD' | 'SIMILARITY' | 'EDITOR';
export interface Evidence { id: string; fromId: string; toId: string; kind: EvidenceKind; explanation: string; score: number | null }
export interface NewsEvent {
  id: string;
  title: string;
  subtitle: string;
  updatedAt: string;
  firstSeen: string;
  count: number;
  sources: number;
  reports: Report[];
  evidence: Evidence[];
}
export interface ReportDetail extends Report { revisions: Revision[]; event: NewsEvent | null }

export interface Trend {
  id: string; term: string; region: string; volume: string; url: string; publishedAt: string;
  related: { title: string; url: string; source: string }[];
}
export interface Watch { id: string; title: string; terms: string[]; sourceIds: string[]; createdAt: string }
export interface Alert { id: string; watchTitle: string; report: Report; acknowledged: boolean; createdAt: string }
export interface SavedSearch { id: string; title: string; filters: FeedFilters }
export interface SourceGroup { id: string; title: string; sourceIds: string[] }
export type WritingMode = 'standard' | 'quick' | 'detailed' | 'attributed';
export interface PhotoReference {
  id: string;
  origin: 'selected' | 'related' | 'search' | 'upload';
  publisher: string;
  url: string | null;
  imageUrl: string | null;
  thumbnail: string;
}
export interface ImageOptions {
  imageModel?: ImagePreferences['imageModel'];
  referenceId?: string; // auto, none or a temporary server-issued ID
}
export interface ImageProvenance {
  reference: Omit<PhotoReference, 'thumbnail' | 'id'> | null;
  method: 'reference' | 'text' | 'fallback';
  style: ImagePreferences['imageStyle'];
  quality: ImagePreferences['imageQuality'];
  prompt: string;
}
export interface ImagePreferences {
  imageModel: 'flare' | 'sunburst';
  imageQuality: 'medium' | 'high';
  autoReference: boolean;
  liveImageSearch: boolean;
  imageStyle: 'photo' | 'editorial' | 'conceptual';
  imageRatio: 'wide' | 'square';
}
export interface Preferences extends ImagePreferences { density: 'comfortable' | 'compact'; feedWidth: number; navCollapsed: boolean }
export interface LeadImage {
  status: 'empty' | 'pending' | 'ready' | 'failed';
  revision: string | null;
  model: ImagePreferences['imageModel'] | null;
  provenance?: ImageProvenance | null;
  prompt: string;
  caption: string;
  alt: string;
  error: string | null;
}
export interface FeedFilters { q?: string; source?: string; kind?: SourceKind; section?: string; flag?: 'unread' | 'bookmarks' | 'breaking'; region?: string; language?: string; period?: '1' | '6' | '24' | '168'; group?: string }
export interface ReportPage { items: Report[]; next: string | null; total: number; latest: string | null }
export interface Status { mode: NewsMode; aiConfigured: boolean; running: boolean; intervalMinutes: number; counts: { news: number; unread: number; breaking: number; bookmarks: number; alerts: number }; lastSuccess: string | null }
export interface IntelRow { id: string; title: string; current: number; previous: number; sources: number; duplicates: number; history: number[] }
export interface Intel { trending: IntelRow[]; covered: IntelRow[]; emerging: IntelRow[]; breaking: Report[]; history: { label: string; count: number }[] }
export interface DraftText { writingMode?: WritingMode; headline: string; lead: string; body: string; citations: number[] }
export interface Draft extends DraftText { id: string; sources: Report[]; versions: { id: string; createdAt: string; content: DraftText }[]; updatedAt: string }
export interface Suggestion { report: Report; reason: string }
export interface ArchiveEntry extends DraftText {
  id: string; updatedAt: string; sources: Report[]; revision: string | null;
}
export interface ArchivePage { items: ArchiveEntry[]; next: string | null }
