import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  Database,
  Download,
  ExternalLink,
  Film,
  HardDrive,
  Image as ImageIcon,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  getBranchMeta,
  PromoItem,
  ScreensaverSettings,
  StorageCapabilities,
  StoreBranchId,
} from '../types/promo';
import {
  AdminMediaFileItem,
  AdminUnauthorizedError,
  deleteAdminMediaFiles,
  fetchAdminMediaList,
  getPlayableMediaUrl,
} from '../utils/cloudSync';
import { formatFileSize } from '../utils/mediaStorage';

interface AdminDatabaseTabProps {
  branch: StoreBranchId;
  promos: PromoItem[];
  settings: ScreensaverSettings;
  capabilities: StorageCapabilities | null;
  syncVersion: number | null;
  lastSyncedAt: number | null;
  onImportDatabase: (promos: PromoItem[], settings: ScreensaverSettings) => Promise<void>;
  onAuthExpired: () => void;
}

export const AdminDatabaseTab: React.FC<AdminDatabaseTabProps> = ({
  branch,
  promos,
  settings,
  capabilities,
  syncVersion,
  lastSyncedAt,
  onImportDatabase,
  onAuthExpired,
}) => {
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const [files, setFiles] = useState<AdminMediaFileItem[]>([]);
  const [totalBytes, setTotalBytes] = useState(0);
  const [orphanCount, setOrphanCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [deletingUrl, setDeletingUrl] = useState<string | null>(null);
  const [cleaningOrphans, setCleaningOrphans] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [showRawJson, setShowRawJson] = useState(false);

  const loadMedia = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetchAdminMediaList();
      setFiles(res.files);
      setTotalBytes(res.totalBytes);
      setOrphanCount(res.orphanCount);
    } catch (err) {
      if (err instanceof AdminUnauthorizedError) {
        onAuthExpired();
        return;
      }
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat daftar file storage.');
    } finally {
      setLoading(false);
    }
  }, [onAuthExpired]);

  useEffect(() => {
    loadMedia();
  }, [loadMedia, syncVersion]);

  const handleDeleteSingle = async (item: AdminMediaFileItem) => {
    if (
      item.usedBy.length > 0 &&
      !window.confirm(
        `File "${item.fileName}" masih dipakai oleh slide promo (${item.usedBy
          .map((u) => `#${u.slideNumber} ${u.title}`)
          .join(', ')}). Tetap hapus dari storage?`
      )
    ) {
      return;
    }

    setDeletingUrl(item.url);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await deleteAdminMediaFiles([item.url]);
      setStatusMsg(`File "${item.fileName}" berhasil dihapus dari storage.`);
      await loadMedia();
    } catch (err) {
      if (err instanceof AdminUnauthorizedError) {
        onAuthExpired();
        return;
      }
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menghapus file.');
    } finally {
      setDeletingUrl(null);
    }
  };

  const handleCleanOrphans = async () => {
    const orphanUrls = files.filter((f) => f.usedBy.length === 0).map((f) => f.url);
    if (orphanUrls.length === 0) return;

    setCleaningOrphans(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const deleted = await deleteAdminMediaFiles(orphanUrls);
      setStatusMsg(`${deleted} file tidak terpakai berhasil dibersihkan.`);
      await loadMedia();
    } catch (err) {
      if (err instanceof AdminUnauthorizedError) {
        onAuthExpired();
        return;
      }
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membersihkan file.');
    } finally {
      setCleaningOrphans(false);
    }
  };

  const handleCopyUrl = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedUrl(url);
      window.setTimeout(() => setCopiedUrl((curr) => (curr === url ? null : curr)), 2000);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const handleExportJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      version: syncVersion,
      promos,
      settings,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `amanmart-${branch}-database-v${syncVersion ?? 0}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportJson = async (file: File | null) => {
    if (!file) return;
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as {
        promos?: unknown;
        settings?: unknown;
      };
      if (!Array.isArray(parsed.promos) || !parsed.settings || typeof parsed.settings !== 'object') {
        throw new Error('Format file backup JSON tidak valid.');
      }
      await onImportDatabase(
        parsed.promos as PromoItem[],
        parsed.settings as ScreensaverSettings
      );
      setStatusMsg(`Database berhasil direstore (${parsed.promos.length} promo).`);
    } catch (err) {
      if (err instanceof AdminUnauthorizedError) {
        onAuthExpired();
        return;
      }
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membaca file JSON.');
    } finally {
      if (importInputRef.current) {
        importInputRef.current.value = '';
      }
    }
  };

  const isVideoFile = (name: string) =>
    /\.(mp4|webm|mov|m4v|mkv|avi|ogv)$/i.test(name);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-[#D8E4DA] rounded-xl p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#4A6852]">
            <HardDrive className="w-4 h-4 text-[#0B4A1E]" />
            <span>Total Media Storage</span>
          </div>
          <p className="font-display text-2xl font-bold text-[#0E2414] mt-2 font-mono tabular-nums">
            {totalBytes > 0 ? formatFileSize(totalBytes) : '0 KB'}
          </p>
          <p className="text-xs text-[#4A6852] mt-1">
            {files.length} file tersimpan di{' '}
            {capabilities?.hasBlob ? 'Vercel Blob' : 'Local Server'}
          </p>
        </div>

        <div className="bg-white border border-[#D8E4DA] rounded-xl p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#4A6852]">
            <Database className="w-4 h-4 text-[#0B4A1E]" />
            <span>Database Playlist</span>
          </div>
          <p className="font-display text-2xl font-bold text-[#0E2414] mt-2 font-mono tabular-nums">
            {promos.length} record
          </p>
          <p className="text-xs text-[#4A6852] mt-1 font-mono tabular-nums">
            {syncVersion !== null ? `Versi v${syncVersion}` : 'Belum tersinkron'} ·{' '}
            {lastSyncedAt
              ? new Date(lastSyncedAt).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                })
              : '-'}
          </p>
        </div>

        <div className="bg-white border border-[#D8E4DA] rounded-xl p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#4A6852]">
            <Trash2 className="w-4 h-4 text-[#0B4A1E]" />
            <span>File Tidak Terpakai</span>
          </div>
          <p className="font-display text-2xl font-bold text-[#0E2414] mt-2 font-mono tabular-nums">
            {orphanCount} file
          </p>
          <p className="text-xs text-[#4A6852] mt-1">
            {orphanCount > 0
              ? 'Bisa dihapus untuk menghemat kuota storage'
              : 'Semua file media terhubung ke playlist'}
          </p>
        </div>
      </div>

      {statusMsg && (
        <div className="px-4 py-3 rounded-lg bg-[#EEF5EF] border border-[#B7D7BD] text-xs font-medium text-[#0B4A1E]">
          {statusMsg}
        </div>
      )}

      {errorMsg && (
        <div className="px-4 py-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs font-medium text-[#991B1B]">
          {errorMsg}
        </div>
      )}

      <div className="bg-white border border-[#D8E4DA] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E5EEE6] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-bold text-[#112416]">
              Daftar File Media di Storage ({files.length})
            </h3>
            <p className="text-xs text-[#4A6852] mt-0.5">
              Pantau seluruh video dan gambar yang tersimpan di cloud/server serta cek apakah masih
              aktif dipakai di playlist.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {orphanCount > 0 && (
              <button
                type="button"
                onClick={handleCleanOrphans}
                disabled={cleaningOrphans}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#991B1B] bg-[#FEF2F2] hover:bg-[#FEE2E2] border border-[#FECACA] rounded-lg transition-colors cursor-pointer disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>
                  {cleaningOrphans
                    ? 'Membersihkan...'
                    : `Bersihkan ${orphanCount} File Kosong`}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={loadMedia}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0B4A1E] bg-[#EEF5EF] hover:bg-[#DFECE1] border border-[#C7D8C9] rounded-lg transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Muat Ulang</span>
            </button>
          </div>
        </div>

        {files.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#4A6852]">
            {loading
              ? 'Memuat daftar file media...'
              : 'Belum ada file video atau gambar yang diupload ke storage.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#F6FAF6] border-b border-[#E5EEE6] text-[#35533E]">
                  <th className="py-3 px-4 font-semibold">Nama File</th>
                  <th className="py-3 px-4 font-semibold">Ukuran</th>
                  <th className="py-3 px-4 font-semibold">Status Pemakaian</th>
                  <th className="py-3 px-4 font-semibold">Tanggal Upload</th>
                  <th className="py-3 px-4 font-semibold text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF3EE]">
                {files.map((item) => {
                  const isVid = isVideoFile(item.fileName);
                  const isUsed = item.usedBy.length > 0;
                  return (
                    <tr key={item.url} className="hover:bg-[#FAFDF9]">
                      <td className="py-3 px-4 max-w-[260px]">
                        <div className="flex items-center gap-2.5">
                          <span className="p-1.5 rounded-md bg-[#EEF5EF] text-[#0B4A1E] shrink-0">
                            {isVid ? (
                              <Film className="w-3.5 h-3.5" />
                            ) : (
                              <ImageIcon className="w-3.5 h-3.5" />
                            )}
                          </span>
                          <span className="font-medium text-[#112416] truncate" title={item.fileName}>
                            {item.fileName}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-[#35533E] whitespace-nowrap">
                        {formatFileSize(item.size)}
                      </td>
                      <td className="py-3 px-4">
                        {isUsed ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#EEF5EF] text-[#0B4A1E] font-semibold">
                            Dipakai:{' '}
                            {item.usedBy
                              .map((u) => `${getBranchMeta(u.branch).name} #${u.slideNumber}`)
                              .join(', ')}
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#FEF3C7] text-[#92400E] font-semibold">
                            Tidak terpakai
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-[#4A6852] whitespace-nowrap">
                        {new Date(item.uploadedAt).toLocaleString([], {
                          dateStyle: 'short',
                          timeStyle: 'short',
                        })}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleCopyUrl(item.url)}
                            title="Salin URL"
                            className="p-1.5 rounded-md text-[#35533E] hover:bg-[#EEF5EF] cursor-pointer"
                          >
                            {copiedUrl === item.url ? (
                              <Check className="w-3.5 h-3.5 text-[#0B4A1E]" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <a
                            href={getPlayableMediaUrl(item.url) || item.url}
                            target="_blank"
                            rel="noreferrer"
                            title="Buka media"
                            className="p-1.5 rounded-md text-[#35533E] hover:bg-[#EEF5EF]"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                          <button
                            type="button"
                            onClick={() => handleDeleteSingle(item)}
                            disabled={deletingUrl === item.url}
                            title="Hapus file dari storage"
                            className="p-1.5 rounded-md text-[#991B1B] hover:bg-[#FEF2F2] cursor-pointer disabled:opacity-40"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="bg-white border border-[#D8E4DA] rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="font-display text-base font-bold text-[#112416]">
              Backup &amp; Inspeksi Data JSON
            </h3>
            <p className="text-xs text-[#4A6852] mt-0.5">
              Unduh cadangan playlist &amp; pengaturan toko, atau restore dari file JSON.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <input
              ref={importInputRef}
              type="file"
              accept="application/json,.json"
              onChange={(e) => handleImportJson(e.target.files?.[0] ?? null)}
              className="hidden"
            />
            <button
              type="button"
              onClick={handleExportJson}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0B4A1E] bg-[#EEF5EF] hover:bg-[#DFECE1] border border-[#C7D8C9] rounded-lg transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export JSON</span>
            </button>
            <button
              type="button"
              onClick={() => importInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#35533E] bg-white hover:bg-[#F3F8F3] border border-[#C7D8C9] rounded-lg transition-colors cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Import JSON</span>
            </button>
            <button
              type="button"
              onClick={() => setShowRawJson((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#35533E] bg-[#F4F7F4] hover:bg-[#E8EFE8] rounded-lg transition-colors cursor-pointer"
            >
              <Code2 className="w-3.5 h-3.5" />
              <span>{showRawJson ? 'Tutup JSON' : 'Lihat JSON'}</span>
            </button>
          </div>
        </div>

        {showRawJson && (
          <pre className="p-4 rounded-lg bg-[#09150D] text-[#B7F29E] text-[11px] font-mono overflow-x-auto max-h-80">
            {JSON.stringify({ version: syncVersion, promos, settings }, null, 2)}
          </pre>
        )}
      </div>
    </div>
  );
};
