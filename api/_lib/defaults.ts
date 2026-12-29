import type { PromoItem, ScreensaverSettings, StoreBranchId } from './types.js';

export function getDefaultSettingsForBranch(branch: StoreBranchId = 'main'): ScreensaverSettings {
  const storeTitle =
    branch === 'klm'
      ? 'Amanmart Kalimalang'
      : branch === 'krg'
      ? 'Amanmart Kranggan'
      : 'Amanmart';

  return {
    idleTimeoutSec: 60,
    showClockAndBrand: true,
    muteVideos: true,
    exitOnAnyClick: false,
    backgroundMode: 'tiled',
    backgroundOpacity: 0.14,
    storeTitle,
    storeTagline: 'Halal Terjangkau',
    runningBannerNote: `Selamat Datang di ${storeTitle} · Belanja Kebutuhan Harian Halal, Segar & Hemat Setiap Hari`,
  };
}

export const DEFAULT_SETTINGS: ScreensaverSettings = getDefaultSettingsForBranch('main');

export const STARTER_PROMOS: PromoItem[] = [
  {
    id: 'starter-grand-opening',
    type: 'image',
    sourceKind: 'template',
    templateTheme: 'forest',
    title: 'Promo Spesial Amanmart — Halal & Terjangkau',
    subtitle:
      'Nikmati penawaran pilihan untuk sembako harian, produk segar, dan paket keluarga halal terjangkau.',
    offerLabel: 'Hemat hingga 25%',
    validUntil: 'Berlaku selama periode promo',
    durationSec: 8,
    playFullVideo: false,
    fitMode: 'cover',
    showOverlay: true,
    active: true,
    updatedAt: 1700000003000,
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
    updatedAt: 1700000002000,
  },
  {
    id: 'starter-halal-fresh',
    type: 'image',
    sourceKind: 'template',
    templateTheme: 'alabaster',
    title: 'Amanmart — Produk Halal Terjangkau Setiap Hari',
    subtitle:
      'Kelola video promosi atau flyer gambar toko Anda melalui Panel Admin.',
    offerLabel: '100% Halal & Terjangkau',
    validUntil: 'Update promosi harian dengan mudah',
    durationSec: 8,
    playFullVideo: false,
    fitMode: 'cover',
    showOverlay: true,
    active: true,
    updatedAt: 1700000001000,
  },
];
