import {
  get,
  head,
  issueSignedToken,
  list,
  presignUrl,
  put,
  type IssuedSignedToken,
  type PutBlobResult,
} from '@vercel/blob';

export type BlobStoreAccess = 'public' | 'private';

let cachedBlobAccess: BlobStoreAccess | null = null;
let cachedTokenHint: string | null = null;
let cachedReadDelegation: {
  tokenKey: string;
  delegation: IssuedSignedToken;
} | null = null;

function ensureCacheScope(token: string): void {
  const hint = token.slice(-12);
  if (cachedTokenHint !== hint) {
    cachedTokenHint = hint;
    cachedBlobAccess = null;
    cachedReadDelegation = null;
  }
}

export function getCachedBlobAccess(): BlobStoreAccess | null {
  const explicit = process.env.BLOB_ACCESS?.trim().toLowerCase();
  if (explicit === 'public' || explicit === 'private') {
    return explicit;
  }
  return cachedBlobAccess;
}

export function isAccessMismatchError(err: unknown): BlobStoreAccess | null {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  if (/private store|cannot use public access/i.test(msg)) {
    return 'private';
  }
  if (/public store|cannot use private access/i.test(msg)) {
    return 'public';
  }
  return null;
}

export async function detectBlobAccess(token: string): Promise<BlobStoreAccess | null> {
  ensureCacheScope(token);
  const existing = getCachedBlobAccess();
  if (existing) return existing;

  try {
    const res = await list({ limit: 1, token });
    const firstUrl = res.blobs[0]?.url;
    if (firstUrl) {
      cachedBlobAccess = firstUrl.includes('.private.blob.vercel-storage.com')
        ? 'private'
        : 'public';
      return cachedBlobAccess;
    }
  } catch {
    // Empty or unavailable; will resolve dynamically on first put
  }
  return null;
}

export async function putBlobAuto(
  pathname: string,
  body: string,
  options: {
    token: string;
    allowOverwrite?: boolean;
    addRandomSuffix?: boolean;
    cacheControlMaxAge?: number;
    contentType?: string;
  }
): Promise<PutBlobResult> {
  ensureCacheScope(options.token);
  const initialAccess: BlobStoreAccess =
    (await detectBlobAccess(options.token)) ?? 'public';

  try {
    const res = await put(pathname, body, {
      ...options,
      access: initialAccess,
    });
    cachedBlobAccess = res.url.includes('.private.blob.vercel-storage.com')
      ? 'private'
      : 'public';
    return res;
  } catch (err) {
    const corrected = isAccessMismatchError(err);
    if (!corrected || corrected === initialAccess) {
      throw err;
    }
    cachedBlobAccess = corrected;
    const res = await put(pathname, body, {
      ...options,
      access: corrected,
    });
    return res;
  }
}

export async function readBlobJsonAuto<T>(
  pathname: string,
  token: string
): Promise<T | null> {
  ensureCacheScope(token);
  try {
    const meta = await head(pathname, { token });
    const isPrivate = meta.url.includes('.private.blob.vercel-storage.com');
    cachedBlobAccess = isPrivate ? 'private' : 'public';

    if (isPrivate) {
      const result = await get(pathname, {
        access: 'private',
        useCache: false,
        token,
      });
      if (!result || result.statusCode !== 200 || !result.stream) {
        return null;
      }
      return (await new Response(result.stream).json()) as T;
    }

    const res = await fetch(`${meta.url}?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

async function getOrIssueReadDelegation(token: string): Promise<IssuedSignedToken> {
  ensureCacheScope(token);
  const tokenKey = token.slice(-12);
  const now = Date.now();
  const minRemainingMs = 5 * 60 * 1000;

  if (
    cachedReadDelegation &&
    cachedReadDelegation.tokenKey === tokenKey &&
    cachedReadDelegation.delegation.validUntil - now > minRemainingMs
  ) {
    return cachedReadDelegation.delegation;
  }

  const delegation = await issueSignedToken({
    token,
    pathname: '*',
    operations: ['get', 'head'],
    validUntil: now + 60 * 60 * 1000,
  });

  cachedReadDelegation = { tokenKey, delegation };
  return delegation;
}

export async function getPlayableSignedBlobUrl(
  rawUrl: string,
  token: string,
  operation: 'get' | 'head' = 'get'
): Promise<string> {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'https:' || !parsed.hostname.endsWith('.blob.vercel-storage.com')) {
    throw new Error('Invalid Vercel Blob URL.');
  }

  const pathname = parsed.pathname.replace(/^\/+/, '');
  if (!pathname.startsWith('sibsmart-media/')) {
    throw new Error('Access denied: only sibsmart-media/ files may be streamed.');
  }

  if (!parsed.hostname.endsWith('.private.blob.vercel-storage.com')) {
    return rawUrl;
  }

  const delegation = await getOrIssueReadDelegation(token);
  const validUntil = Math.min(delegation.validUntil, Date.now() + 15 * 60 * 1000);
  const { presignedUrl } = await presignUrl(delegation, {
    access: 'private',
    operation,
    pathname,
    validUntil,
    useCache: true,
  });

  return presignedUrl;
}
