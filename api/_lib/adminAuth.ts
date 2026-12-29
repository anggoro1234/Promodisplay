import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { head, put } from '@vercel/blob';
import {
  getConfiguredBlobToken,
  getRedisClient,
  getStorageCapabilities,
  isConfiguredEnvValue,
  LOCAL_DATA_DIR,
} from './cloudStore.js';

const REDIS_ADMIN_KEY = 'sibsmart:admin:v1';
const LOCAL_ADMIN_FILE = path.join(LOCAL_DATA_DIR, 'admin-config.json');
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export interface AdminAuthRecord {
  salt: string;
  passwordHash: string;
  updatedAt: number;
}

interface SessionPayload {
  role: 'admin';
  iat: number;
  exp: number;
  fp: string;
}

function getEnvPasscode(): string | null {
  const val = process.env.ADMIN_PASSCODE;
  return isConfiguredEnvValue(val) ? val.trim() : null;
}

function getSessionSecretKey(): Buffer {
  const rawBase =
    (isConfiguredEnvValue(process.env.ADMIN_SESSION_SECRET)
      ? process.env.ADMIN_SESSION_SECRET.trim()
      : null) ||
    getConfiguredBlobToken() ||
    (isConfiguredEnvValue(process.env.UPSTASH_REDIS_REST_TOKEN)
      ? process.env.UPSTASH_REDIS_REST_TOKEN.trim()
      : null) ||
    (isConfiguredEnvValue(process.env.KV_REST_API_TOKEN)
      ? process.env.KV_REST_API_TOKEN.trim()
      : null) ||
    getEnvPasscode() ||
    'sibsmart-local-dev-secret-v1';

  return crypto.createHmac('sha256', 'sibsmart-session-hmac-v1').update(rawBase).digest();
}

function getBlobAdminConfigPath(): string {
  const suffix = crypto
    .createHmac('sha256', getSessionSecretKey())
    .update('admin-config-path')
    .digest('hex')
    .slice(0, 16);
  return `_sibsmart/auth-${suffix}.json`;
}

function hashPasscode(passcode: string, salt?: string): { salt: string; passwordHash: string } {
  const resolvedSalt = salt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(passcode, resolvedSalt, 64).toString('hex');
  return { salt: resolvedSalt, passwordHash: hash };
}

function verifyPasscodeAgainstRecord(passcode: string, record: AdminAuthRecord): boolean {
  try {
    const expected = Buffer.from(record.passwordHash, 'hex');
    const actual = crypto.scryptSync(passcode, record.salt, 64);
    if (expected.length !== actual.length) return false;
    return crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

function computeFingerprint(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex').slice(0, 12);
}

export async function readAdminConfig(): Promise<AdminAuthRecord | null> {
  const capabilities = getStorageCapabilities();

  if (capabilities.hasRedis) {
    const redis = getRedisClient();
    if (redis) {
      const raw = await redis.get<AdminAuthRecord>(REDIS_ADMIN_KEY);
      if (raw && typeof raw.salt === 'string' && typeof raw.passwordHash === 'string') {
        return raw;
      }
      return null;
    }
  }

  const blobToken = getConfiguredBlobToken();
  if (capabilities.hasBlob && blobToken) {
    try {
      const meta = await head(getBlobAdminConfigPath(), { token: blobToken });
      const res = await fetch(`${meta.url}?t=${Date.now()}`, { cache: 'no-store' });
      if (res.ok) {
        const raw = (await res.json()) as Partial<AdminAuthRecord>;
        if (typeof raw.salt === 'string' && typeof raw.passwordHash === 'string') {
          return {
            salt: raw.salt,
            passwordHash: raw.passwordHash,
            updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : Date.now(),
          };
        }
      }
    } catch {
      return null;
    }
    return null;
  }

  if (!capabilities.isVercel) {
    try {
      const text = await fs.readFile(LOCAL_ADMIN_FILE, 'utf8');
      const raw = JSON.parse(text) as Partial<AdminAuthRecord>;
      if (typeof raw.salt === 'string' && typeof raw.passwordHash === 'string') {
        return {
          salt: raw.salt,
          passwordHash: raw.passwordHash,
          updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : Date.now(),
        };
      }
    } catch {
      return null;
    }
  }

  return null;
}

export async function writeAdminConfig(record: AdminAuthRecord): Promise<void> {
  const capabilities = getStorageCapabilities();
  if (capabilities.mode === 'unconfigured') {
    throw new Error(
      'Cloud storage is not connected on Vercel yet. Attach Vercel Blob or Upstash Redis first.'
    );
  }

  if (capabilities.hasRedis) {
    const redis = getRedisClient();
    if (!redis) throw new Error('Redis client could not be initialized.');
    await redis.set(REDIS_ADMIN_KEY, record);
    return;
  }

  const blobToken = getConfiguredBlobToken();
  if (capabilities.hasBlob && blobToken) {
    await put(getBlobAdminConfigPath(), JSON.stringify(record), {
      token: blobToken,
      access: 'public',
      allowOverwrite: true,
      addRandomSuffix: false,
      cacheControlMaxAge: 60,
      contentType: 'application/json',
    });
    return;
  }

  await fs.mkdir(LOCAL_DATA_DIR, { recursive: true });
  await fs.writeFile(LOCAL_ADMIN_FILE, JSON.stringify(record, null, 2), 'utf8');
}

export function issueAdminSessionToken(fingerprintSource: string): {
  token: string;
  expiresAt: number;
} {
  const now = Date.now();
  const exp = now + SESSION_TTL_MS;
  const payload: SessionPayload = {
    role: 'admin',
    iat: now,
    exp,
    fp: computeFingerprint(fingerprintSource),
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecretKey())
    .update(encoded)
    .digest('base64url');

  return {
    token: `${encoded}.${sig}`,
    expiresAt: exp,
  };
}

export function extractBearerToken(request: Request): string | null {
  const header = request.headers.get('authorization') || request.headers.get('Authorization');
  if (!header) return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match?.[1]?.trim() || null;
}

export function verifySignedSessionToken(token: string): SessionPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [encoded, providedSig] = parts;
    if (!encoded || !providedSig) return null;

    const expectedSig = crypto
      .createHmac('sha256', getSessionSecretKey())
      .update(encoded)
      .digest('base64url');

    const a = Buffer.from(providedSig, 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return null;
    }

    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as Partial<SessionPayload>;

    if (parsed.role !== 'admin' || typeof parsed.exp !== 'number' || parsed.exp < Date.now()) {
      return null;
    }

    return parsed as SessionPayload;
  } catch {
    return null;
  }
}

export async function requireAdminAuth(request: Request): Promise<{
  ok: boolean;
  payload?: SessionPayload;
  error?: string;
}> {
  const token = extractBearerToken(request);
  if (!token) {
    return { ok: false, error: 'Admin login required.' };
  }

  const payload = verifySignedSessionToken(token);
  if (!payload) {
    return { ok: false, error: 'Admin session expired or invalid. Please log in again.' };
  }

  // When Redis or local disk is available (zero CDN lag), verify password version fingerprint
  const capabilities = getStorageCapabilities();
  if (capabilities.hasRedis || !capabilities.isVercel) {
    const record = await readAdminConfig();
    const envPasscode = getEnvPasscode();
    const validRecordFp = record && payload.fp === computeFingerprint(record.passwordHash);
    const validEnvFp = envPasscode && payload.fp === computeFingerprint(envPasscode);
    if ((record || envPasscode) && !validRecordFp && !validEnvFp) {
      return { ok: false, error: 'Admin PIN has been changed. Please log in again.' };
    }
  }

  return { ok: true, payload };
}

export async function getAdminAuthStatus(request: Request): Promise<{
  needsSetup: boolean;
  hasEnvPasscode: boolean;
  authenticated: boolean;
  storageConfigured: boolean;
}> {
  const capabilities = getStorageCapabilities();
  const envPasscode = getEnvPasscode();
  const record = await readAdminConfig();
  const auth = await requireAdminAuth(request);

  return {
    needsSetup: !auth.ok && !record && !envPasscode,
    hasEnvPasscode: Boolean(envPasscode),
    authenticated: auth.ok,
    storageConfigured: capabilities.mode !== 'unconfigured',
  };
}

export async function setupInitialPasscode(passcode: string): Promise<{
  token: string;
  expiresAt: number;
}> {
  const trimmed = passcode.trim();
  if (trimmed.length < 4) {
    throw new Error('PIN / Password must be at least 4 characters.');
  }

  const existing = await readAdminConfig();
  const envPasscode = getEnvPasscode();
  if (existing || envPasscode) {
    throw new Error('Admin PIN is already configured. Please log in.');
  }

  const { salt, passwordHash } = hashPasscode(trimmed);
  await writeAdminConfig({
    salt,
    passwordHash,
    updatedAt: Date.now(),
  });

  return issueAdminSessionToken(passwordHash);
}

export async function loginWithPasscode(passcode: string): Promise<{
  token: string;
  expiresAt: number;
}> {
  const trimmed = passcode.trim();
  if (!trimmed) {
    throw new Error('Please enter your Admin PIN / Password.');
  }

  const envPasscode = getEnvPasscode();
  const record = await readAdminConfig();

  if (!record && !envPasscode) {
    throw new Error('Admin PIN has not been set up yet.');
  }

  if (record && verifyPasscodeAgainstRecord(trimmed, record)) {
    return issueAdminSessionToken(record.passwordHash);
  }

  if (envPasscode) {
    const a = Buffer.from(trimmed, 'utf8');
    const b = Buffer.from(envPasscode, 'utf8');
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      return issueAdminSessionToken(envPasscode);
    }
  }

  throw new Error('Incorrect Admin PIN / Password.');
}

export async function changeAdminPasscode(
  request: Request,
  currentPasscode: string,
  newPasscode: string
): Promise<{
  token: string;
  expiresAt: number;
}> {
  const auth = await requireAdminAuth(request);
  if (!auth.ok) {
    throw new Error(auth.error || 'Unauthorized');
  }

  const trimmedNew = newPasscode.trim();
  if (trimmedNew.length < 4) {
    throw new Error('New PIN / Password must be at least 4 characters.');
  }

  const record = await readAdminConfig();
  const envPasscode = getEnvPasscode();

  if (record || envPasscode) {
    const trimmedCurrent = currentPasscode.trim();
    const matchesRecord = record ? verifyPasscodeAgainstRecord(trimmedCurrent, record) : false;
    const matchesEnv =
      envPasscode &&
      Buffer.byteLength(trimmedCurrent) === Buffer.byteLength(envPasscode) &&
      crypto.timingSafeEqual(Buffer.from(trimmedCurrent), Buffer.from(envPasscode));

    if (!matchesRecord && !matchesEnv) {
      throw new Error('Current Admin PIN / Password is incorrect.');
    }
  }

  const { salt, passwordHash } = hashPasscode(trimmedNew);
  await writeAdminConfig({
    salt,
    passwordHash,
    updatedAt: Date.now(),
  });

  return issueAdminSessionToken(passwordHash);
}
