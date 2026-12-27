import { Router, type NextFunction, type Request, type Response } from "express";
import type { Prisma } from "@prisma/client";
import { prisma } from "../../config/prisma.js";
import { asyncHandler } from "../../core/async-handler.js";
import { AppError } from "../../core/errors.js";
import { authenticate } from "../../middleware/index.js";

export const e2eeRouter = Router();
e2eeRouter.use(authenticate);

// Sliding-window rate limiter to protect backup fetch & key mutation endpoints
const rateBuckets = new Map<string, number[]>();
function rateLimit(keyPrefix: string, maxRequests: number, windowMs: number) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const id = `${keyPrefix}:${req.user?.id || req.ip || "anon"}`;
    const now = Date.now();
    const hits = (rateBuckets.get(id) ?? []).filter((ts) => now - ts < windowMs);
    if (hits.length >= maxRequests) {
      return next(
        new AppError(429, "RATE_LIMITED", "Too many requests. Please try again shortly.")
      );
    }
    hits.push(now);
    rateBuckets.set(id, hits);
    return next();
  };
}

function validatePublicP256Jwk(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw AppError.badRequest("publicKeyJwk must be a JSON Web Key object");
  }
  const jwk = raw as Record<string, unknown>;
  // Hard safety guard: never allow private key material to be uploaded
  if ("d" in jwk && jwk.d !== undefined) {
    throw AppError.badRequest(
      "Refusing to store private key material ('d'). Upload only your public key."
    );
  }
  if (jwk.kty !== "EC" || jwk.crv !== "P-256") {
    throw AppError.badRequest("Only ECDH P-256 public keys are supported");
  }
  if (typeof jwk.x !== "string" || typeof jwk.y !== "string" || !jwk.x || !jwk.y) {
    throw AppError.badRequest("Invalid P-256 public key coordinates");
  }
  return {
    kty: "EC",
    crv: "P-256",
    x: jwk.x,
    y: jwk.y,
    ext: true,
  };
}

async function usersCanExchangeKeys(a: string, b: string): Promise<boolean> {
  if (a === b) return true;
  const pairKey = [a, b].sort().join(":");
  const [sharedWs, acceptedDm] = await Promise.all([
    prisma.workspaceMember.findFirst({
      where: {
        userId: a,
        workspace: { members: { some: { userId: b } } },
      },
      select: { id: true },
    }),
    prisma.dmRequest.findFirst({
      where: { pairKey, status: "ACCEPTED" },
      select: { id: true },
    }),
  ]);
  return Boolean(sharedWs || acceptedDm);
}

// Fetch current user's public E2EE key metadata (never returns backup ciphertext here)
e2eeRouter.get(
  "/me",
  asyncHandler(async (req, res) => {
    const key = await prisma.userKey.findUnique({
      where: { userId: req.user!.id },
      select: {
        userId: true,
        keyVersion: true,
        algorithm: true,
        publicKeyJwk: true,
        fingerprint: true,
        encryptedPrivateKey: true,
        backupUpdatedAt: true,
      },
    });
    if (!key) return res.json(null);
    res.json({
      userId: key.userId,
      keyVersion: key.keyVersion,
      algorithm: key.algorithm,
      publicKeyJwk: key.publicKeyJwk,
      fingerprint: key.fingerprint,
      hasBackup: Boolean(key.encryptedPrivateKey),
      backupUpdatedAt: key.backupUpdatedAt?.toISOString() ?? null,
    });
  })
);

// Rate-limited encrypted backup bundle fetch for unlocking on a new device
e2eeRouter.get(
  "/backup",
  rateLimit("e2ee-backup-get", 20, 15 * 60 * 1000),
  asyncHandler(async (req, res) => {
    const key = await prisma.userKey.findUnique({
      where: { userId: req.user!.id },
    });
    if (!key || !key.encryptedPrivateKey || !key.backupSalt || !key.backupIv) {
      throw AppError.notFound("No recovery backup found for this account");
    }
    res.json({
      keyVersion: key.keyVersion,
      publicKeyJwk: key.publicKeyJwk,
      fingerprint: key.fingerprint,
      encryptedPrivateKey: key.encryptedPrivateKey,
      backupSalt: key.backupSalt,
      backupIv: key.backupIv,
      backupIterations: key.backupIterations ?? 600000,
      backupAlgorithm: key.backupAlgorithm ?? "PBKDF2-SHA256/AES-256-GCM",
    });
  })
);

// Register or explicitly rotate user's public ECDH identity key
e2eeRouter.post(
  "/keys",
  rateLimit("e2ee-keys-post", 15, 15 * 60 * 1000),
  asyncHandler(async (req, res) => {
    const publicKeyJwk = validatePublicP256Jwk(req.body?.publicKeyJwk);
    const fingerprint =
      typeof req.body?.fingerprint === "string" ? req.body.fingerprint.trim() : "";
    if (!fingerprint || fingerprint.length > 128) {
      throw AppError.badRequest("Valid public key fingerprint is required");
    }
    const allowReplace = Boolean(req.body?.allowReplace);

    const existing = await prisma.userKey.findUnique({
      where: { userId: req.user!.id },
    });
    if (existing && !allowReplace) {
      // Idempotent if same key; otherwise refuse silent overwrite
      const exJwk = existing.publicKeyJwk as Record<string, unknown>;
      if (exJwk.x === publicKeyJwk.x && exJwk.y === publicKeyJwk.y) {
        return res.json({
          userId: existing.userId,
          keyVersion: existing.keyVersion,
          algorithm: existing.algorithm,
          publicKeyJwk: existing.publicKeyJwk,
          fingerprint: existing.fingerprint,
          hasBackup: Boolean(existing.encryptedPrivateKey),
          backupUpdatedAt: existing.backupUpdatedAt?.toISOString() ?? null,
        });
      }
      throw AppError.conflict(
        "An encryption key already exists for this account. Unlock it with your recovery passphrase or confirm key reset."
      );
    }

    const saved = existing
      ? await prisma.userKey.update({
          where: { userId: req.user!.id },
          data: {
            keyVersion: existing.keyVersion + 1,
            algorithm: "ECDH-P256",
            publicKeyJwk: publicKeyJwk as Prisma.InputJsonValue,
            fingerprint,
            // Reset backup when rotating to a brand-new identity key
            encryptedPrivateKey: null,
            backupSalt: null,
            backupIv: null,
            backupIterations: null,
            backupAlgorithm: null,
            backupUpdatedAt: null,
          },
        })
      : await prisma.userKey.create({
          data: {
            userId: req.user!.id,
            keyVersion: 1,
            algorithm: "ECDH-P256",
            publicKeyJwk: publicKeyJwk as Prisma.InputJsonValue,
            fingerprint,
          },
        });

    res.status(existing ? 200 : 201).json({
      userId: saved.userId,
      keyVersion: saved.keyVersion,
      algorithm: saved.algorithm,
      publicKeyJwk: saved.publicKeyJwk,
      fingerprint: saved.fingerprint,
      hasBackup: Boolean(saved.encryptedPrivateKey),
      backupUpdatedAt: saved.backupUpdatedAt?.toISOString() ?? null,
    });
  })
);

// Save zero-knowledge passphrase-encrypted private key backup blob
e2eeRouter.post(
  "/keys/backup",
  rateLimit("e2ee-backup-post", 15, 15 * 60 * 1000),
  asyncHandler(async (req, res) => {
    const encryptedPrivateKey =
      typeof req.body?.encryptedPrivateKey === "string"
        ? req.body.encryptedPrivateKey.trim()
        : "";
    const backupSalt =
      typeof req.body?.backupSalt === "string" ? req.body.backupSalt.trim() : "";
    const backupIv =
      typeof req.body?.backupIv === "string" ? req.body.backupIv.trim() : "";
    const backupIterations = Number(req.body?.backupIterations ?? 0);
    const backupAlgorithm =
      typeof req.body?.backupAlgorithm === "string"
        ? req.body.backupAlgorithm.trim()
        : "PBKDF2-SHA256/AES-256-GCM";

    if (!encryptedPrivateKey || !backupSalt || !backupIv) {
      throw AppError.badRequest("Incomplete encrypted backup bundle");
    }
    if (encryptedPrivateKey.length > 8192 || backupSalt.length > 256 || backupIv.length > 256) {
      throw AppError.badRequest("Backup payload exceeds maximum size");
    }
    if (!Number.isInteger(backupIterations) || backupIterations < 300000 || backupIterations > 2000000) {
      throw AppError.badRequest("PBKDF2 iteration count must be between 300,000 and 2,000,000");
    }

    const existing = await prisma.userKey.findUnique({
      where: { userId: req.user!.id },
    });
    if (!existing) {
      throw AppError.badRequest("Generate your device encryption key before saving a backup");
    }

    const updated = await prisma.userKey.update({
      where: { userId: req.user!.id },
      data: {
        encryptedPrivateKey,
        backupSalt,
        backupIv,
        backupIterations,
        backupAlgorithm,
        backupUpdatedAt: new Date(),
      },
    });

    res.json({
      ok: true,
      hasBackup: true,
      backupUpdatedAt: updated.backupUpdatedAt?.toISOString() ?? null,
    });
  })
);

e2eeRouter.delete(
  "/keys/backup",
  asyncHandler(async (req, res) => {
    await prisma.userKey.updateMany({
      where: { userId: req.user!.id },
      data: {
        encryptedPrivateKey: null,
        backupSalt: null,
        backupIv: null,
        backupIterations: null,
        backupAlgorithm: null,
        backupUpdatedAt: null,
      },
    });
    res.json({ ok: true, hasBackup: false });
  })
);

// Fetch peer public key (restricted to self, workspace teammates, or accepted DM peers)
e2eeRouter.get(
  "/users/:userId",
  asyncHandler(async (req, res) => {
    const targetId = req.params.userId;
    const allowed = await usersCanExchangeKeys(req.user!.id, targetId);
    if (!allowed) {
      throw AppError.forbidden("You are not authorized to fetch this user's public key");
    }
    const key = await prisma.userKey.findUnique({
      where: { userId: targetId },
      select: {
        userId: true,
        keyVersion: true,
        algorithm: true,
        publicKeyJwk: true,
        fingerprint: true,
        encryptedPrivateKey: true,
        backupUpdatedAt: true,
      },
    });
    if (!key) return res.json(null);
    res.json({
      userId: key.userId,
      keyVersion: key.keyVersion,
      algorithm: key.algorithm,
      publicKeyJwk: key.publicKeyJwk,
      fingerprint: key.fingerprint,
      hasBackup: Boolean(key.encryptedPrivateKey),
      backupUpdatedAt: key.backupUpdatedAt?.toISOString() ?? null,
    });
  })
);
