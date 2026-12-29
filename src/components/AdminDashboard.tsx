import React, { useState } from 'react';
import {
  Check,
  Cloud,
  Copy,
  Database,
  ExternalLink,
  Film,
  Image as ImageIcon,
  Layers,
  LayoutDashboard,
  LogOut,
  MapPin,
  MonitorPlay,
  Plus,
  RefreshCw,
  Settings,
  Shield,
} from 'lucide-react';
import {
  getBranchMeta,
  PromoItem,
  PromoMediaType,
  ScreensaverSettings,
  StorageCapabilities,
  STORE_BRANCHES,
  StoreBranchId,
} from '../types/promo';
import {
  AdminUnauthorizedError,
  changeAdminPasscode,
  isCloudMediaUrl,
} from '../utils/cloudSync';
import { AdminDatabaseTab } from './AdminDatabaseTab';
import { MigrationProgressState, PromoPlaylistGrid } from './PromoPlaylistGrid';
import { StoreSettingsSection } from './StoreSettingsSection';

type AdminTab = 'playlist' | 'database' | 'settings' | 'security';

interface AdminDashboardProps {
  branch: StoreBranchId;
  promos: PromoItem[];
  resolvedUrls: Record<string, string>;
  settings: ScreensaverSettings;
  capabilities: StorageCapabilities | null;
  syncVersion: number | null;
  lastSyncedAt: number | null;
  isSyncing: boolean;
  syncError: string | null;
  pendingMigrationPromos: PromoItem[];
  migrationProgress: MigrationProgressState | null;
  migrationError: string | null;
  onSwitchBranch: (branch: StoreBranchId) => void;
  onSyncNow: () => void;
  onMigrateLocalMedia: () => void;
  onAddPromo: (type: PromoMediaType) => void;
  onEditPromo: (promo: PromoItem) => void;
  onDuplicatePromo: (promo: PromoItem) => void;
  onDeletePromo: (id: string) => void;
  onToggleActive: (id: string) => void;
  onMovePromo: (id: string, direction: 'up' | 'down') => void;
  onPreviewPromoOnStore: (id: string) => void;
  onUpdateSettings: (partial: Partial<ScreensaverSettings>) => void;
  onResetDefaults: () => void;
  onImportDatabase: (promos: PromoItem[], settings: ScreensaverSettings) => Promise<void>;
  onLaunchScreensaver: () => void;
  onNavigateStore: () => void;
  onLogout: () => void;
  onAuthExpired: () => void;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  branch,
  promos,
  resolvedUrls,
  settings,
  capabilities,
  syncVersion,
  lastSyncedAt,
  isSyncing,
  syncError,
  pendingMigrationPromos,
  migrationProgress,
  migrationError,
  onSwitchBranch,
  onSyncNow,
  onMigrateLocalMedia,
  onAddPromo,
  onEditPromo,
  onDuplicatePromo,
  onDeletePromo,
  onToggleActive,
  onMovePromo,
  onPreviewPromoOnStore,
  onUpdateSettings,
  onResetDefaults,
  onImportDatabase,
  onLaunchScreensaver,
  onNavigateStore,
  onLogout,
  onAuthExpired,
}) => {
  const [activeTab, setActiveTab] = useState<AdminTab>('playlist');
  const [copiedBranchUrl, setCopiedBranchUrl] = useState(false);

  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmNewPin, setConfirmNewPin] = useState('');
  const [pinSaving, setPinSaving] = useState(false);
  const [pinMessage, setPinMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const activeBranchMeta = getBranchMeta(branch);

  const handleCopyDisplayUrl = async () => {
    try {
      const fullUrl = `${window.location.origin}${activeBranchMeta.storePath}`;
      await navigator.clipboard.writeText(fullUrl);
      setCopiedBranchUrl(true);
      window.setTimeout(() => setCopiedBranchUrl(false), 2000);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const activeCount = promos.filter((p) => p.active).length;
  const videoCount = promos.filter((p) => p.type === 'video').length;
  const imageCount = promos.filter((p) => p.type === 'image').length;
  const cloudCount = promos.filter(
    (p) => p.sourceKind === 'uploaded' && isCloudMediaUrl(p.mediaUrl)
  ).length;

  const storageLabel =
    capabilities?.mode === 'cloud-full'
      ? 'Cloud Full (Blob + Redis)'
      : capabilities?.mode === 'cloud-blob-only'
      ? 'Cloud Blob'
      : capabilities?.mode === 'unconfigured'
      ? 'Belum Terhubung'
      : 'Local Server';

  const handleChangePin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinMessage(null);

    if (newPin.trim().length < 4) {
      setPinMessage({ type: 'err', text: 'PIN / Password baru minimal 4 karakter.' });
      return;
    }
    if (newPin !== confirmNewPin) {
      setPinMessage({ type: 'err', text: 'Konfirmasi PIN baru tidak cocok.' });
      return;
    }

    setPinSaving(true);
    try {
      await changeAdminPasscode(currentPin, newPin);
      setCurrentPin('');
      setNewPin('');
      setConfirmNewPin('');
      setPinMessage({
        type: 'ok',
        text: 'PIN Admin berhasil diperbarui dan sesi tetap aktif.',
      });
    } catch (err) {
      if (err instanceof AdminUnauthorizedError) {
        onAuthExpired();
        return;
      }
      setPinMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal memperbarui PIN Admin.',
      });
    } finally {
      setPinSaving(false);
    }
  };

  return (
    <div className="relative z-10 flex-1 flex flex-col">
      <header className="sticky top-0 z-30 bg-white/92 backdrop-blur-md border-b border-[#DCE6DD]">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onNavigateStore}
              className="font-display text-lg font-extrabold tracking-tight text-[#0B4A1E] whitespace-nowrap cursor-pointer"
            >
              {settings.storeTitle || activeBranchMeta.defaultTitle}
            </button>
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#0B4A1E] text-white whitespace-nowrap">
              Admin Dashboard
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onNavigateStore}
              className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] text-xs sm:text-sm font-semibold text-[#0B4A1E] bg-[#EEF5EF] hover:bg-[#DFECE1] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Layar {activeBranchMeta.name}</span>
            </button>
            <button
              type="button"
              onClick={onLaunchScreensaver}
              className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] text-xs sm:text-sm font-semibold text-white bg-[#0B4A1E] hover:bg-[#083816] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <MonitorPlay className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Screensaver</span>
            </button>
            <button
              type="button"
              onClick={onLogout}
              title="Keluar dari Panel Admin"
              className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] text-xs sm:text-sm font-semibold text-[#991B1B] bg-[#FEF2F2] hover:bg-[#FEE2E2] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Keluar</span>
            </button>
          </div>
        </div>

        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 border-t border-[#EDF3EE] flex items-center gap-1 overflow-x-auto py-2">
          {(
            [
              { id: 'playlist', label: 'Playlist & Konten', icon: LayoutDashboard },
              { id: 'database', label: 'Database & Media', icon: Database },
              { id: 'settings', label: 'Pengaturan Toko', icon: Settings },
              { id: 'security', label: 'Keamanan Admin', icon: Shield },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#0B4A1E] text-white'
                    : 'text-[#35533E] hover:bg-[#EEF5EF] hover:text-[#0B4A1E]'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </header>

      <main className="flex-1 py-8">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 space-y-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0E2414]">
                Panel Admin &amp; Database Promosi
              </h1>
              <p className="text-xs sm:text-sm text-[#43614B] mt-1">
                Semua perubahan di dashboard ini otomatis tersimpan ke cloud dan menyinkronkan layar
                display toko di seluruh perangkat.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => onAddPromo('video')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] text-xs sm:text-sm font-semibold text-white bg-[#0B4A1E] hover:bg-[#083816] rounded-lg transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Upload Video</span>
              </button>
              <button
                type="button"
                onClick={() => onAddPromo('image')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] text-xs sm:text-sm font-semibold text-[#0B4A1E] bg-white border border-[#C7D8C9] hover:border-[#0B4A1E] rounded-lg transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Upload Gambar</span>
              </button>
            </div>
          </div>

          <div className="bg-white/95 border border-[#D8E4DA] rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#35533E] mr-1">
                <MapPin className="w-3.5 h-3.5 text-[#0B4A1E]" />
                <span>Kelola Cabang:</span>
              </span>
              {STORE_BRANCHES.map((item) => {
                const isSelected = item.id === branch;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSwitchBranch(item.id)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#0B4A1E] text-white border-[#0B4A1E]'
                        : 'bg-[#F6FAF6] text-[#2A4732] border-[#D4E2D6] hover:border-[#0B4A1E]'
                    }`}
                  >
                    {item.name} ({item.storePath})
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2 text-xs">
              <span className="text-[#4A6852] font-mono">
                Display: <strong>{activeBranchMeta.storePath}</strong>
              </span>
              <button
                type="button"
                onClick={handleCopyDisplayUrl}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 font-semibold text-[#0B4A1E] bg-[#EEF5EF] hover:bg-[#DFECE1] rounded-md transition-colors cursor-pointer"
              >
                {copiedBranchUrl ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Tersalin</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Salin Link</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white/95 border border-[#D8E4DA] rounded-xl p-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#4A6852]">
                <Layers className="w-4 h-4 text-[#0B4A1E]" />
                <span>Total Slide Promo</span>
              </div>
              <p className="font-display text-2xl font-bold text-[#0E2414] mt-2 font-mono tabular-nums">
                {promos.length}
              </p>
              <p className="text-xs text-[#0B4A1E] font-medium mt-1">
                {activeCount} aktif ditampilkan
              </p>
            </div>

            <div className="bg-white/95 border border-[#D8E4DA] rounded-xl p-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#4A6852]">
                <Film className="w-4 h-4 text-[#0B4A1E]" />
                <span>Media Terupload</span>
              </div>
              <p className="font-display text-2xl font-bold text-[#0E2414] mt-2 font-mono tabular-nums">
                {videoCount}V · {imageCount}G
              </p>
              <p className="text-xs text-[#4A6852] mt-1 inline-flex items-center gap-1">
                <ImageIcon className="w-3 h-3" />
                <span>{cloudCount} tersimpan di cloud</span>
              </p>
            </div>

            <div className="bg-white/95 border border-[#D8E4DA] rounded-xl p-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#4A6852]">
                <Cloud className="w-4 h-4 text-[#0B4A1E]" />
                <span>Mode Storage</span>
              </div>
              <p className="font-display text-base sm:text-lg font-bold text-[#0E2414] mt-2">
                {storageLabel}
              </p>
              <p className="text-xs text-[#4A6852] mt-1">
                {capabilities?.hasRedis
                  ? 'Sinkron cepat 10 detik'
                  : capabilities?.hasBlob
                  ? 'Sinkron Cloud Blob aktif'
                  : 'Mode dev lokal'}
              </p>
            </div>

            <div className="bg-white/95 border border-[#D8E4DA] rounded-xl p-4 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[#4A6852]">
                  <span>Versi Database</span>
                  <button
                    type="button"
                    onClick={onSyncNow}
                    disabled={isSyncing}
                    title="Sinkronkan sekarang"
                    className="text-[#0B4A1E] hover:underline inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3 h-3 ${isSyncing ? 'animate-spin' : ''}`} />
                    <span>Sync</span>
                  </button>
                </div>
                <p className="font-display text-2xl font-bold text-[#0E2414] mt-2 font-mono tabular-nums">
                  {syncVersion !== null ? `v${syncVersion}` : '-'}
                </p>
              </div>
              <p className="text-xs text-[#4A6852] mt-1 font-mono tabular-nums truncate">
                {syncError
                  ? syncError
                  : lastSyncedAt
                  ? `Update ${new Date(lastSyncedAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}`
                  : 'Menunggu sinkronisasi'}
              </p>
            </div>
          </div>

          {activeTab === 'playlist' && (
            <div className="-mx-4 sm:-mx-6">
              <PromoPlaylistGrid
                promos={promos}
                resolvedUrls={resolvedUrls}
                capabilities={capabilities}
                pendingMigrationPromos={pendingMigrationPromos}
                migrationProgress={migrationProgress}
                migrationError={migrationError}
                onMigrateLocalMedia={onMigrateLocalMedia}
                onAddPromo={onAddPromo}
                onEditPromo={onEditPromo}
                onDuplicatePromo={onDuplicatePromo}
                onDeletePromo={onDeletePromo}
                onToggleActive={onToggleActive}
                onMovePromo={onMovePromo}
                onPreviewPromo={onPreviewPromoOnStore}
              />
            </div>
          )}

          {activeTab === 'database' && (
            <AdminDatabaseTab
              branch={branch}
              promos={promos}
              settings={settings}
              capabilities={capabilities}
              syncVersion={syncVersion}
              lastSyncedAt={lastSyncedAt}
              onImportDatabase={onImportDatabase}
              onAuthExpired={onAuthExpired}
            />
          )}

          {activeTab === 'settings' && (
            <div className="-mx-4 sm:-mx-6">
              <StoreSettingsSection
                settings={settings}
                capabilities={capabilities}
                syncVersion={syncVersion}
                lastSyncedAt={lastSyncedAt}
                isSyncing={isSyncing}
                syncError={syncError}
                onSyncNow={onSyncNow}
                onUpdateSettings={onUpdateSettings}
                onResetDefaults={onResetDefaults}
                onLaunchScreensaver={onLaunchScreensaver}
              />
            </div>
          )}

          {activeTab === 'security' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <form
                onSubmit={handleChangePin}
                className="bg-white/95 border border-[#D8E4DA] rounded-xl p-6 space-y-4"
              >
                <div>
                  <h3 className="font-display text-lg font-bold text-[#112416]">
                    Ubah PIN / Password Panel Admin
                  </h3>
                  <p className="text-xs text-[#4A6852] mt-1">
                    Hanya admin yang mengetahui PIN ini yang bisa mengupload, mengedit, atau
                    menghapus video di database.
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="current-admin-pin"
                    className="block text-xs font-semibold text-[#2A4732] mb-1"
                  >
                    PIN / Password Saat Ini
                  </label>
                  <input
                    id="current-admin-pin"
                    type="password"
                    value={currentPin}
                    onChange={(e) => setCurrentPin(e.target.value)}
                    placeholder="Masukkan PIN lama"
                    className="w-full px-3.5 py-2 text-sm bg-white border border-[#C7D8C9] rounded-lg focus:outline-none focus:border-[#0B4A1E]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="new-admin-pin"
                    className="block text-xs font-semibold text-[#2A4732] mb-1"
                  >
                    PIN / Password Baru
                  </label>
                  <input
                    id="new-admin-pin"
                    type="password"
                    value={newPin}
                    onChange={(e) => setNewPin(e.target.value)}
                    placeholder="Minimal 4 karakter"
                    className="w-full px-3.5 py-2 text-sm bg-white border border-[#C7D8C9] rounded-lg focus:outline-none focus:border-[#0B4A1E]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="confirm-new-admin-pin"
                    className="block text-xs font-semibold text-[#2A4732] mb-1"
                  >
                    Konfirmasi PIN Baru
                  </label>
                  <input
                    id="confirm-new-admin-pin"
                    type="password"
                    value={confirmNewPin}
                    onChange={(e) => setConfirmNewPin(e.target.value)}
                    placeholder="Ketik ulang PIN baru"
                    className="w-full px-3.5 py-2 text-sm bg-white border border-[#C7D8C9] rounded-lg focus:outline-none focus:border-[#0B4A1E]"
                  />
                </div>

                {pinMessage && (
                  <div
                    className={`px-3.5 py-2.5 rounded-lg text-xs font-medium border ${
                      pinMessage.type === 'ok'
                        ? 'bg-[#EEF5EF] border-[#B7D7BD] text-[#0B4A1E]'
                        : 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
                    }`}
                  >
                    {pinMessage.text}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={pinSaving}
                  className="px-4 py-2.5 min-h-[40px] text-sm font-semibold text-white bg-[#0B4A1E] hover:bg-[#083816] disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
                >
                  {pinSaving ? 'Menyimpan...' : 'Simpan PIN Baru'}
                </button>
              </form>

              <div className="bg-white/95 border border-[#D8E4DA] rounded-xl p-6 space-y-4">
                <h3 className="font-display text-lg font-bold text-[#112416]">
                  Status Koneksi &amp; Hak Akses
                </h3>
                <div className="space-y-3 text-xs text-[#35533E]">
                  <div className="p-3.5 rounded-lg bg-[#F6FAF6] border border-[#DCE6DD]">
                    <p className="font-semibold text-[#0E2414]">
                      1. Layar Toko (/ · /klm · /krg)
                    </p>
                    <p className="mt-1 leading-relaxed">
                      Hanya menampilkan Showcase &amp; Screensaver (read-only) untuk tiap cabang:
                      Utama (/), Kalimalang (/klm), dan Kranggan (/krg).
                    </p>
                  </div>
                  <div className="p-3.5 rounded-lg bg-[#F6FAF6] border border-[#DCE6DD]">
                    <p className="font-semibold text-[#0E2414]">
                      2. Panel Admin (/admin · /klm/admin · /krg/admin)
                    </p>
                    <p className="mt-1 leading-relaxed">
                      Dilindungi PIN &amp; token sesi server. Hanya admin yang bisa upload video,
                      ubah urutan/teks promo per cabang, hapus file storage, dan ubah pengaturan toko.
                    </p>
                  </div>
                  <div className="p-3.5 rounded-lg bg-[#F6FAF6] border border-[#DCE6DD] font-mono">
                    <p>Vercel Blob: {capabilities?.hasBlob ? 'Terhubung' : 'Belum terhubung'}</p>
                    <p className="mt-1">
                      Upstash Redis: {capabilities?.hasRedis ? 'Terhubung' : 'Opsional (belum dipasang)'}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
};
