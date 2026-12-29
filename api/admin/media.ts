import fs from 'node:fs/promises';
import path from 'node:path';
import { del, list } from '@vercel/blob';
import { requireAdminAuth } from '../_lib/adminAuth.js';
import {
  getConfiguredBlobToken,
  getStorageCapabilities,
  LOCAL_MEDIA_DIR,
  readStoreState,
} from '../_lib/cloudStore.js';
import { type StoreBranchId, VALID_BRANCH_IDS } from '../_lib/types.js';

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
};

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

export async function GET(request: Request): Promise<Response> {
  const auth = await requireAdminAuth(request);
  if (!auth.ok) {
    return Response.json(
      { error: auth.error || 'Unauthorized' },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }

  try {
    const capabilities = getStorageCapabilities();
    const usageMap = new Map<
      string,
      Array<{ id: string; title: string; slideNumber: number; branch: StoreBranchId }>
    >();

    for (const branchId of VALID_BRANCH_IDS) {
      const { state } = await readStoreState(branchId);
      const promos = state?.promos ?? [];
      promos.forEach((promo, idx) => {
        if (!promo.mediaUrl) return;
        const existing = usageMap.get(promo.mediaUrl) ?? [];
        existing.push({
          id: promo.id,
          title: promo.title || 'Untitled Promotion',
          slideNumber: idx + 1,
          branch: branchId,
        });
        usageMap.set(promo.mediaUrl, existing);
      });
    }

    const files: AdminMediaFileItem[] = [];
    const blobToken = getConfiguredBlobToken();

    if (capabilities.hasBlob && blobToken) {
      let cursor: string | undefined;
      do {
        const res = await list({
          prefix: 'sibsmart-media/',
          limit: 500,
          cursor,
          token: blobToken,
        });
        for (const blob of res.blobs) {
          const cleanName = path.basename(blob.pathname).replace(/^\d+-/, '');
          files.push({
            url: blob.url,
            pathname: blob.pathname,
            fileName: cleanName || path.basename(blob.pathname),
            size: blob.size,
            uploadedAt: new Date(blob.uploadedAt).getTime(),
            usedBy: usageMap.get(blob.url) ?? [],
          });
        }
        cursor = res.hasMore ? res.cursor : undefined;
      } while (cursor);
    } else if (!capabilities.isVercel) {
      try {
        const entries = await fs.readdir(LOCAL_MEDIA_DIR, { withFileTypes: true });
        for (const entry of entries) {
          if (!entry.isFile()) continue;
          const fullPath = path.join(LOCAL_MEDIA_DIR, entry.name);
          const stat = await fs.stat(fullPath);
          const url = `/api/local-media/${encodeURIComponent(entry.name)}`;
          const cleanName = entry.name.replace(/^\d+-[a-f0-9]+-/, '');
          files.push({
            url,
            pathname: entry.name,
            fileName: cleanName || entry.name,
            size: stat.size,
            uploadedAt: stat.mtimeMs,
            usedBy: usageMap.get(url) ?? [],
          });
        }
      } catch {
        // Directory does not exist yet
      }
    }

    files.sort((a, b) => b.uploadedAt - a.uploadedAt);

    const totalBytes = files.reduce((sum, f) => sum + f.size, 0);
    const referencedCount = files.filter((f) => f.usedBy.length > 0).length;
    const orphanCount = files.length - referencedCount;

    return Response.json(
      {
        files,
        totalBytes,
        referencedCount,
        orphanCount,
        capabilities,
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    return Response.json(
      {
        error:
          error instanceof Error ? error.message : 'Failed to list media files.',
      },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

export async function DELETE(request: Request): Promise<Response> {
  const auth = await requireAdminAuth(request);
  if (!auth.ok) {
    return Response.json(
      { error: auth.error || 'Unauthorized' },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }

  try {
    const body = (await request.json()) as { urls?: unknown };
    const urls = Array.isArray(body?.urls)
      ? body.urls.filter((u): u is string => typeof u === 'string' && u.length > 0)
      : [];

    if (urls.length === 0) {
      return Response.json(
        { error: 'No media URLs specified.' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const capabilities = getStorageCapabilities();
    const blobToken = getConfiguredBlobToken();
    let deletedCount = 0;

    if (capabilities.hasBlob && blobToken) {
      const validBlobUrls = urls.filter(
        (u) => u.includes('.blob.vercel-storage.com/') && u.includes('sibsmart-media/')
      );
      if (validBlobUrls.length > 0) {
        await del(validBlobUrls, { token: blobToken });
        deletedCount += validBlobUrls.length;
      }
    } else if (!capabilities.isVercel) {
      const validLocalUrls = urls.filter((u) => u.startsWith('/api/local-media/'));
      for (const u of validLocalUrls) {
        const fileName = path.basename(decodeURIComponent(u.replace('/api/local-media/', '')));
        if (!fileName || fileName.includes('..')) continue;
        await fs.unlink(path.join(LOCAL_MEDIA_DIR, fileName)).catch(() => {});
        deletedCount += 1;
      }
    }

    return Response.json(
      { ok: true, deletedCount },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    return Response.json(
      {
        error:
          error instanceof Error ? error.message : 'Failed to delete media file.',
      },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
