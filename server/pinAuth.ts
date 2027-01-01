import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

export const PIN_REGEX = /^\d{6}$/;
export const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 heures
export const MAX_FAILED_ATTEMPTS = 5;
export const LOCKOUT_WINDOW_MS = 5 * 60 * 1000; // 5 minutes

export type PinSource = 'env' | 'setup' | 'none';

export interface StoredPinRecord {
  version: 1;
  alg: 'scrypt';
  salt: string;
  hash: string;
  createdAt: string;
}

export interface AuthStatus {
  configured: boolean;
  source: PinSource;
  authenticated: boolean;
}

interface SessionEntry {
  expiresAt: number;
}

interface AttemptEntry {
  failures: number;
  resetAt: number;
}

export function isValidPin(value: unknown): value is string {
  return typeof value === 'string' && PIN_REGEX.test(value);
}

export function hashPin(pin: string, existingSaltHex?: string): { salt: string; hash: string } {
  const salt = existingSaltHex
    ? Buffer.from(existingSaltHex, 'hex')
    : crypto.randomBytes(16);
  const derived = crypto.scryptSync(pin, salt, 64);
  return {
    salt: salt.toString('hex'),
    hash: derived.toString('hex'),
  };
}

function safeHexEqual(aHex: string, bHex: string): boolean {
  if (!/^[0-9a-f]+$/i.test(aHex) || !/^[0-9a-f]+$/i.test(bHex)) return false;
  const a = Buffer.from(aHex, 'hex');
  const b = Buffer.from(bHex, 'hex');
  if (a.length !== b.length || a.length === 0) return false;
  return crypto.timingSafeEqual(a, b);
}

function safeUtf8Equal(aStr: string, bStr: string): boolean {
  const a = Buffer.from(aStr, 'utf8');
  const b = Buffer.from(bStr, 'utf8');
  if (a.length !== b.length || a.length === 0) return false;
  return crypto.timingSafeEqual(a, b);
}

export function verifyPinAgainstRecord(pin: string, record: StoredPinRecord): boolean {
  if (!isValidPin(pin)) return false;
  if (record.alg !== 'scrypt' || !record.salt || !record.hash) return false;
  const { hash } = hashPin(pin, record.salt);
  return safeHexEqual(hash, record.hash);
}

export function parseBearerToken(authHeader: unknown): string | null {
  if (typeof authHeader !== 'string') return null;
  const match = authHeader.match(/^Bearer\s+([0-9a-f]{64})$/i);
  return match ? match[1].toLowerCase() : null;
}

export interface PinAuthServiceOptions {
  storeFilePath: string;
  getEnvPin?: () => string | undefined;
  now?: () => number;
}

export function createPinAuthService(options: PinAuthServiceOptions) {
  const {
    storeFilePath,
    getEnvPin = () => process.env.DASHBOARD_PIN,
    now = () => Date.now(),
  } = options;

  const sessions = new Map<string, SessionEntry>();
  const attempts = new Map<string, AttemptEntry>();

  function readEnvPin(): string | null {
    const raw = (getEnvPin() || '').trim();
    return isValidPin(raw) ? raw : null;
  }

  function readStoredRecord(): StoredPinRecord | null {
    try {
      if (!fs.existsSync(storeFilePath)) return null;
      const raw = fs.readFileSync(storeFilePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<StoredPinRecord>;
      if (
        parsed &&
        parsed.version === 1 &&
        parsed.alg === 'scrypt' &&
        typeof parsed.salt === 'string' &&
        typeof parsed.hash === 'string' &&
        /^[0-9a-f]{32}$/i.test(parsed.salt) &&
        /^[0-9a-f]{128}$/i.test(parsed.hash)
      ) {
        return {
          version: 1,
          alg: 'scrypt',
          salt: parsed.salt,
          hash: parsed.hash,
          createdAt: typeof parsed.createdAt === 'string' ? parsed.createdAt : '',
        };
      }
      return null;
    } catch {
      return null;
    }
  }

  function getPinSource(): PinSource {
    if (readEnvPin()) return 'env';
    if (readStoredRecord()) return 'setup';
    return 'none';
  }

  function pruneExpired(): void {
    const ts = now();
    for (const [token, entry] of sessions) {
      if (ts >= entry.expiresAt) sessions.delete(token);
    }
    for (const [ip, entry] of attempts) {
      if (ts >= entry.resetAt) attempts.delete(ip);
    }
  }

  function checkRateLimit(clientKey: string): { allowed: true } | { allowed: false; retryAfterSec: number } {
    pruneExpired();
    const entry = attempts.get(clientKey);
    if (!entry) return { allowed: true };
    const ts = now();
    if (ts >= entry.resetAt) {
      attempts.delete(clientKey);
      return { allowed: true };
    }
    if (entry.failures >= MAX_FAILED_ATTEMPTS) {
      return {
        allowed: false,
        retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - ts) / 1000)),
      };
    }
    return { allowed: true };
  }

  function recordFailure(clientKey: string): { locked: boolean; remainingAttempts: number; retryAfterSec?: number } {
    const ts = now();
    const prev = attempts.get(clientKey);
    const entry: AttemptEntry =
      prev && ts < prev.resetAt
        ? { failures: prev.failures + 1, resetAt: prev.resetAt }
        : { failures: 1, resetAt: ts + LOCKOUT_WINDOW_MS };
    attempts.set(clientKey, entry);
    if (entry.failures >= MAX_FAILED_ATTEMPTS) {
      return {
        locked: true,
        remainingAttempts: 0,
        retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - ts) / 1000)),
      };
    }
    return {
      locked: false,
      remainingAttempts: MAX_FAILED_ATTEMPTS - entry.failures,
    };
  }

  function clearFailures(clientKey: string): void {
    attempts.delete(clientKey);
  }

  function createSession(): { token: string; expiresAt: string } {
    pruneExpired();
    const token = crypto.randomBytes(32).toString('hex');
    const expiresAtMs = now() + SESSION_TTL_MS;
    sessions.set(token, { expiresAt: expiresAtMs });
    return { token, expiresAt: new Date(expiresAtMs).toISOString() };
  }

  function isAuthenticated(authHeader: unknown): boolean {
    const token = parseBearerToken(authHeader);
    if (!token) return false;
    const entry = sessions.get(token);
    if (!entry) return false;
    if (now() >= entry.expiresAt) {
      sessions.delete(token);
      return false;
    }
    return true;
  }

  function revokeSession(authHeader: unknown): void {
    const token = parseBearerToken(authHeader);
    if (token) sessions.delete(token);
  }

  function getStatus(authHeader: unknown): AuthStatus {
    const source = getPinSource();
    return {
      configured: source !== 'none',
      source,
      authenticated: source !== 'none' && isAuthenticated(authHeader),
    };
  }

  function setupFirstPin(pin: string): { ok: true; session: { token: string; expiresAt: string } } | { ok: false; reason: 'already_configured' | 'invalid_pin' | 'write_failed' } {
    if (!isValidPin(pin)) return { ok: false, reason: 'invalid_pin' };
    if (getPinSource() !== 'none') return { ok: false, reason: 'already_configured' };

    const { salt, hash } = hashPin(pin);
    const record: StoredPinRecord = {
      version: 1,
      alg: 'scrypt',
      salt,
      hash,
      createdAt: new Date(now()).toISOString(),
    };

    try {
      const dir = path.dirname(storeFilePath);
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      // Atomic exclusive create prevents concurrent first-run claim races
      const fd = fs.openSync(storeFilePath, 'wx', 0o600);
      try {
        fs.writeFileSync(fd, JSON.stringify(record), 'utf8');
      } finally {
        fs.closeSync(fd);
      }
      const session = createSession();
      return { ok: true, session };
    } catch (err) {
      const code = (err as NodeJS.ErrnoException | undefined)?.code;
      if (code === 'EEXIST') {
        return { ok: false, reason: 'already_configured' };
      }
      return { ok: false, reason: 'write_failed' };
    }
  }

  function verifyPin(pin: string): boolean {
    if (!isValidPin(pin)) return false;
    const envPin = readEnvPin();
    if (envPin) {
      return safeUtf8Equal(pin, envPin);
    }
    const stored = readStoredRecord();
    if (!stored) return false;
    return verifyPinAgainstRecord(pin, stored);
  }

  return {
    getPinSource,
    getStatus,
    checkRateLimit,
    recordFailure,
    clearFailures,
    setupFirstPin,
    verifyPin,
    createSession,
    isAuthenticated,
    revokeSession,
  };
}
