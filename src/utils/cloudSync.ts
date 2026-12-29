import { upload } from '@vercel/blob/client';
import {
  PromoItem,
  PromoMediaType,
  ScreensaverSettings,
  StorageCapabilities,
  StoreBranchId,
  SyncedStoreState,
} from '../types/promo';
import { getMediaBlob, saveMediaBlob } from './mediaStorage';

const CLIENT_ID_STORAGE_KEY = 'sibs_mart_client_id_v1';
const ADMIN_TOKEN_STORAGE_KEY = 'sibs_mart_admin_token_v1';

export class AdminUnauthorizedError extends Error {
  constructor(message = 'Admin session expired or invalid. Please log in again.') {
    super(message);
    this.name = 'AdminUnauthorizedError';
  }
}

export function getStoredAdminToken(): string | null {
  try {
    return localStorage.getItem(ADMIN_TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredAdminToken(token: string | null): void {
  try {
    if (token) {
      localStorage.setItem(ADMIN_TOKEN_STORAGE_KEY, token);
    } else {
      localStorage.removeItem(ADMIN_TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function getAdminAuthHeaders(): Record<string, string> {
  const token = getStoredAdminToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export interface AdminAuthStatus {
  needsSetup: boolean;
  hasEnvPasscode: boolean;
  authenticated: boolean;
  storageConfigured: boolean;
}

export async function fetchAdminAuthStatus(): Promise<AdminAuthStatus> {
  const res = await fetch('/api/admin/auth', {
    method: 'GET',
    cache: 'no-store',
    headers: {
      Accept: 'application/json',
      ...getAdminAuthHeaders(),
    },
  });
  const data = (await res.json()) as Partial<AdminAuthStatus> & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Failed to check admin auth (${res.status})`);
  }
  return {
    needsSetup: Boolean(data.needsSetup),
    hasEnvPasscode: Boolean(data.hasEnvPasscode),
    authenticated: Boolean(data.authenticated),
    storageConfigured: data.storageConfigured !== false,
  };
}

export async function setupAdminPasscode(passcode: string): Promise<string> {
  const res = await fetch('/api/admin/auth', {
    method: 'POST',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'setup', passcode }),
  });
  const data = (await res.json()) as { token?: string; error?: string };
  if (!res.ok || !data.token) {
    throw new Error(data.error || 'Failed to configure Admin PIN.');
  }
  setStoredAdminToken(data.token);
  return data.token;
}

export async function loginAdminPasscode(passcode: string): Promise<string> {
  const res = await fetch('/api/admin/auth', {
    method: 'POST',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'login', passcode }),
  });
  const data = (await res.json()) as { token?: string; error?: string };
  if (!res.ok || !data.token) {
    throw new Error(data.error || 'Incorrect Admin PIN / Password.');
  }
  setStoredAdminToken(data.token);
  return data.token;
}

export async function changeAdminPasscode(
  currentPasscode: string,
  newPasscode: string
): Promise<string> {
  const res = await fetch('/api/admin/auth', {
    method: 'POST',
    cache: 'no-store',
    headers: {
      'Content-Type': 'application/json',
      ...getAdminAuthHeaders(),
    },
    body: JSON.stringify({
      action: 'change-pin',
      currentPasscode,
      newPasscode,
    }),
  });
  const data = (await res.json()) as { token?: string; error?: string };
  if (res.status === 401) {
    throw new AdminUnauthorizedError(data.error);
  }
  if (!res.ok || !data.token) {
    throw new Error(data.error || 'Failed to update Admin PIN.');
  }
  setStoredAdminToken(data.token);
  return data.token;
}

export interface AdminMediaFileItem {
  url: string;
  pathname: string;
  fileName: string;
  size: number;
  uploadedAt: number;
  usedBy: Array<{
    id: string;
    title: string;
    slideNumber: number;
    branch: StoreBranchId;
  }>;
}

export interface AdminMediaListResponse {
  files: AdminMediaFileItem[];
  totalBytes: number;
  referencedCount: number;
  orphanCount: number;
  capabilities: StorageCapabilities;
}

export async function fetchAdminMediaList(): Promise<AdminMediaListResponse> {
  const res = await fetch('/api/admin/media', {
    method: 'GET',
    cache: 'no-store',
    headers: {
      Accept: 'application/json',
      ...getAdminAuthHeaders(),
    },
  });
  const data = (await res.json()) as Partial<AdminMediaListResponse> & { error?: string };
  if (res.status === 401) {
    throw new AdminUnauthorizedError(data.error);
  }
  if (!res.ok) {
    throw new Error(data.error || `Failed to load media storage list (${res.status})`);
  }
  return {
    files: data.files ?? [],
    totalBytes: data.totalBytes ?? 0,
    referencedCount: data.referencedCount ?? 0,
    orphanCount: data.orphanCount ?? 0,
    capabilities: data.capabilities ?? {
      mode: 'local-disk',
      hasBlob: false,
      hasRedis: false,
      isVercel: false,
    },
  };
}

export async function deleteAdminMediaFiles(urls: string[]): Promise<number> {
  const res = await fetch('/api/admin/media', {
    method: 'DELETE',
    cache: 'no-store',
    headers: {
      'Content-Type': 'application/json',
      ...getAdminAuthHeaders(),
    },
    body: JSON.stringify({ urls }),
  });
  const data = (await res.json()) as { deletedCount?: number; error?: string };
  if (res.status === 401) {
    throw new AdminUnauthorizedError(data.error);
  }
  if (!res.ok) {
    throw new Error(data.error || `Failed to delete media (${res.status})`);
  }
  return data.deletedCount ?? 0;
}

export type FetchRemoteStateResult =
  | {
      kind: 'unchanged';
      version: number;
      updatedAt: number;
      capabilities: StorageCapabilities;
    }
  | {
      kind: 'ok';
      state: SyncedStoreState;
      capabilities: StorageCapabilities;
    }
  | {
      kind: 'empty';
      state: null;
      capabilities: StorageCapabilities;
    };

export function getOrCreateClientId(): string {
  try {
    const existing = localStorage.getItem(CLIENT_ID_STORAGE_KEY);
    if (existing) return existing;
    const created = `device-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    localStorage.setItem(CLIENT_ID_STORAGE_KEY, created);
    return created;
  } catch {
    return `device-${Math.random().toString(36).slice(2, 8)}`;
  }
}

export function isCloudMediaUrl(url?: string): boolean {
  return Boolean(url && /^https?:\/\//i.test(url));
}

export function getPlayableMediaUrl(url?: string): string | undefined {
  if (!url) return undefined;
  if (url.includes('.private.blob.vercel-storage.com/')) {
    return `/api/media?url=${encodeURIComponent(url)}`;
  }
  return url;
}

export function isLocalServerMediaUrl(url?: string): boolean {
  return Boolean(url && url.startsWith('/api/local-media/'));
}

export function isPromoPendingCloudUpload(promo: PromoItem): boolean {
  if (promo.sourceKind !== 'uploaded') return false;
  return !isCloudMediaUrl(promo.mediaUrl);
}

export function isPromoBrowserOnly(promo: PromoItem): boolean {
  if (promo.sourceKind !== 'uploaded') return false;
  return !promo.mediaUrl;
}

export async function fetchRemoteState(
  branch: StoreBranchId = 'main',
  sinceVersion?: number
): Promise<FetchRemoteStateResult> {
  const params = new URLSearchParams();
  params.set('branch', branch);
  if (sinceVersion !== undefined && Number.isFinite(sinceVersion)) {
    params.set('sinceVersion', String(sinceVersion));
  }
  const res = await fetch(`/api/state?${params.toString()}`, {
    method: 'GET',
    cache: 'no-store',
    headers: { Accept: 'application/json' },
  });

  const data = (await res.json()) as {
    status?: 'unchanged' | 'ok' | 'empty';
    version?: number;
    updatedAt?: number;
    state?: SyncedStoreState | null;
    capabilities?: StorageCapabilities;
    error?: string;
  };

  if (!res.ok) {
    throw new Error(data.error || `Failed to load sync state (${res.status})`);
  }

  const capabilities: StorageCapabilities = data.capabilities ?? {
    mode: 'local-disk',
    hasBlob: false,
    hasRedis: false,
    isVercel: false,
  };

  if (data.status === 'unchanged' && typeof data.version === 'number') {
    return {
      kind: 'unchanged',
      version: data.version,
      updatedAt: data.updatedAt ?? Date.now(),
      capabilities,
    };
  }

  if (data.status === 'ok' && data.state) {
    return {
      kind: 'ok',
      state: data.state,
      capabilities,
    };
  }

  return {
    kind: 'empty',
    state: null,
    capabilities,
  };
}

export async function pushRemoteState(
  promos: PromoItem[],
  settings: ScreensaverSettings,
  branch: StoreBranchId = 'main'
): Promise<{ state: SyncedStoreState; capabilities: StorageCapabilities }> {
  const res = await fetch(`/api/state?branch=${encodeURIComponent(branch)}`, {
    method: 'POST',
    cache: 'no-store',
    headers: {
      'Content-Type': 'application/json',
      ...getAdminAuthHeaders(),
    },
    body: JSON.stringify({
      branch,
      promos,
      settings,
      updatedBy: getOrCreateClientId(),
    }),
  });

  const data = (await res.json()) as {
    status?: string;
    state?: SyncedStoreState;
    capabilities?: StorageCapabilities;
    error?: string;
  };

  if (res.status === 401) {
    throw new AdminUnauthorizedError(data.error);
  }

  if (!res.ok || !data.state) {
    throw new Error(data.error || `Failed to save sync state (${res.status})`);
  }

  return {
    state: data.state,
    capabilities: data.capabilities ?? {
      mode: 'local-disk',
      hasBlob: false,
      hasRedis: false,
      isVercel: false,
    },
  };
}

function sanitizeUploadFilename(name: string, mediaType: PromoMediaType): string {
  const fallback = mediaType === 'video' ? 'promo-video.mp4' : 'promo-image.jpg';
  const cleaned = (name || fallback).replace(/[^a-zA-Z0-9._-]+/g, '_');
  return cleaned || fallback;
}

function uploadToLocalServer(
  file: Blob,
  fileName: string,
  contentType: string,
  onProgress?: (percentage: number) => void,
  abortSignal?: AbortSignal
): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/local-media');
    xhr.setRequestHeader('X-File-Name', encodeURIComponent(fileName));
    xhr.setRequestHeader('Content-Type', contentType);

    const token = getStoredAdminToken();
    if (token) {
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    }

    if (abortSignal) {
      if (abortSignal.aborted) {
        reject(new Error('Upload cancelled.'));
        return;
      }
      abortSignal.addEventListener(
        'abort',
        () => {
          xhr.abort();
          reject(new Error('Upload cancelled.'));
        },
        { once: true }
      );
    }

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && evt.total > 0) {
        onProgress?.(Math.min(100, Math.round((evt.loaded / evt.total) * 100)));
      }
    };

    xhr.onload = () => {
      try {
        const payload = JSON.parse(xhr.responseText || '{}') as {
          url?: string;
          error?: string;
        };
        if (xhr.status === 401) {
          reject(new AdminUnauthorizedError(payload.error));
          return;
        }
        if (xhr.status >= 200 && xhr.status < 300 && payload.url) {
          onProgress?.(100);
          resolve(payload.url);
        } else {
          reject(new Error(payload.error || `Local upload failed (${xhr.status})`));
        }
      } catch {
        reject(new Error(`Local upload failed (${xhr.status})`));
      }
    };

    xhr.onerror = () => reject(new Error('Network error while uploading to local server.'));
    xhr.onabort = () => reject(new Error('Upload cancelled.'));
    xhr.send(file);
  });
}

export interface UploadedMediaResult {
  mediaUrl?: string;
  mediaId?: string;
  objectPreviewUrl?: string;
}

export async function uploadPromoMedia(
  file: Blob,
  options: {
    fileName?: string;
    mimeType?: string;
    mediaType: PromoMediaType;
    capabilities: StorageCapabilities | null;
    onProgress?: (percentage: number) => void;
    abortSignal?: AbortSignal;
  }
): Promise<UploadedMediaResult> {
  const { fileName, mimeType, mediaType, capabilities, onProgress, abortSignal } = options;
  const resolvedName = sanitizeUploadFilename(
    fileName || (file instanceof File ? file.name : ''),
    mediaType
  );
  const resolvedType =
    mimeType ||
    (file instanceof File && file.type ? file.type : '') ||
    file.type ||
    (mediaType === 'video' ? 'video/mp4' : 'image/jpeg');

  if (capabilities?.hasBlob) {
    const pathname = `sibsmart-media/${Date.now()}-${resolvedName}`;
    const preferredAccess = capabilities.blobAccess ?? 'public';

    const performUpload = (access: 'public' | 'private') =>
      upload(pathname, file, {
        access,
        handleUploadUrl: '/api/blob/upload',
        headers: getAdminAuthHeaders(),
        contentType: resolvedType,
        multipart: file.size > 5 * 1024 * 1024,
        abortSignal,
        onUploadProgress: (evt) => {
          onProgress?.(Math.min(100, Math.round(evt.percentage)));
        },
      });

    try {
      const blob = await performUpload(preferredAccess);
      return { mediaUrl: blob.url };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err ?? '');
      const retryAccess: 'public' | 'private' | null =
        /private store|cannot use public access/i.test(msg)
          ? 'private'
          : /public store|cannot use private access/i.test(msg)
          ? 'public'
          : null;

      if (retryAccess && retryAccess !== preferredAccess) {
        const blob = await performUpload(retryAccess);
        return { mediaUrl: blob.url };
      }
      throw err;
    }
  }

  if (!capabilities || capabilities.mode === 'local-disk') {
    try {
      const localUrl = await uploadToLocalServer(
        file,
        resolvedName,
        resolvedType,
        onProgress,
        abortSignal
      );
      return {
        mediaUrl: localUrl,
      };
    } catch (error) {
      if (
        error instanceof AdminUnauthorizedError ||
        abortSignal?.aborted ||
        (error instanceof Error && error.message === 'Upload cancelled.')
      ) {
        throw error;
      }
      // Fallback to browser IndexedDB if local dev middleware is unavailable (e.g., vite preview)
    }
  }

  if (capabilities?.mode === 'unconfigured') {
    throw new Error(
      'Cloud storage is not connected on Vercel yet. Connect Vercel Blob (BLOB_READ_WRITE_TOKEN) in Vercel Project Storage and redeploy.'
    );
  }

  const mediaId = `media-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  await saveMediaBlob(mediaId, file);
  const objectPreviewUrl = URL.createObjectURL(file);
  onProgress?.(100);
  return {
    mediaId,
    objectPreviewUrl,
  };
}

export async function loadBlobForLocalPromo(promo: PromoItem): Promise<Blob | null> {
  if (isLocalServerMediaUrl(promo.mediaUrl) && promo.mediaUrl) {
    try {
      const res = await fetch(promo.mediaUrl);
      if (res.ok) {
        return await res.blob();
      }
    } catch {
      // Fall through to IndexedDB lookup if available
    }
  }

  if (promo.mediaId) {
    return await getMediaBlob(promo.mediaId);
  }

  return null;
}

export async function migratePromosMedia(
  promosToMigrate: PromoItem[],
  capabilities: StorageCapabilities,
  onItemProgress: (info: {
    index: number;
    total: number;
    title: string;
    percentage: number;
  }) => void
): Promise<{
  updatedMap: Record<string, PromoItem>;
  failedTitles: string[];
}> {
  const updatedMap: Record<string, PromoItem> = {};
  const failedTitles: string[] = [];

  for (let i = 0; i < promosToMigrate.length; i++) {
    const promo = promosToMigrate[i];
    onItemProgress({
      index: i + 1,
      total: promosToMigrate.length,
      title: promo.title || promo.fileName || 'Media',
      percentage: 0,
    });

    try {
      const blob = await loadBlobForLocalPromo(promo);
      if (!blob) {
        failedTitles.push(promo.title || promo.id);
        continue;
      }

      const uploaded = await uploadPromoMedia(blob, {
        fileName: promo.fileName,
        mimeType: promo.mimeType || blob.type,
        mediaType: promo.type,
        capabilities,
        onProgress: (pct) => {
          onItemProgress({
            index: i + 1,
            total: promosToMigrate.length,
            title: promo.title || promo.fileName || 'Media',
            percentage: pct,
          });
        },
      });

      if (!uploaded.mediaUrl) {
        failedTitles.push(promo.title || promo.id);
        continue;
      }

      updatedMap[promo.id] = {
        ...promo,
        mediaUrl: uploaded.mediaUrl,
        mediaId: undefined,
        fileSize: promo.fileSize ?? blob.size,
        mimeType: promo.mimeType || blob.type || undefined,
        updatedAt: Date.now(),
      };
    } catch (error) {
      if (error instanceof AdminUnauthorizedError) {
        throw error;
      }
      failedTitles.push(promo.title || promo.id);
    }
  }

  return { updatedMap, failedTitles };
}
