import { Router, type NextFunction, type Request, type Response } from "express";
import type { Prisma } from "@prisma/client";
import { prisma } from "../../config/prisma.js";
import { assertChannelAccess } from "../../core/access.js";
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

// Helper: resolve all workspace users authorized to access a channel (for key envelope wrapping)
async function getAuthorizedChannelMembers(channel: {
  id: string;
  workspaceId: string;
  type: string;
  isPrivate: boolean;
}) {
  if (channel.type === "DM" || channel.isPrivate) {
    const [cmRows, adminRows] = await Promise.all([
      prisma.channelMember.findMany({
        where: { channelId: channel.id },
        include: {
          user: {
            select: {
              id: true,
              name: true,
              e2eeKey: { select: { keyVersion: true, publicKeyJwk: true } },
            },
          },
        },
      }),
      channel.isPrivate && channel.type !== "DM"
        ? prisma.workspaceMember.findMany({
            where: {
              workspaceId: channel.workspaceId,
              role: { in: ["OWNER", "ADMIN"] },
            },
            include: {
              user: {
                select: {
                  id: true,
                  name: true,
                  e2eeKey: { select: { keyVersion: true, publicKeyJwk: true } },
                },
              },
            },
          })
        : Promise.resolve([]),
    ]);
    const map = new Map<
      string,
      {
        userId: string;
        name: string;
        keyVersion: number | null;
        publicKeyJwk: unknown;
      }
    >();
    for (const r of [...cmRows, ...adminRows]) {
      map.set(r.user.id, {
        userId: r.user.id,
        name: r.user.name,
        keyVersion: r.user.e2eeKey?.keyVersion ?? null,
        publicKeyJwk: r.user.e2eeKey?.publicKeyJwk ?? null,
      });
    }
    return Array.from(map.values());
  }

  const wsRows = await prisma.workspaceMember.findMany({
    where: { workspaceId: channel.workspaceId },
    include: {
      user: {
        select: {
          id: true,
          name: true,
          e2eeKey: { select: { keyVersion: true, publicKeyJwk: true } },
        },
      },
    },
  });
  return wsRows.map((r) => ({
    userId: r.user.id,
    name: r.user.name,
    keyVersion: r.user.e2eeKey?.keyVersion ?? null,
    publicKeyJwk: r.user.e2eeKey?.publicKeyJwk ?? null,
  }));
}

// Fetch group channel E2EE state: my wrapped epoch envelopes + member public keys
e2eeRouter.get(
  "/channels/:cid/state",
  asyncHandler(async (req, res) => {
    const channel = await prisma.channel.findUnique({
      where: { id: req.params.cid },
      select: {
        id: true,
        workspaceId: true,
        type: true,
        isPrivate: true,
        isEncrypted: true,
        keyEpoch: true,
      },
    });
    if (!channel) throw AppError.notFound("Channel not found");

    const membership = await prisma.workspaceMember.findUnique({
      where: {
        workspaceId_userId: {
          workspaceId: channel.workspaceId,
          userId: req.user!.id,
        },
      },
      select: { role: true },
    });
    if (!membership) throw AppError.forbidden("Not a member of this workspace");

    await assertChannelAccess(
      channel.workspaceId,
      channel.id,
      req.user!.id,
      membership.role
    );

    const cm = await prisma.channelMember.findUnique({
      where: { channelId_userId: { channelId: channel.id, userId: req.user!.id } },
      select: { historyVisibleFrom: true },
    });

    const [myEnvelopeRows, currentEnvelopeUsers, members] = await Promise.all([
      prisma.channelKeyEnvelope.findMany({
        where: {
          channelId: channel.id,
          recipientId: req.user!.id,
          ...(cm?.historyVisibleFrom
            ? { createdAt: { gte: cm.historyVisibleFrom } }
            : {}),
        },
        include: {
          sender: {
            select: { e2eeKey: { select: { publicKeyJwk: true } } },
          },
        },
        orderBy: { keyEpoch: "asc" },
      }),
      prisma.channelKeyEnvelope.findMany({
        where: { channelId: channel.id, keyEpoch: channel.keyEpoch },
        select: { recipientId: true },
      }),
      getAuthorizedChannelMembers(channel),
    ]);

    const hasCurrentSet = new Set(currentEnvelopeUsers.map((e) => e.recipientId));

    res.json({
      channelId: channel.id,
      isEncrypted: true,
      keyEpoch: channel.keyEpoch,
      myEnvelopes: myEnvelopeRows
        .filter((e) => Boolean(e.sender.e2eeKey?.publicKeyJwk))
        .map((e) => ({
          id: e.id,
          channelId: e.channelId,
          keyEpoch: e.keyEpoch,
          recipientId: e.recipientId,
          senderId: e.senderId,
          senderKeyVersion: e.senderKeyVersion,
          algorithm: e.algorithm,
          wrappedKey: e.wrappedKey,
          wrapIv: e.wrapIv,
          senderPublicKeyJwk: e.sender.e2eeKey!.publicKeyJwk,
          createdAt: e.createdAt.toISOString(),
        })),
      members: members.map((m) => ({
        userId: m.userId,
        name: m.name,
        keyVersion: m.keyVersion,
        publicKeyJwk: m.publicKeyJwk,
        hasCurrentEnvelope: hasCurrentSet.has(m.userId),
      })),
    });
  })
);

// Store wrapped channel content key envelopes (optionally rotating to a new epoch)
e2eeRouter.post(
  "/channels/:cid/envelopes",
  rateLimit("e2ee-channel-env", 60, 15 * 60 * 1000),
  asyncHandler(async (req, res) => {
    const channel = await prisma.channel.findUnique({
      where: { id: req.params.cid },
      select: {
        id: true,
        workspaceId: true,
        type: true,
        isPrivate: true,
        keyEpoch: true,
      },
    });
    if (!channel) throw AppError.notFound("Channel not found");

    const membership = await prisma.workspaceMember.findUnique({
      where: {
        workspaceId_userId: {
          workspaceId: channel.workspaceId,
          userId: req.user!.id,
        },
      },
      select: { role: true },
    });
    if (!membership) throw AppError.forbidden("Not a member of this workspace");

    await assertChannelAccess(
      channel.workspaceId,
      channel.id,
      req.user!.id,
      membership.role
    );

    const rawEnvelopes = Array.isArray(req.body?.envelopes)
      ? req.body.envelopes
      : [];
    if (rawEnvelopes.length === 0) {
      throw AppError.badRequest("At least one wrapped key envelope is required");
    }
    if (rawEnvelopes.length > 500) {
      throw AppError.badRequest("Too many envelopes in a single request");
    }

    const rotate = Boolean(req.body?.rotate);
    const requestedEpoch = Number(req.body?.keyEpoch ?? channel.keyEpoch);
    if (!Number.isInteger(requestedEpoch) || requestedEpoch < 1) {
      throw AppError.badRequest("Invalid keyEpoch");
    }

    const authorized = await getAuthorizedChannelMembers(channel);
    const authorizedIds = new Set(authorized.map((m) => m.userId));

    const targetEpoch = rotate
      ? (
          await prisma.channel.update({
            where: { id: channel.id },
            data: { isEncrypted: true, keyEpoch: { increment: 1 } },
            select: { keyEpoch: true },
          })
        ).keyEpoch
      : requestedEpoch === channel.keyEpoch
      ? channel.keyEpoch
      : channel.keyEpoch;

    // Never allow writing envelopes for an older epoch once rotated
    if (!rotate && requestedEpoch !== channel.keyEpoch) {
      throw AppError.conflict("Channel encryption epoch changed. Refresh and retry.");
    }

    let saved = 0;
    for (const item of rawEnvelopes) {
      const recipientId =
        typeof item?.recipientId === "string" ? item.recipientId : "";
      const wrappedKey =
        typeof item?.wrappedKey === "string" ? item.wrappedKey.trim() : "";
      const wrapIv = typeof item?.wrapIv === "string" ? item.wrapIv.trim() : "";
      const senderKeyVersion = Number(item?.senderKeyVersion ?? 1);
      const algorithm =
        typeof item?.algorithm === "string"
          ? item.algorithm.trim().slice(0, 80)
          : "ECDH-P256/HKDF/AES-256-GCM";

      if (
        !recipientId ||
        !authorizedIds.has(recipientId) ||
        !wrappedKey ||
        !wrapIv ||
        wrappedKey.length > 1024 ||
        wrapIv.length > 128
      ) {
        continue;
      }

      await prisma.channelKeyEnvelope.upsert({
        where: {
          channelId_keyEpoch_recipientId: {
            channelId: channel.id,
            keyEpoch: targetEpoch,
            recipientId,
          },
        },
        update: rotate
          ? {
              senderId: req.user!.id,
              senderKeyVersion: Number.isInteger(senderKeyVersion) ? senderKeyVersion : 1,
              algorithm,
              wrappedKey,
              wrapIv,
            }
          : {},
        create: {
          channelId: channel.id,
          keyEpoch: targetEpoch,
          recipientId,
          senderId: req.user!.id,
          senderKeyVersion: Number.isInteger(senderKeyVersion) ? senderKeyVersion : 1,
          algorithm,
          wrappedKey,
          wrapIv,
        },
      });
      saved += 1;
    }

    res.status(201).json({ ok: true, keyEpoch: targetEpoch, saved });
  })
);
