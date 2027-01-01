import { Router } from "express";
import { allowedOrigins } from "../../config/env.js";
import { prisma } from "../../config/prisma.js";
import { asyncHandler } from "../../core/async-handler.js";
import { messageEmail } from "../../core/email-templates.js";
import { AppError } from "../../core/errors.js";
import { sendEmail } from "../../core/mailer.js";
import { shouldSendMessageEmail } from "../../core/reminder-scheduler.js";
import { userSummarySelect } from "../../core/serializers.js";
import { authenticate } from "../../middleware/index.js";
import { emitToUser, isUserOnline } from "../../realtime/socket.js";

export const dmRouter = Router();
dmRouter.use(authenticate);

function makePairKey(a: string, b: string): string {
  return [a, b].sort().join(":");
}

async function usersShareWorkspace(a: string, b: string): Promise<boolean> {
  const shared = await prisma.workspaceMember.findFirst({
    where: {
      userId: a,
      workspace: { members: { some: { userId: b } } },
    },
    select: { id: true },
  });
  return Boolean(shared);
}

// List incoming & outgoing pending DM requests
dmRouter.get(
  "/requests",
  asyncHandler(async (req, res) => {
    const uid = req.user!.id;
    const [incoming, outgoing] = await Promise.all([
      prisma.dmRequest.findMany({
        where: { recipientId: uid, status: "PENDING" },
        include: {
          sender: { select: userSummarySelect },
          recipient: { select: userSummarySelect },
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.dmRequest.findMany({
        where: { senderId: uid, status: "PENDING" },
        include: {
          sender: { select: userSummarySelect },
          recipient: { select: userSummarySelect },
        },
        orderBy: { createdAt: "desc" },
      }),
    ]);

    const fmt = (r: (typeof incoming)[number]) => ({
      id: r.id,
      status: r.status,
      note: r.note,
      sender: r.sender,
      recipient: r.recipient,
      createdAt: r.createdAt.toISOString(),
    });

    res.json({
      incoming: incoming.map(fmt),
      outgoing: outgoing.map(fmt),
    });
  })
);

// Send a personal DM request by @username or email (double opt-in)
dmRouter.post(
  "/requests",
  asyncHandler(async (req, res) => {
    const senderId = req.user!.id;
    const rawQuery = typeof req.body?.query === "string" ? req.body.query.trim() : "";
    const note = typeof req.body?.note === "string" ? req.body.note.trim().slice(0, 240) : "";
    if (!rawQuery) {
      throw AppError.badRequest("Enter a @username or email address");
    }

    const isEmail = rawQuery.includes("@") && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawQuery);
    const normalized = isEmail
      ? rawQuery.toLowerCase()
      : rawQuery.replace(/^@/, "").toLowerCase();

    const target = await prisma.user.findFirst({
      where: isEmail ? { email: normalized } : { username: normalized },
      select: { ...userSummarySelect, invitePrivacy: true },
    });
    if (!target) {
      throw AppError.notFound(
        isEmail
          ? `No Docket account found for ${normalized}`
          : `No Docket account found with @${normalized}`
      );
    }
    if (target.id === senderId) {
      throw AppError.badRequest("You cannot send a DM request to yourself");
    }

    const pairKey = makePairKey(senderId, target.id);
    const existing = await prisma.dmRequest.findUnique({ where: { pairKey } });

    if (existing?.status === "ACCEPTED") {
      return res.json({ alreadyConnected: true, peer: target });
    }
    if (existing?.status === "PENDING") {
      if (existing.senderId === senderId) {
        throw AppError.conflict("You already have a pending DM request to this user");
      }
      // If the other user already requested us, auto-accept both sides!
      const accepted = await prisma.dmRequest.update({
        where: { id: existing.id },
        data: { status: "ACCEPTED", respondedAt: new Date() },
        include: {
          sender: { select: userSummarySelect },
          recipient: { select: userSummarySelect },
        },
      });
      emitToUser(existing.senderId, "dm:updated", { pairKey });
      emitToUser(senderId, "dm:updated", { pairKey });
      return res.status(200).json({ alreadyConnected: true, peer: target, request: accepted });
    }

    // Anti-spam privacy & cooldown checks
    if (target.invitePrivacy === "PAUSED") {
      throw AppError.forbidden("This user has paused incoming requests");
    }
    if (target.invitePrivacy === "LINK_ONLY") {
      const shared = await usersShareWorkspace(senderId, target.id);
      if (!shared) {
        throw AppError.forbidden("This user only accepts messages from teammates");
      }
    }

    if (existing?.status === "DECLINED" && existing.respondedAt) {
      const msSince = Date.now() - existing.respondedAt.getTime();
      if (msSince < 24 * 60 * 60 * 1000) {
        throw AppError.badRequest(
          "This user declined a request recently. Please wait 24 hours before trying again."
        );
      }
    }

    const outgoingCount = await prisma.dmRequest.count({
      where: { senderId, status: "PENDING" },
    });
    if (outgoingCount >= 10) {
      throw AppError.badRequest("You have too many pending DM requests (limit 10)");
    }

    const saved = existing
      ? await prisma.dmRequest.update({
          where: { id: existing.id },
          data: {
            senderId,
            recipientId: target.id,
            note: note || null,
            status: "PENDING",
            respondedAt: null,
            createdAt: new Date(),
          },
          include: {
            sender: { select: userSummarySelect },
            recipient: { select: userSummarySelect },
          },
        })
      : await prisma.dmRequest.create({
          data: {
            pairKey,
            senderId,
            recipientId: target.id,
            note: note || null,
            status: "PENDING",
          },
          include: {
            sender: { select: userSummarySelect },
            recipient: { select: userSummarySelect },
          },
        });

    emitToUser(target.id, "dm:request", {
      id: saved.id,
      senderName: saved.sender.name,
    });
    emitToUser(target.id, "inbox:new", {
      title: `${saved.sender.name} sent you a DM request`,
    });

    res.status(201).json({
      alreadyConnected: false,
      id: saved.id,
      status: saved.status,
      note: saved.note,
      sender: saved.sender,
      recipient: saved.recipient,
      createdAt: saved.createdAt.toISOString(),
    });
  })
);

dmRouter.post(
  "/requests/:id/accept",
  asyncHandler(async (req, res) => {
    const uid = req.user!.id;
    const found = await prisma.dmRequest.findFirst({
      where: { id: req.params.id, recipientId: uid, status: "PENDING" },
    });
    if (!found) throw AppError.notFound("Pending DM request not found");

    const updated = await prisma.dmRequest.update({
      where: { id: found.id },
      data: { status: "ACCEPTED", respondedAt: new Date() },
      include: { sender: { select: userSummarySelect } },
    });
    emitToUser(updated.senderId, "dm:updated", { pairKey: updated.pairKey });
    emitToUser(uid, "dm:updated", { pairKey: updated.pairKey });
    res.json({ ok: true, peer: updated.sender });
  })
);

dmRouter.post(
  "/requests/:id/decline",
  asyncHandler(async (req, res) => {
    const uid = req.user!.id;
    const found = await prisma.dmRequest.findFirst({
      where: { id: req.params.id, recipientId: uid, status: "PENDING" },
    });
    if (!found) throw AppError.notFound("Pending DM request not found");

    await prisma.dmRequest.update({
      where: { id: found.id },
      data: { status: "DECLINED", respondedAt: new Date() },
    });
    emitToUser(found.senderId, "dm:updated", { pairKey: found.pairKey });
    emitToUser(uid, "dm:updated", { pairKey: found.pairKey });
    res.json({ ok: true });
  })
);

// List accepted personal DM threads with last message preview & unread count
dmRouter.get(
  "/threads",
  asyncHandler(async (req, res) => {
    const uid = req.user!.id;
    const accepted = await prisma.dmRequest.findMany({
      where: {
        status: "ACCEPTED",
        OR: [{ senderId: uid }, { recipientId: uid }],
      },
      include: {
        sender: { select: userSummarySelect },
        recipient: { select: userSummarySelect },
      },
      orderBy: { respondedAt: "desc" },
    });

    const threads = await Promise.all(
      accepted.map(async (r) => {
        const peer = r.senderId === uid ? r.recipient : r.sender;
        const [lastMsg, unreadCount] = await Promise.all([
          prisma.directMessage.findFirst({
            where: { pairKey: r.pairKey },
            orderBy: { createdAt: "desc" },
            select: { body: true, isEncrypted: true, createdAt: true },
          }),
          prisma.directMessage.count({
            where: {
              pairKey: r.pairKey,
              recipientId: uid,
              readAt: null,
            },
          }),
        ]);
        return {
          pairKey: r.pairKey,
          peer,
          unreadCount,
          lastMessagePreview: lastMsg
            ? lastMsg.isEncrypted
              ? "Encrypted message"
              : lastMsg.body.slice(0, 80)
            : null,
          lastMessageAt: lastMsg?.createdAt.toISOString() ?? null,
        };
      })
    );

    threads.sort((a, b) => {
      const ta = a.lastMessageAt ? new Date(a.lastMessageAt).getTime() : 0;
      const tb = b.lastMessageAt ? new Date(b.lastMessageAt).getTime() : 0;
      return tb - ta;
    });

    res.json(threads);
  })
);

// Fetch messages for an accepted 1:1 DM thread and mark incoming as read
dmRouter.get(
  "/threads/:peerId/messages",
  asyncHandler(async (req, res) => {
    const uid = req.user!.id;
    const peerId = req.params.peerId;
    const pairKey = makePairKey(uid, peerId);

    const conn = await prisma.dmRequest.findFirst({
      where: { pairKey, status: "ACCEPTED" },
      include: {
        sender: { select: userSummarySelect },
        recipient: { select: userSummarySelect },
      },
    });
    if (!conn) {
      throw AppError.forbidden("DM request must be accepted before viewing messages");
    }

    const messages = await prisma.directMessage.findMany({
      where: { pairKey },
      include: { sender: { select: userSummarySelect } },
      orderBy: { createdAt: "asc" },
      take: 150,
    });

    const now = new Date();
    const undelivered = await prisma.directMessage.updateMany({
      where: { pairKey, recipientId: uid, deliveredAt: null },
      data: { deliveredAt: now },
    });
    const newlyRead = await prisma.directMessage.updateMany({
      where: { pairKey, recipientId: uid, readAt: null },
      data: { readAt: now },
    });
    if (undelivered.count > 0 || newlyRead.count > 0) {
      emitToUser(peerId, "dm:read", {
        pairKey,
        readerId: uid,
        readAt: now.toISOString(),
      });
    }

    const peer = conn.senderId === uid ? conn.recipient : conn.sender;
    res.json({
      peer,
      messages: messages.map((m) => ({
        id: m.id,
        pairKey: m.pairKey,
        senderId: m.senderId,
        recipientId: m.recipientId,
        body: m.body,
        isEncrypted: m.isEncrypted,
        encryptionAlgo: m.encryptionAlgo,
        encryptionIv: m.encryptionIv,
        senderKeyVersion: m.senderKeyVersion,
        recipientKeyVersion: m.recipientKeyVersion,
        sender: m.sender,
        deliveredAt: m.deliveredAt?.toISOString() ?? null,
        readAt: m.readAt?.toISOString() ?? null,
        createdAt: m.createdAt.toISOString(),
      })),
    });
  })
);

// Send a message inside an accepted 1:1 DM thread
dmRouter.post(
  "/threads/:peerId/messages",
  asyncHandler(async (req, res) => {
    const uid = req.user!.id;
    const peerId = req.params.peerId;
    const body = typeof req.body?.body === "string" ? req.body.body.trim() : "";
    const isEncrypted = Boolean(req.body?.isEncrypted);
    const encryptionAlgo =
      isEncrypted && typeof req.body?.encryptionAlgo === "string"
        ? req.body.encryptionAlgo.trim().slice(0, 80)
        : null;
    const encryptionIv =
      isEncrypted && typeof req.body?.encryptionIv === "string"
        ? req.body.encryptionIv.trim().slice(0, 128)
        : null;
    const senderKeyVersion =
      isEncrypted && Number.isInteger(Number(req.body?.senderKeyVersion))
        ? Number(req.body.senderKeyVersion)
        : null;
    const recipientKeyVersion =
      isEncrypted && Number.isInteger(Number(req.body?.recipientKeyVersion))
        ? Number(req.body.recipientKeyVersion)
        : null;

    if (!body) throw AppError.badRequest("Message cannot be empty");
    if (body.length > (isEncrypted ? 12000 : 4000)) {
      throw AppError.badRequest("Message is too long");
    }
    if (isEncrypted && (!encryptionIv || !encryptionAlgo)) {
      throw AppError.badRequest("Encrypted message is missing IV or algorithm metadata");
    }

    const pairKey = makePairKey(uid, peerId);
    const conn = await prisma.dmRequest.findFirst({
      where: { pairKey, status: "ACCEPTED" },
    });
    if (!conn) {
      throw AppError.forbidden("DM request must be accepted before sending messages");
    }

    const deliveredAt = isUserOnline(peerId) ? new Date() : null;
    const msg = await prisma.directMessage.create({
      data: {
        pairKey,
        senderId: uid,
        recipientId: peerId,
        body,
        isEncrypted,
        encryptionAlgo,
        encryptionIv,
        senderKeyVersion,
        recipientKeyVersion,
        deliveredAt,
      },
      include: { sender: { select: userSummarySelect } },
    });

    const dto = {
      id: msg.id,
      pairKey: msg.pairKey,
      senderId: msg.senderId,
      recipientId: msg.recipientId,
      body: msg.body,
      isEncrypted: msg.isEncrypted,
      encryptionAlgo: msg.encryptionAlgo,
      encryptionIv: msg.encryptionIv,
      senderKeyVersion: msg.senderKeyVersion,
      recipientKeyVersion: msg.recipientKeyVersion,
      sender: msg.sender,
      deliveredAt: msg.deliveredAt?.toISOString() ?? null,
      readAt: null,
      createdAt: msg.createdAt.toISOString(),
    };

    emitToUser(peerId, "dm:message", dto);
    emitToUser(uid, "dm:message", dto);
    emitToUser(peerId, "dm:updated", { pairKey });
    emitToUser(uid, "dm:updated", { pairKey });

    // Send offline email notification card with 10-min cooldown per sender->recipient
    if (!isUserOnline(peerId) && shouldSendMessageEmail(uid, peerId)) {
      const peer = await prisma.user.findUnique({
        where: { id: peerId },
        select: { name: true, email: true },
      });
      if (peer?.email) {
        const webBase = allowedOrigins[0] || "http://localhost:5173";
        void sendEmail(
          messageEmail({
            to: peer.email,
            recipientName: peer.name,
            senderName: msg.sender.name,
            senderColor: msg.sender.avatarColor,
            contextLabel: "Direct message",
            preview: msg.body,
            isEncrypted: msg.isEncrypted,
            openUrl: `${webBase}/app/chat`,
          })
        ).catch(() => {});
      }
    }

    res.status(201).json(dto);
  })
);

// Edit own direct message (supports E2EE re-encryption)
dmRouter.patch(
  "/messages/:id",
  asyncHandler(async (req, res) => {
    const uid = req.user!.id;
    const found = await prisma.directMessage.findUnique({
      where: { id: req.params.id },
    });
    if (!found) throw AppError.notFound("Message not found");
    if (found.senderId !== uid) {
      throw AppError.forbidden("You can only edit your own messages");
    }
    const body = typeof req.body?.body === "string" ? req.body.body.trim() : "";
    const isEncrypted =
      req.body?.isEncrypted !== undefined ? Boolean(req.body.isEncrypted) : found.isEncrypted;
    if (!body) throw AppError.badRequest("Message cannot be empty");
    if (body.length > (isEncrypted ? 12000 : 4000)) {
      throw AppError.badRequest("Message is too long");
    }
    const updated = await prisma.directMessage.update({
      where: { id: found.id },
      data: {
        body,
        isEncrypted,
        encryptionAlgo: isEncrypted
          ? typeof req.body?.encryptionAlgo === "string"
            ? req.body.encryptionAlgo.trim().slice(0, 80)
            : found.encryptionAlgo
          : null,
        encryptionIv: isEncrypted
          ? typeof req.body?.encryptionIv === "string"
            ? req.body.encryptionIv.trim().slice(0, 128)
            : found.encryptionIv
          : null,
        senderKeyVersion: isEncrypted
          ? Number.isInteger(Number(req.body?.senderKeyVersion))
            ? Number(req.body.senderKeyVersion)
            : found.senderKeyVersion
          : null,
        recipientKeyVersion: isEncrypted
          ? Number.isInteger(Number(req.body?.recipientKeyVersion))
            ? Number(req.body.recipientKeyVersion)
            : found.recipientKeyVersion
          : null,
      },
      include: { sender: { select: userSummarySelect } },
    });
    const dto = {
      id: updated.id,
      pairKey: updated.pairKey,
      senderId: updated.senderId,
      recipientId: updated.recipientId,
      body: updated.body,
      isEncrypted: updated.isEncrypted,
      encryptionAlgo: updated.encryptionAlgo,
      encryptionIv: updated.encryptionIv,
      senderKeyVersion: updated.senderKeyVersion,
      recipientKeyVersion: updated.recipientKeyVersion,
      sender: updated.sender,
      deliveredAt: updated.deliveredAt?.toISOString() ?? null,
      readAt: updated.readAt?.toISOString() ?? null,
      createdAt: updated.createdAt.toISOString(),
    };
    emitToUser(updated.recipientId, "dm:message:updated", dto);
    emitToUser(uid, "dm:message:updated", dto);
    res.json(dto);
  })
);

// Delete own direct message
dmRouter.delete(
  "/messages/:id",
  asyncHandler(async (req, res) => {
    const uid = req.user!.id;
    const found = await prisma.directMessage.findUnique({
      where: { id: req.params.id },
    });
    if (!found) throw AppError.notFound("Message not found");
    if (found.senderId !== uid) {
      throw AppError.forbidden("You can only delete your own messages");
    }
    await prisma.directMessage.delete({ where: { id: found.id } });
    const payload = { id: found.id, pairKey: found.pairKey };
    emitToUser(found.recipientId, "dm:message:deleted", payload);
    emitToUser(uid, "dm:message:deleted", payload);
    emitToUser(found.recipientId, "dm:updated", { pairKey: found.pairKey });
    emitToUser(uid, "dm:updated", { pairKey: found.pairKey });
    res.json({ ok: true });
  })
);
