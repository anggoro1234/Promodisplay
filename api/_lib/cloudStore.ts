import fs from 'node:fs/promises';
import path from 'node:path';
import { del } from '@vercel/blob';
import { Redis } from '@upstash/redis';
import {
  detectBlobAccess,
  getCachedBlobAccess,
  putBlobAuto,
  readBlobJsonAuto,
} from './blobClient.js';
import { getDefaultSettingsForBranch } from './defaults.js';
import {
  normalizeBranchId,
  VALID_BRANCH_IDS,
  type BackgroundMode,
  type PromoFitMode,
  type PromoItem,
  type PromoMediaType,
  type PromoSourceKind,
  type ScreensaverSettings,
  type StorageCapabilities,
  type StoreBranchId,
  type SyncedStoreState,
  type TemplateTheme,
} from './types.js';

export const LOCAL_DATA_DIR = path.resolve(process.cwd(), '.sibsmart-local');
export const LOCAL_MEDIA_DIR = path.join(LOCAL_DATA_DIR, 'media');

function getRedisStateKey(branch: StoreBranchId): string {
  return branch === 'main' ? 'sibsmart:state:v1' : `sibsmart:state:${branch}:v1`;
}

function getBlobStatePath(branch: StoreBranchId): string {
  return branch === 'main'
    ? '_sibsmart/playlist-state.json'
    : `_sibsmart/playlist-state-${branch}.json`;
}

function getLocalStateFile(branch: StoreBranchId): string {
  return branch === 'main'
    ? path.join(LOCAL_DATA_DIR, 'state.json')
    : path.join(LOCAL_DATA_DIR, `state-${branch}.json`);
}

export function isConfiguredEnvValue(value?: string): value is string {
  const trimmed = value?.trim();
  if (!trimmed) return false;
  if (
    trimmed.includes('MASUKKAN_') ||
    trimmed.includes('your-upstash-redis') ||
    trimmed.startsWith('MY_')
  ) {
    return false;
  }
  return true;
}

export function getConfiguredBlobToken(): string | null {
  const direct = process.env.BLOB_READ_WRITE_TOKEN;
  if (isConfiguredEnvValue(direct)) {
    return direct.trim();
  }

  for (const [key, val] of Object.entries(process.env)) {
    if (
      key.endsWith('_READ_WRITE_TOKEN') &&
      isConfiguredEnvValue(val) &&
      val.trim().startsWith('vercel_blob_rw_')
    ) {
      return val.trim();
    }
  }
  return null;
}

export function getConfiguredRedisCredentials(): { url: string; token: string } | null {
  const explicitPairs: Array<[string | undefined, string | undefined]> = [
    [process.env.UPSTASH_REDIS_REST_URL, process.env.UPSTASH_REDIS_REST_TOKEN],
    [process.env.KV_REST_API_URL, process.env.KV_REST_API_TOKEN],
  ];

  for (const [rawUrl, rawToken] of explicitPairs) {
    if (isConfiguredEnvValue(rawUrl) && isConfiguredEnvValue(rawToken)) {
      return { url: rawUrl.trim(), token: rawToken.trim() };
    }
  }

  for (const [key, rawUrl] of Object.entries(process.env)) {
    if (!isConfiguredEnvValue(rawUrl)) continue;
    let tokenKey: string | null = null;
    if (key.endsWith('_KV_REST_API_URL')) {
      tokenKey = key.replace(/_KV_REST_API_URL$/, '_KV_REST_API_TOKEN');
    } else if (key.endsWith('_UPSTASH_REDIS_REST_URL')) {
      tokenKey = key.replace(/_UPSTASH_REDIS_REST_URL$/, '_UPSTASH_REDIS_REST_TOKEN');
    } else if (key.endsWith('_REST_URL')) {
      tokenKey = key.replace(/_REST_URL$/, '_REST_TOKEN');
    }
    if (tokenKey && isConfiguredEnvValue(process.env[tokenKey])) {
      return { url: rawUrl.trim(), token: process.env[tokenKey]!.trim() };
    }
  }

  return null;
}

export function getStorageCapabilities(): StorageCapabilities {
  const hasBlob = Boolean(getConfiguredBlobToken());
  const hasRedis = Boolean(getConfiguredRedisCredentials());
  const isVercel = Boolean(process.env.VERCEL);
  const blobAccess = getCachedBlobAccess() ?? undefined;

  const mode =
    hasBlob && hasRedis
      ? 'cloud-full'
      : hasBlob
      ? 'cloud-blob-only'
      : isVercel
      ? 'unconfigured'
      : 'local-disk';

  return {
    mode,
    hasBlob,
    hasRedis,
    isVercel,
    ...(blobAccess ? { blobAccess } : {}),
  };
}

export async function resolveStorageCapabilities(): Promise<StorageCapabilities> {
  const token = getConfiguredBlobToken();
  if (token && !getCachedBlobAccess()) {
    await detectBlobAccess(token);
  }
  return getStorageCapabilities();
}

export function getRedisClient(): Redis | null {
  const creds = getConfiguredRedisCredentials();
  if (!creds) return null;
  return new Redis({ url: creds.url, token: creds.token });
}

function sanitizePromoType(value: unknown): PromoMediaType {
  return value === 'video' ? 'video' : 'image';
}

function sanitizeSourceKind(value: unknown): PromoSourceKind {
  if (value === 'url' || value === 'template') return value;
  return 'uploaded';
}

function sanitizeFitMode(value: unknown): PromoFitMode {
  return value === 'contain' ? 'contain' : 'cover';
}

function sanitizeTheme(value: unknown): TemplateTheme | undefined {
  if (value === 'forest' || value === 'lime' || value === 'alabaster') {
    return value;
  }
  return undefined;
}

export function sanitizePromos(input: unknown): PromoItem[] {
  if (!Array.isArray(input)) return [];

  const sanitized: PromoItem[] = [];
  for (const raw of input) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    const id = typeof item.id === 'string' && item.id.trim() ? item.id.trim() : null;
    if (!id) continue;

    const type = sanitizePromoType(item.type);
    const sourceKind = sanitizeSourceKind(item.sourceKind);
    const durationNum = Number(item.durationSec);
    const durationSec = Number.isFinite(durationNum)
      ? Math.max(3, Math.min(300, Math.round(durationNum)))
      : type === 'video'
      ? 15
      : 8;

    const promo: PromoItem = {
      id,
      type,
      sourceKind,
      mediaId: typeof item.mediaId === 'string' && item.mediaId ? item.mediaId : undefined,
      mediaUrl: typeof item.mediaUrl === 'string' && item.mediaUrl ? item.mediaUrl : undefined,
      fileName: typeof item.fileName === 'string' && item.fileName ? item.fileName : undefined,
      fileSize:
        typeof item.fileSize === 'number' && Number.isFinite(item.fileSize) && item.fileSize > 0
          ? item.fileSize
          : undefined,
      mimeType: typeof item.mimeType === 'string' && item.mimeType ? item.mimeType : undefined,
      title: typeof item.title === 'string' ? item.title.slice(0, 200) : 'Amanmart Promotion',
      subtitle: typeof item.subtitle === 'string' ? item.subtitle.slice(0, 600) : '',
      offerLabel: typeof item.offerLabel === 'string' ? item.offerLabel.slice(0, 120) : '',
      validUntil: typeof item.validUntil === 'string' ? item.validUntil.slice(0, 120) : '',
      durationSec,
      playFullVideo: type === 'video' ? Boolean(item.playFullVideo) : false,
      fitMode: sanitizeFitMode(item.fitMode),
      showOverlay: Boolean(item.showOverlay),
      active: item.active !== false,
      templateTheme:
        sourceKind === 'template' ? sanitizeTheme(item.templateTheme) ?? 'forest' : undefined,
      updatedAt:
        typeof item.updatedAt === 'number' && Number.isFinite(item.updatedAt)
          ? item.updatedAt
          : Date.now(),
    };

    sanitized.push(promo);
  }

  return sanitized;
}

function sanitizeBackgroundMode(value: unknown): BackgroundMode {
  if (value === 'centered' || value === 'tiled' || value === 'framed') return value;
  return 'tiled';
}

export function sanitizeSettings(
  input: unknown,
  branch: StoreBranchId = 'main'
): ScreensaverSettings {
  const defaults = getDefaultSettingsForBranch(branch);
  if (!input || typeof input !== 'object') {
    return { ...defaults };
  }
  const raw = input as Record<string, unknown>;
  const idleNum = Number(raw.idleTimeoutSec);
  const opacityNum = Number(raw.backgroundOpacity);

  return {
    idleTimeoutSec:
      Number.isFinite(idleNum) && idleNum >= 0 && idleNum <= 3600
        ? Math.round(idleNum)
        : defaults.idleTimeoutSec,
    showClockAndBrand:
      typeof raw.showClockAndBrand === 'boolean'
        ? raw.showClockAndBrand
        : defaults.showClockAndBrand,
    muteVideos:
      typeof raw.muteVideos === 'boolean' ? raw.muteVideos : defaults.muteVideos,
    exitOnAnyClick:
      typeof raw.exitOnAnyClick === 'boolean'
        ? raw.exitOnAnyClick
        : defaults.exitOnAnyClick,
    backgroundMode: sanitizeBackgroundMode(raw.backgroundMode),
    backgroundOpacity:
      Number.isFinite(opacityNum)
        ? Math.max(0.05, Math.min(0.35, Number(opacityNum.toFixed(2))))
        : defaults.backgroundOpacity,
    storeTitle:
      typeof raw.storeTitle === 'string'
        ? raw.storeTitle.slice(0, 80)
        : defaults.storeTitle,
    storeTagline:
      typeof raw.storeTagline === 'string'
        ? raw.storeTagline.slice(0, 120)
        : defaults.storeTagline,
    runningBannerNote:
      typeof raw.runningBannerNote === 'string'
        ? raw.runningBannerNote.slice(0, 240)
        : defaults.runningBannerNote,
  };
}

function normalizeStatePayload(
  raw: unknown,
  branch: StoreBranchId
): SyncedStoreState | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.promos)) return null;

  return {
    version:
      typeof obj.version === 'number' && Number.isFinite(obj.version) ? obj.version : 1,
    updatedAt:
      typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt)
        ? obj.updatedAt
        : Date.now(),
    updatedBy: typeof obj.updatedBy === 'string' ? obj.updatedBy : undefined,
    branch,
    promos: sanitizePromos(obj.promos),
    settings: sanitizeSettings(obj.settings, branch),
  };
}

export async function readStoreState(rawBranch?: string | null): Promise<{
  found: boolean;
  state: SyncedStoreState | null;
  capabilities: StorageCapabilities;
  branch: StoreBranchId;
}> {
  const branch = normalizeBranchId(rawBranch);
  const capabilities = getStorageCapabilities();

  if (capabilities.hasRedis) {
    const redis = getRedisClient();
    if (redis) {
      const raw = await redis.get<SyncedStoreState>(getRedisStateKey(branch));
      const state = normalizeStatePayload(raw, branch);
      return { found: Boolean(state), state, capabilities, branch };
    }
  }

  const blobToken = getConfiguredBlobToken();
  if (capabilities.hasBlob && blobToken) {
    const raw = await readBlobJsonAuto<SyncedStoreState>(
      getBlobStatePath(branch),
      blobToken
    );
    const state = normalizeStatePayload(raw, branch);
    const updatedCaps = getStorageCapabilities();
    return { found: Boolean(state), state, capabilities: updatedCaps, branch };
  }

  if (!capabilities.isVercel) {
    try {
      const content = await fs.readFile(getLocalStateFile(branch), 'utf8');
      const state = normalizeStatePayload(JSON.parse(content), branch);
      return { found: Boolean(state), state, capabilities, branch };
    } catch {
      return { found: false, state: null, capabilities, branch };
    }
  }

  return { found: false, state: null, capabilities, branch };
}

async function cleanupOrphanedMedia(
  prevPromos: PromoItem[],
  nextPromos: PromoItem[],
  capabilities: StorageCapabilities,
  currentBranch: StoreBranchId
): Promise<void> {
  const activeUrls = new Set(
    nextPromos
      .map((p) => p.mediaUrl)
      .filter((u): u is string => typeof u === 'string' && u.length > 0)
  );

  const candidateRemovedUrls = Array.from(
    new Set(
      prevPromos
        .map((p) => p.mediaUrl)
        .filter(
          (u): u is string =>
            typeof u === 'string' && u.length > 0 && !activeUrls.has(u)
        )
    )
  );

  if (candidateRemovedUrls.length === 0) return;

  // Ensure media still referenced by other store branches is never deleted
  for (const otherBranch of VALID_BRANCH_IDS) {
    if (otherBranch === currentBranch) continue;
    try {
      const other = await readStoreState(otherBranch);
      if (other.state) {
        for (const p of other.state.promos) {
          if (p.mediaUrl) activeUrls.add(p.mediaUrl);
        }
      }
    } catch {
      // Ignore read failures on other branches
    }
  }

  const removedUrls = candidateRemovedUrls.filter((u) => !activeUrls.has(u));
  if (removedUrls.length === 0) return;

  const blobToken = getConfiguredBlobToken();
  if (capabilities.hasBlob && blobToken) {
    const blobUrls = removedUrls.filter(
      (url) =>
        url.includes('.blob.vercel-storage.com/') && url.includes('sibsmart-media/')
    );
    if (blobUrls.length > 0) {
      await del(blobUrls, { token: blobToken }).catch(() => {});
    }
  }

  if (!capabilities.isVercel) {
    const localUrls = removedUrls.filter((url) => url.startsWith('/api/local-media/'));
    for (const url of localUrls) {
      const fileName = path.basename(decodeURIComponent(url.replace('/api/local-media/', '')));
      if (!fileName || fileName.includes('..')) continue;
      const target = path.join(LOCAL_MEDIA_DIR, fileName);
      await fs.unlink(target).catch(() => {});
    }
  }
}

export async function writeStoreState(input: {
  branch?: string | null;
  promos: unknown;
  settings: unknown;
  updatedBy?: string;
}): Promise<{
  state: SyncedStoreState;
  capabilities: StorageCapabilities;
  branch: StoreBranchId;
}> {
  const branch = normalizeBranchId(input.branch);
  const capabilities = getStorageCapabilities();
  if (capabilities.mode === 'unconfigured') {
    throw new Error(
      'Cloud storage is not configured on Vercel. Add BLOB_READ_WRITE_TOKEN and Upstash Redis.'
    );
  }

  let prevState: SyncedStoreState | null = null;
  try {
    const current = await readStoreState(branch);
    prevState = current.state;
  } catch {
    prevState = null;
  }

  const nextState: SyncedStoreState = {
    version: (prevState?.version ?? 0) + 1,
    updatedAt: Date.now(),
    updatedBy: input.updatedBy?.slice(0, 64),
    branch,
    promos: sanitizePromos(input.promos),
    settings: sanitizeSettings(input.settings, branch),
  };

  if (capabilities.hasRedis) {
    const redis = getRedisClient();
    if (!redis) {
      throw new Error('Redis client could not be initialized.');
    }
    await redis.set(getRedisStateKey(branch), nextState);
  } else if (capabilities.hasBlob) {
    const blobToken = getConfiguredBlobToken();
    if (!blobToken) {
      throw new Error('Vercel Blob token is missing.');
    }
    await putBlobAuto(getBlobStatePath(branch), JSON.stringify(nextState), {
      token: blobToken,
      allowOverwrite: true,
      addRandomSuffix: false,
      cacheControlMaxAge: 60,
      contentType: 'application/json',
    });
  } else {
    await fs.mkdir(LOCAL_DATA_DIR, { recursive: true });
    await fs.writeFile(
      getLocalStateFile(branch),
      JSON.stringify(nextState, null, 2),
      'utf8'
    );
  }

  if (prevState) {
    await cleanupOrphanedMedia(
      prevState.promos,
      nextState.promos,
      capabilities,
      branch
    ).catch(() => {});
  }

  return { state: nextState, capabilities: getStorageCapabilities(), branch };
}
