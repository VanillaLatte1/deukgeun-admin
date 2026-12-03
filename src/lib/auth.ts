export const ADMIN_COOKIE_NAME = "workout_admin_session";
export const ADMIN_SESSION_MAX_AGE_SECONDS = 60 * 60 * 8;

function getAdminSessionSecret() {
  const secret = process.env.ADMIN_SESSION_SECRET ?? process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!secret) {
    throw new Error("ADMIN_SESSION_SECRET 또는 SUPABASE_SERVICE_ROLE_KEY가 필요합니다.");
  }

  return secret;
}

function toBase64Url(bytes: ArrayBuffer) {
  return Buffer.from(bytes).toString("base64url");
}

async function getSigningKey() {
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(getAdminSessionSecret()),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

export async function createAdminSessionCookieValue(adminId: string) {
  if (!adminId.trim()) throw new Error("관리자 계정명이 필요합니다.");
  const expiresAt = Math.floor(Date.now() / 1000) + ADMIN_SESSION_MAX_AGE_SECONDS;
  const payload = `v2.${Buffer.from(JSON.stringify({ expiresAt, adminId }), "utf8").toString("base64url")}`;
  const signature = await crypto.subtle.sign(
    "HMAC",
    await getSigningKey(),
    new TextEncoder().encode(payload),
  );

  return `${payload}.${toBase64Url(signature)}`;
}

export async function readAdminSessionCookie(value?: string): Promise<{ expiresAt: number; adminId: string | null } | null> {
  if (!value) return null;
  try {
    const parts = value.split(".");
    const isNamedSession = parts.length === 3 && parts[0] === "v2";
    if (!isNamedSession && parts.length !== 2) return null;
    const payload = isNamedSession ? `${parts[0]}.${parts[1]}` : parts[0];
    const signatureText = parts.at(-1);
    if (!payload || !signatureText) return null;
    const verified = await crypto.subtle.verify(
      "HMAC",
      await getSigningKey(),
      Buffer.from(signatureText, "base64url"),
      new TextEncoder().encode(payload),
    );
    if (!verified) return null;
    // Previously issued cookies have only an expiry and remain valid until it passes.
    const session = isNamedSession
      ? JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"))
      : { expiresAt: Number(payload), adminId: null };
    const now = Math.floor(Date.now() / 1000);
    if (!session || !Number.isSafeInteger(session.expiresAt) || session.expiresAt <= now
      || session.expiresAt > now + ADMIN_SESSION_MAX_AGE_SECONDS + 60) return null;
    if (isNamedSession && (typeof session.adminId !== "string" || !session.adminId.trim())) return null;
    return { expiresAt: session.expiresAt, adminId: session.adminId };
  } catch {
    return null;
  }
}

export async function verifyAdminSessionCookie(value?: string) {
  return (await readAdminSessionCookie(value)) !== null;
}
