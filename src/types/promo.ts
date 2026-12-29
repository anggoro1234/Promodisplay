export type PromoMediaType = 'image' | 'video';

export type PromoSourceKind = 'uploaded' | 'url' | 'template';

export type PromoFitMode = 'contain' | 'cover';

export type TemplateTheme = 'forest' | 'lime' | 'alabaster';

export type StoreBranchId = 'main' | 'klm' | 'krg';

export interface StoreBranchMeta {
  id: StoreBranchId;
  slug: string;
  name: string;
  storePath: string;
  adminPath: string;
  defaultTitle: string;
  defaultTagline: string;
}

export const STORE_BRANCHES: StoreBranchMeta[] = [
  {
    id: 'main',
    slug: 'main',
    name: 'Utama',
    storePath: '/',
    adminPath: '/admin',
    defaultTitle: 'Amanmart',
    defaultTagline: 'Halal Terjangkau',
  },
  {
    id: 'klm',
    slug: 'klm',
    name: 'Kalimalang',
    storePath: '/klm',
    adminPath: '/klm/admin',
    defaultTitle: 'Amanmart Kalimalang',
    defaultTagline: 'Halal Terjangkau',
  },
  {
    id: 'krg',
    slug: 'krg',
    name: 'Kranggan',
    storePath: '/krg',
    adminPath: '/krg/admin',
    defaultTitle: 'Amanmart Kranggan',
    defaultTagline: 'Halal Terjangkau',
  },
];

export function normalizeBranchId(raw?: string | null): StoreBranchId {
  if (raw === 'klm' || raw === 'krg') return raw;
  return 'main';
}

export function getBranchMeta(branch: StoreBranchId): StoreBranchMeta {
  return STORE_BRANCHES.find((b) => b.id === branch) ?? STORE_BRANCHES[0];
}

export interface PromoItem {
  id: string;
  type: PromoMediaType;
  sourceKind: PromoSourceKind;
  mediaId?: string;
  mediaUrl?: string;
  fileName?: string;
  fileSize?: number;
  mimeType?: string;
  title: string;
  subtitle: string;
  offerLabel: string;
  validUntil: string;
  durationSec: number;
  playFullVideo: boolean;
  fitMode: PromoFitMode;
  showOverlay: boolean;
  active: boolean;
  templateTheme?: TemplateTheme;
  updatedAt: number;
}

export type BackgroundMode = 'centered' | 'tiled' | 'framed';

export interface ScreensaverSettings {
  idleTimeoutSec: number;
  showClockAndBrand: boolean;
  muteVideos: boolean;
  exitOnAnyClick: boolean;
  backgroundMode: BackgroundMode;
  backgroundOpacity: number;
  storeTitle: string;
  storeTagline: string;
  runningBannerNote: string;
}

export type SyncStorageMode = 'cloud-full' | 'cloud-blob-only' | 'local-disk' | 'unconfigured';

export interface StorageCapabilities {
  mode: SyncStorageMode;
  hasBlob: boolean;
  hasRedis: boolean;
  isVercel: boolean;
  blobAccess?: 'public' | 'private';
}

export interface SyncedStoreState {
  version: number;
  updatedAt: number;
  updatedBy?: string;
  branch?: StoreBranchId;
  promos: PromoItem[];
  settings: ScreensaverSettings;
}

export const STORE_LOGO_PATH = '/assets/aistudio/logo_amanmart.png';
