const SESSION_COOKIE_NAME = "rf80_session";
const SESSION_DURATION_MS = 30 * 24 * 60 * 60 * 1000; // 30 dias
const PBKDF2_ITERATIONS = 100_000;

export interface AuthenticatedUser {
  id: string;
  name: string;
  email: string;
  lastStationId: string | null;
  createdAt: string;
  isAdmin: boolean;
}

export function isAdminEmail(email: string, adminEmail?: string): boolean {
  const configured = (adminEmail ?? "paulorasec46@gmail.com").trim().toLowerCase();
  return email.trim().toLowerCase() === configured;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function hexToBytes(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

export async function sha256Hex(value: string): Promise<string> {
  const encoded = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", encoded);
  return bytesToHex(new Uint8Array(digest));
}

export async function hashPassword(
  password: string,
  saltHex?: string,
): Promise<{ hashHex: string; saltHex: string }> {
  const saltBytes = saltHex ? hexToBytes(saltHex) : crypto.getRandomValues(new Uint8Array(16));
  const resolvedSaltHex = saltHex ?? bytesToHex(saltBytes);

  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );

  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: saltBytes,
      iterations: PBKDF2_ITERATIONS,
      hash: "SHA-256",
    },
    keyMaterial,
    256,
  );

  return {
    hashHex: bytesToHex(new Uint8Array(derivedBits)),
    saltHex: resolvedSaltHex,
  };
}

export async function verifyPassword(
  password: string,
  storedHashHex: string,
  storedSaltHex: string,
): Promise<boolean> {
  const { hashHex } = await hashPassword(password, storedSaltHex);
  const encoder = new TextEncoder();
  const [providedDigest, expectedDigest] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(hashHex)),
    crypto.subtle.digest("SHA-256", encoder.encode(storedHashHex)),
  ]);
  return crypto.subtle.timingSafeEqual(providedDigest, expectedDigest);
}

export function generateSessionToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return bytesToHex(bytes);
}

export function parseCookie(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(";");
  for (const part of parts) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return null;
}

export function buildSessionCookie(token: string, requestUrl: string): string {
  const isHttps = new URL(requestUrl).protocol === "https:";
  const maxAge = Math.floor(SESSION_DURATION_MS / 1000);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAge}`,
  ];
  if (isHttps) {
    parts.push("Secure");
  }
  return parts.join("; ");
}

export function buildClearSessionCookie(requestUrl: string): string {
  const isHttps = new URL(requestUrl).protocol === "https:";
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    "Max-Age=0",
  ];
  if (isHttps) {
    parts.push("Secure");
  }
  return parts.join("; ");
}

export async function createSession(
  db: D1Database,
  userId: string,
): Promise<{ token: string; expiresAt: string }> {
  const token = generateSessionToken();
  const tokenHash = await sha256Hex(token);
  const expiresAt = new Date(Date.now() + SESSION_DURATION_MS).toISOString();

  await db
    .prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?1, ?2, ?3)")
    .bind(tokenHash, userId, expiresAt)
    .run();

  return { token, expiresAt };
}

export async function getSessionUser(
  request: Request,
  db: D1Database,
  adminEmail?: string,
): Promise<{ user: AuthenticatedUser; tokenHash: string } | null> {
  const token = parseCookie(request.headers.get("Cookie"), SESSION_COOKIE_NAME);
  if (!token) return null;

  const tokenHash = await sha256Hex(token);
  const nowIso = new Date().toISOString();

  const row = await db
    .prepare(
      `SELECT u.id, u.name, u.email, u.last_station_id, u.created_at
       FROM sessions s
       INNER JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?1 AND s.expires_at > ?2
       LIMIT 1`,
    )
    .bind(tokenHash, nowIso)
    .first<{
      id: string;
      name: string;
      email: string;
      last_station_id: string | null;
      created_at: string;
    }>();

  if (!row) return null;

  return {
    tokenHash,
    user: {
      id: row.id,
      name: row.name,
      email: row.email,
      lastStationId: row.last_station_id,
      createdAt: row.created_at,
      isAdmin: isAdminEmail(row.email, adminEmail),
    },
  };
}

export async function deleteSessionByHash(db: D1Database, tokenHash: string): Promise<void> {
  await db.prepare("DELETE FROM sessions WHERE token_hash = ?1").bind(tokenHash).run();
}

export async function pruneExpiredSessions(db: D1Database): Promise<void> {
  const nowIso = new Date().toISOString();
  await db.prepare("DELETE FROM sessions WHERE expires_at <= ?1").bind(nowIso).run();
}
