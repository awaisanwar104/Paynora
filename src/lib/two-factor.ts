// Two-step login with an authenticator app (TOTP, RFC 6238: SHA-1, 30-second steps, 6 digits)
// and one-time recovery codes. Pure helpers plus the few database calls that go with them.
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { db } from "./db";

const STEP = 30;
const DIGITS = 6;
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32Encode(buf: Buffer): string {
  let bits = 0, value = 0, out = "";
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(s: string): Buffer {
  const clean = s.replace(/[\s=]/g, "").toUpperCase();
  let bits = 0, value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const i = B32.indexOf(ch);
    if (i < 0) throw new Error("Invalid base32");
    value = (value << 5) | i;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export function newSecret(): string {
  return base32Encode(randomBytes(20));
}

/** The code an authenticator shows for a 30-second step. */
export function totp(secret: string, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac("sha1", base32Decode(secret)).update(counter).digest();
  const offset = mac[mac.length - 1] & 15;
  const n = ((mac[offset] & 0x7f) << 24) | (mac[offset + 1] << 16) | (mac[offset + 2] << 8) | mac[offset + 3];
  return String(n % 10 ** DIGITS).padStart(DIGITS, "0");
}

export const stepAt = (ms: number) => Math.floor(ms / 1000 / STEP);

/** The step a code belongs to: the current one or one either side, to allow for clock drift. null if it matches none. */
export function matchTotp(secret: string, code: string, now = Date.now()): number | null {
  const c = code.replace(/\s/g, "");
  if (!/^\d{6}$/.test(c)) return null;
  const s = stepAt(now);
  let hit: number | null = null;
  for (const x of [s - 1, s, s + 1]) if (timingSafeEqual(Buffer.from(totp(secret, x)), Buffer.from(c))) hit = x;
  return hit;
}

export function verifyTotp(secret: string, code: string, now = Date.now()): boolean {
  return matchTotp(secret, code, now) !== null;
}

/**
 * Record that `step` was used. Succeeds only if no code from this step or a later one was accepted
 * before, so each code works once, even with two requests racing.
 */
async function claimStep(userId: string, step: number): Promise<boolean> {
  const n = await db.user.updateMany({ where: { id: userId, OR: [{ totpLastStep: null }, { totpLastStep: { lt: step } }] }, data: { totpLastStep: step } });
  return n.count === 1;
}

export function otpauthUrl(secret: string, account: string, issuer = "Paynora") {
  const label = encodeURIComponent(`${issuer}:${account}`);
  return `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=${DIGITS}&period=${STEP}`;
}

// ---------------------------------------------------------------- secrets at rest

/**
 * With TWO_FACTOR_KEY set (any long random string), secrets are stored encrypted (AES-256-GCM).
 * Without it they are stored as-is, marked "plain:"; set the key to encrypt new ones.
 */
function key(): Buffer | null {
  const k = process.env.TWO_FACTOR_KEY;
  return k && k.length >= 16 ? createHash("sha256").update(`paynora-2fa:${k}`).digest() : null;
}

export function sealSecret(secret: string): string {
  const k = key();
  if (!k) return `plain:${secret}`;
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", k, iv);
  const enc = Buffer.concat([c.update(secret, "utf8"), c.final()]);
  return `v1:${iv.toString("base64url")}:${c.getAuthTag().toString("base64url")}:${enc.toString("base64url")}`;
}

export function openSecret(sealed: string): string {
  if (sealed.startsWith("plain:")) return sealed.slice(6);
  const [v, iv, tag, enc] = sealed.split(":");
  const k = key();
  if (v !== "v1" || !k) throw new Error("Two-step login can't be checked: the server's TWO_FACTOR_KEY is missing or changed.");
  const d = createDecipheriv("aes-256-gcm", k, Buffer.from(iv, "base64url"));
  d.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([d.update(Buffer.from(enc, "base64url")), d.final()]).toString("utf8");
}

// ---------------------------------------------------------------- recovery codes

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const normal = (code: string) => code.replace(/[\s-]/g, "").toLowerCase();

/** Ten codes like "k3f9-2mxa", shown once. */
export function newRecoveryCodes(n = 10): string[] {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
  return Array.from({ length: n }, () => {
    const b = randomBytes(8);
    const s = Array.from(b, (x) => alphabet[x % alphabet.length]).join("");
    return `${s.slice(0, 4)}-${s.slice(4)}`;
  });
}

export const hashRecoveryCode = (code: string) => sha256(normal(code));

// ---------------------------------------------------------------- enabling and checking

/** Turn two-step login on once the first code from the app checks out. Returns the recovery codes. */
export async function enableTwoFactor(userId: string, secret: string, code: string): Promise<string[] | null> {
  const step = matchTotp(secret, code);
  if (step === null) return null;
  const codes = newRecoveryCodes();
  await db.$transaction([
    db.recoveryCode.deleteMany({ where: { userId } }),
    db.user.update({ where: { id: userId }, data: { totpSecret: sealSecret(secret), totpEnabledAt: new Date(), totpLastStep: step } }),
    db.recoveryCode.createMany({ data: codes.map((c) => ({ userId, hash: hashRecoveryCode(c) })) }),
  ]);
  return codes;
}

export async function disableTwoFactor(userId: string) {
  await db.$transaction([
    db.recoveryCode.deleteMany({ where: { userId } }),
    db.loginChallenge.deleteMany({ where: { userId } }),
    db.user.update({ where: { id: userId }, data: { totpSecret: null, totpEnabledAt: null, totpLastStep: null } }),
  ]);
}

/** Check a code from the app, or use up a recovery code. */
export async function checkSecondFactor(userId: string, code: string): Promise<"totp" | "recovery" | null> {
  const user = await db.user.findUnique({ where: { id: userId } });
  if (!user?.totpSecret || !user.totpEnabledAt) return null;
  if (/^\s*\d{3}\s?\d{3}\s*$/.test(code)) {
    const step = matchTotp(openSecret(user.totpSecret), code);
    return step !== null && (await claimStep(userId, step)) ? "totp" : null;
  }
  const used = await db.recoveryCode.updateMany({ where: { userId, hash: hashRecoveryCode(code), usedAt: null }, data: { usedAt: new Date() } });
  return used.count === 1 ? "recovery" : null;
}

// ---------------------------------------------------------------- the pending login

const CHALLENGE_MINUTES = 10;
export const MAX_CHALLENGE_ATTEMPTS = 5;

export async function createChallenge(userId: string): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await db.loginChallenge.deleteMany({ where: { OR: [{ userId }, { expiresAt: { lt: new Date() } }] } });
  await db.loginChallenge.create({ data: { id: sha256(token), userId, expiresAt: new Date(Date.now() + CHALLENGE_MINUTES * 60_000) } });
  return token;
}

/** The user waiting at the code screen, counting this attempt. null if expired or tried too often. */
export async function readChallenge(token: string) {
  const c = await db.loginChallenge.findUnique({ where: { id: sha256(token) }, include: { user: true } });
  if (!c || c.expiresAt < new Date() || c.attempts >= MAX_CHALLENGE_ATTEMPTS) return null;
  await db.loginChallenge.update({ where: { id: c.id }, data: { attempts: { increment: 1 } } });
  return c;
}

export async function finishChallenge(token: string) {
  await db.loginChallenge.deleteMany({ where: { id: sha256(token) } });
}
