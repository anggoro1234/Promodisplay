import { getBranchMeta, PromoItem, ScreensaverSettings, StoreBranchId } from '../types/promo';

const DB_NAME = 'sibs_mart_media_db';
const DB_VERSION = 1;
const STORE_NAME = 'media_blobs';

function getPromosStorageKey(branch: StoreBranchId): string {
  return branch === 'main' ? 'sibs_mart_promos_v1' : `amanmart_promos_${branch}_v1`;
}

function getSettingsStorageKey(branch: StoreBranchId): string {
  return branch === 'main' ? 'sibs_mart_settings_v1' : `amanmart_settings_${branch}_v1`;
}

export function getDefaultSettingsForBranch(branch: StoreBranchId = 'main'): ScreensaverSettings {
  const meta = getBranchMeta(branch);
  return {
    idleTimeoutSec: 60,
    showClockAndBrand: true,
    muteVideos: true,
    exitOnAnyClick: false,
    backgroundMode: 'tiled',
    backgroundOpacity: 0.14,
    storeTitle: meta.defaultTitle,
    storeTagline: meta.defaultTagline,
    runningBannerNote: `Selamat Datang di ${meta.defaultTitle} · Belanja Kebutuhan Harian Halal, Segar & Hemat Setiap Hari`,
  };
}

export const DEFAULT_SETTINGS: ScreensaverSettings = getDefaultSettingsForBranch('main');

export function getStarterPromosForBranch(branch: StoreBranchId = 'main'): PromoItem[] {
  const meta = getBranchMeta(branch);
  return [
    {
      id: 'starter-grand-opening',
      type: 'image',
      sourceKind: 'template',
      templateTheme: 'forest',
      title: `Promo Spesial ${meta.defaultTitle} — Halal & Terjangkau`,
      subtitle:
        'Nikmati penawaran pilihan untuk sembako harian, produk segar, dan paket keluarga halal terjangkau.',
      offerLabel: 'Hemat hingga 25%',
      validUntil: 'Berlaku selama periode promo',
      durationSec: 8,
      playFullVideo: false,
      fitMode: 'cover',
      showOverlay: true,
      active: true,
      updatedAt: Date.now(),
    },
    {
      id: 'starter-paket-sembako',
      type: 'image',
      sourceKind: 'template',
      templateTheme: 'lime',
      title: 'Paket Hemat Keluarga — Beras Premium, Minyak & Gula',
      subtitle:
        'Pilihan paket sembako lengkap dengan harga bersahabat untuk kebutuhan dapur harian keluarga Anda.',
      offerLabel: 'Paket Spesial Rp 99.000',
      validUntil: 'Setiap akhir pekan · Stok tersedia',
      durationSec: 8,
      playFullVideo: false,
      fitMode: 'cover',
      showOverlay: true,
      active: true,
      updatedAt: Date.now() - 1000,
    },
    {
      id: 'starter-halal-fresh',
      type: 'image',
      sourceKind: 'template',
      templateTheme: 'alabaster',
      title: `${meta.defaultTitle} — Halal Terjangkau Setiap Hari`,
      subtitle:
        'Kelola video promosi atau flyer gambar toko Anda melalui Panel Admin.',
      offerLabel: '100% Halal & Terjangkau',
      validUntil: 'Update promosi harian dengan mudah',
      durationSec: 8,
      playFullVideo: false,
      fitMode: 'cover',
      showOverlay: true,
      active: true,
      updatedAt: Date.now() - 2000,
    },
  ];
}

export const STARTER_PROMOS: PromoItem[] = getStarterPromosForBranch('main');

function openMediaDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable in this browser.'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open media database.'));
  });
}

export async function saveMediaBlob(mediaId: string, file: Blob): Promise<void> {
  const db = await openMediaDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.put(file, mediaId);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error ?? new Error('Failed to save media file.'));
    tx.oncomplete = () => db.close();
  });
}

export async function getMediaBlob(mediaId: string): Promise<Blob | null> {
  try {
    const db = await openMediaDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(mediaId);
      req.onsuccess = () => resolve((req.result as Blob) ?? null);
      req.onerror = () => reject(req.error ?? new Error('Failed to read media file.'));
      tx.oncomplete = () => db.close();
    });
  } catch {
    return null;
  }
}

export async function deleteMediaBlob(mediaId: string): Promise<void> {
  try {
    const db = await openMediaDB();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(mediaId);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    });
  } catch {
    // Ignore cleanup errors
  }
}

export function loadPromosFromStorage(branch: StoreBranchId = 'main'): PromoItem[] {
  try {
    const raw = localStorage.getItem(getPromosStorageKey(branch));
    if (!raw) return getStarterPromosForBranch(branch);
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed;
    }
    if (Array.isArray(parsed) && parsed.length === 0) {
      return [];
    }
    return getStarterPromosForBranch(branch);
  } catch {
    return getStarterPromosForBranch(branch);
  }
}

export function savePromosToStorage(promos: PromoItem[], branch: StoreBranchId = 'main'): void {
  try {
    localStorage.setItem(getPromosStorageKey(branch), JSON.stringify(promos));
  } catch {
    // Ignore storage quota errors for metadata
  }
}

export function loadSettingsFromStorage(branch: StoreBranchId = 'main'): ScreensaverSettings {
  const defaults = getDefaultSettingsForBranch(branch);
  try {
    const raw = localStorage.getItem(getSettingsStorageKey(branch));
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    return { ...defaults, ...parsed };
  } catch {
    return defaults;
  }
}

export function saveSettingsToStorage(
  settings: ScreensaverSettings,
  branch: StoreBranchId = 'main'
): void {
  try {
    localStorage.setItem(getSettingsStorageKey(branch), JSON.stringify(settings));
  } catch {
    // Ignore storage errors
  }
}

export function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024 * 1024) {
    return `${Math.round(bytes / 1024)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
