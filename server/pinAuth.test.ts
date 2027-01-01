import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  MAX_FAILED_ATTEMPTS,
  createPinAuthService,
  hashPin,
  isValidPin,
  parseBearerToken,
  verifyPinAgainstRecord,
} from './pinAuth.ts';

test('isValidPin accepts strictly 6 ASCII digits', () => {
  assert.equal(isValidPin('123456'), true);
  assert.equal(isValidPin('000000'), true);
  assert.equal(isValidPin('12345'), false);
  assert.equal(isValidPin('1234567'), false);
  assert.equal(isValidPin('12a456'), false);
  assert.equal(isValidPin(''), false);
  assert.equal(isValidPin(123456), false);
});

test('hashPin + verifyPinAgainstRecord uses salted scrypt safely', () => {
  const { salt, hash } = hashPin('482910');
  const record = { version: 1 as const, alg: 'scrypt' as const, salt, hash, createdAt: '' };
  assert.equal(verifyPinAgainstRecord('482910', record), true);
  assert.equal(verifyPinAgainstRecord('482911', record), false);
  const second = hashPin('482910');
  assert.notEqual(second.salt, salt);
});

test('atomic first-run setup, verify, logout, and env override', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pin-auth-test-'));
  const storeFilePath = path.join(tmpDir, 'pin-hash.json');
  let envPin: string | undefined;
  try {
    const auth = createPinAuthService({
      storeFilePath,
      getEnvPin: () => envPin,
    });

    assert.deepEqual(auth.getStatus(undefined), {
      configured: false,
      source: 'none',
      authenticated: false,
    });

    const setup = auth.setupFirstPin('654321');
    assert.equal(setup.ok, true);
    if (!setup.ok) return;

    // Ensure plaintext PIN is never written to disk
    const raw = fs.readFileSync(storeFilePath, 'utf8');
    assert.equal(raw.includes('654321'), false);

    // Second setup attempt must be blocked atomically
    const secondSetup = auth.setupFirstPin('111111');
    assert.equal(secondSetup.ok, false);
    if (!secondSetup.ok) assert.equal(secondSetup.reason, 'already_configured');

    const bearer = `Bearer ${setup.session.token}`;
    assert.equal(parseBearerToken(bearer), setup.session.token);
    assert.equal(auth.isAuthenticated(bearer), true);
    assert.equal(auth.verifyPin('654321'), true);
    assert.equal(auth.verifyPin('000000'), false);

    // Revoking logs out cleanly
    auth.revokeSession(bearer);
    assert.equal(auth.isAuthenticated(bearer), false);

    // DASHBOARD_PIN environment secret overrides stored claim
    envPin = '998877';
    assert.equal(auth.getPinSource(), 'env');
    assert.equal(auth.verifyPin('998877'), true);
    assert.equal(auth.verifyPin('654321'), false);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('brute-force limiter locks out after max failures and resets', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pin-rl-test-'));
  const storeFilePath = path.join(tmpDir, 'pin-hash.json');
  let clock = 1_000_000;
  try {
    const auth = createPinAuthService({
      storeFilePath,
      now: () => clock,
    });
    for (let i = 0; i < MAX_FAILED_ATTEMPTS - 1; i++) {
      const f = auth.recordFailure('127.0.0.1');
      assert.equal(f.locked, false);
      assert.equal(auth.checkRateLimit('127.0.0.1').allowed, true);
    }
    const last = auth.recordFailure('127.0.0.1');
    assert.equal(last.locked, true);
    const blocked = auth.checkRateLimit('127.0.0.1');
    assert.equal(blocked.allowed, false);

    clock += 5 * 60 * 1000 + 1000;
    assert.equal(auth.checkRateLimit('127.0.0.1').allowed, true);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
