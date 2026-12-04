import crypto from 'node:crypto';

const SESSION_SECRET =
  process.env.RINGO_SESSION_SECRET || crypto.randomBytes(32).toString('hex');

export function hashPassword(plainText: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plainText, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(plainText: string, storedHash: string | null | undefined): boolean {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  try {
    const derived = crypto.scryptSync(plainText, salt, 64);
    const keyBuf = Buffer.from(keyHex, 'hex');
    if (derived.length !== keyBuf.length) return false;
    return crypto.timingSafeEqual(derived, keyBuf);
  } catch {
    return false;
  }
}

export function generateSessionToken(): { rawToken: string; tokenHash: string } {
  const randomPayload = crypto.randomBytes(32).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(randomPayload)
    .digest('base64url');
  const rawToken = `rng.${randomPayload}.${sig}`;
  const tokenHash = hashToken(rawToken);
  return { rawToken, tokenHash };
}

export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function generateShortCode(prefix: string): string {
  const num = crypto.randomInt(100000, 999999);
  return `${prefix}-${num}`;
}
