import crypto from "crypto";
import jwt, { type SignOptions } from "jsonwebtoken";
import { env } from "../config/env.js";

export interface AccessTokenPayload {
  sub: string;
  email: string;
  name: string;
  jti: string;
  typ: "access";
}

export function signAccessToken(user: { id: string; email: string; name: string }): string {
  const payload: AccessTokenPayload = {
    sub: user.id,
    email: user.email,
    name: user.name,
    jti: crypto.randomUUID(),
    typ: "access",
  };
  return jwt.sign(payload, env.JWT_ACCESS_SECRET, {
    issuer: env.JWT_ISSUER,
    expiresIn: env.JWT_ACCESS_EXPIRES_IN as SignOptions["expiresIn"],
  });
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET, {
    issuer: env.JWT_ISSUER,
  }) as AccessTokenPayload;
  if (decoded.typ !== "access" || !decoded.sub) {
    throw new Error("Invalid token type");
  }
  return decoded;
}

export function generateOpaqueToken(bytes = 48): string {
  return crypto.randomBytes(bytes).toString("base64url");
}

export function sha256(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}

export function generateApiKey(): { raw: string; prefix: string; hash: string } {
  const random = crypto.randomBytes(24).toString("base64url");
  const raw = `tsk_live_${random}`;
  return {
    raw,
    prefix: raw.slice(0, 14),
    hash: sha256(raw),
  };
}

export function signWebhookPayload(secret: string, timestamp: number, body: string): string {
  const sig = crypto
    .createHmac("sha256", secret)
    .update(`${timestamp}.${body}`)
    .digest("hex");
  return `t=${timestamp},${env.WEBHOOK_SIGNING_VERSION}=${sig}`;
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

export function parseOptionalDate(val?: string | null): Date | null {
  if (!val) return null;
  const d = new Date(val.length === 10 ? `${val}T00:00:00.000Z` : val);
  return Number.isNaN(d.getTime()) ? null : d;
}
