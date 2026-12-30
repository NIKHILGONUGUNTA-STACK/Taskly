import type http from "http";
import { Server as SocketServer } from "socket.io";
import { allowedOrigins } from "../config/env.js";
import { prisma } from "../config/prisma.js";
import { verifyAccessToken } from "../core/jwt.js";

let ioInstance: SocketServer | null = null;

// Track online users globally (userId -> Set<socketId>) for DM delivery ticks
const globalOnline = new Map<string, Set<string>>();
// Track online users per workspace: workspaceId -> Set<userId>
const workspaceOnline = new Map<string, Map<string, Set<string>>>();
// Track meeting room participants (admitted ONLY): roomCode -> Map<socketId, { userId, name, avatarColor, isHost }>
const meetingRooms = new Map<
  string,
  Map<string, { userId: string; name: string; avatarColor: string; isHost: boolean }>
>();
// Track waiting room knocks (uninvited workspace members awaiting host admission)
const meetingWaiting = new Map<
  string,
  Map<string, { userId: string; name: string; avatarColor: string; requestedAt: string }>
>();
// Track live meeting host controls
const meetingHostState = new Map<
  string,
  {
    organizerId: string;
    locked: boolean;
    allowChat: boolean;
    allowScreenShare: boolean;
    allowMic: boolean;
  }
>();

/** Ensure one userId only occupies a single live/waiting socket per meeting room. */
function evictUserSocketsFromRoom(
  io: SocketServer,
  roomCode: string,
  targetUserId: string,
  exceptSocketId?: string
) {
  const roomMap = meetingRooms.get(roomCode);
  if (roomMap) {
    for (const [sid, info] of Array.from(roomMap.entries())) {
      if (info.userId === targetUserId && sid !== exceptSocketId) {
        roomMap.delete(sid);
        const oldSock = io.sockets.sockets.get(sid);
        if (oldSock) {
          oldSock.leave(`meeting:${roomCode}`);
          oldSock.emit("meeting:replaced", {
            roomCode,
            reason: "You joined this meeting from another tab or window.",
          });
        }
      }
    }
  }
  const waitingMap = meetingWaiting.get(roomCode);
  if (waitingMap) {
    for (const [sid, info] of Array.from(waitingMap.entries())) {
      if (info.userId === targetUserId && sid !== exceptSocketId) {
        waitingMap.delete(sid);
        io.to(sid).emit("meeting:replaced", {
          roomCode,
          reason: "You joined this meeting from another tab or window.",
        });
      }
    }
  }
}

function emitWaitingListToHost(io: SocketServer, roomCode: string) {
  const state = meetingHostState.get(roomCode);
  const participants = meetingRooms.get(roomCode);
  if (!state || !participants) return;
  const dedupedWaiting = new Map<
    string,
    { socketId: string; userId: string; name: string; avatarColor: string; requestedAt: string }
  >();
  for (const [socketId, info] of meetingWaiting.get(roomCode)?.entries() ?? []) {
    dedupedWaiting.set(info.userId, { socketId, ...info });
  }
  const waiting = Array.from(dedupedWaiting.values());
  for (const [sid, p] of participants.entries()) {
    if (p.userId === state.organizerId) {
      io.to(sid).emit("meeting:waiting-list", { roomCode, waiting });
    }
  }
}

function broadcastParticipants(io: SocketServer, roomCode: string) {
  const participants = meetingRooms.get(roomCode);
  const deduped = new Map<
    string,
    { socketId: string; userId: string; name: string; avatarColor: string; isHost: boolean }
  >();
  for (const [socketId, info] of participants?.entries() ?? []) {
    deduped.set(info.userId, { socketId, ...info });
  }
  const list = Array.from(deduped.values());
  io.to(`meeting:${roomCode}`).emit("meeting:participants", {
    roomCode,
    participants: list,
  });
}

export function notifyMeetingEnded(roomCode: string) {
  if (!ioInstance) return;
  ioInstance.to(`meeting:${roomCode}`).emit("meeting:ended", { roomCode });
  const waiting = meetingWaiting.get(roomCode);
  if (waiting) {
    for (const sid of waiting.keys()) {
      ioInstance.to(sid).emit("meeting:ended", { roomCode });
    }
  }
  ioInstance.in(`meeting:${roomCode}`).socketsLeave(`meeting:${roomCode}`);
  meetingRooms.delete(roomCode);
  meetingWaiting.delete(roomCode);
  meetingHostState.delete(roomCode);
}

export function isUserOnline(userId: string): boolean {
  return (globalOnline.get(userId)?.size ?? 0) > 0;
}

export function getIO(): SocketServer | null {
  return ioInstance;
}

export function emitToWorkspace(workspaceId: string, event: string, payload: unknown) {
  ioInstance?.to(`workspace:${workspaceId}`).emit(event, payload);
}

export function emitToUser(userId: string, event: string, payload: unknown) {
  ioInstance?.to(`user:${userId}`).emit(event, payload);
}

export function emitToChannel(channelId: string, event: string, payload: unknown) {
  ioInstance?.to(`channel:${channelId}`).emit(event, payload);
}

/**
 * Remove a user's live sockets from a workspace room and update online presence.
 * Also strips them from any private channels belonging to that workspace.
 */
export function evictUserFromWorkspace(workspaceId: string, userId: string) {
  const userMap = workspaceOnline.get(workspaceId);
  const sockets = userMap?.get(userId);
  if (sockets && ioInstance) {
    for (const socketId of sockets) {
      ioInstance.sockets.sockets.get(socketId)?.leave(`workspace:${workspaceId}`);
    }
    userMap!.delete(userId);
    ioInstance.to(`workspace:${workspaceId}`).emit("presence:update", {
      workspaceId,
      onlineUserIds: Array.from(userMap!.keys()),
    });
  }
}

/**
 * Remove a user's live sockets from a specific channel room.
 */
export async function evictUserFromChannel(channelId: string, userId: string) {
  if (!ioInstance) return;
  const sockets = await ioInstance.in(`user:${userId}`).fetchSockets();
  for (const s of sockets) {
    s.leave(`channel:${channelId}`);
  }
}

export function initRealtime(server: http.Server): SocketServer {
  const io = new SocketServer(server, {
    cors: {
      origin: allowedOrigins,
      credentials: true,
    },
  });

  io.use((socket, next) => {
    const token =
      typeof socket.handshake.auth?.token === "string"
        ? socket.handshake.auth.token
        : undefined;
    if (!token) {
      return next(new Error("Missing auth token"));
    }
    try {
      const payload = verifyAccessToken(token);
      socket.data.userId = payload.sub;
      socket.data.userName = payload.name;
      return next();
    } catch {
      return next(new Error("Invalid or expired token"));
    }
  });

  io.on("connection", async (socket) => {
    const userId = socket.data.userId as string;
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, name: true, avatarColor: true },
    });
    if (!user) {
      socket.disconnect();
      return;
    }

    socket.join(`user:${userId}`);
    if (!globalOnline.has(userId)) globalOnline.set(userId, new Set());
    globalOnline.get(userId)!.add(socket.id);

    // Stamp pending offline DirectMessages as delivered right when recipient comes online
    try {
      const undelivered = await prisma.directMessage.findMany({
        where: { recipientId: userId, deliveredAt: null },
        select: { senderId: true, pairKey: true },
        distinct: ["pairKey", "senderId"],
      });
      if (undelivered.length > 0) {
        const now = new Date();
        await prisma.directMessage.updateMany({
          where: { recipientId: userId, deliveredAt: null },
          data: { deliveredAt: now },
        });
        for (const row of undelivered) {
          emitToUser(row.senderId, "dm:delivered", {
            pairKey: row.pairKey,
            recipientId: userId,
            deliveredAt: now.toISOString(),
          });
        }
      }
    } catch {
      // Non-fatal delivery sync error
    }

    socket.on("workspace:join", async (workspaceId: string) => {
      if (!workspaceId) return;
      const member = await prisma.workspaceMember.findUnique({
        where: { workspaceId_userId: { workspaceId, userId } },
      });
      if (!member) return;

      socket.join(`workspace:${workspaceId}`);
      if (!workspaceOnline.has(workspaceId)) {
        workspaceOnline.set(workspaceId, new Map());
      }
      const userMap = workspaceOnline.get(workspaceId)!;
      if (!userMap.has(userId)) userMap.set(userId, new Set());
      userMap.get(userId)!.add(socket.id);

      io.to(`workspace:${workspaceId}`).emit("presence:update", {
        workspaceId,
        onlineUserIds: Array.from(userMap.keys()),
      });
    });

    socket.on("chat:join", async (channelId: string) => {
      const ch = await prisma.channel.findUnique({
        where: { id: channelId },
        select: { workspaceId: true, type: true, isPrivate: true },
      });
      if (!ch) return;
      const member = await prisma.workspaceMember.findUnique({
        where: { workspaceId_userId: { workspaceId: ch.workspaceId, userId } },
      });
      if (!member) return;
      const isAdminOrOwner = member.role === "OWNER" || member.role === "ADMIN";
      if (ch.type === "DM" || (ch.isPrivate && !isAdminOrOwner)) {
        const chMember = await prisma.channelMember.findUnique({
          where: { channelId_userId: { channelId, userId } },
        });
        if (!chMember) return;
      }
      socket.join(`channel:${channelId}`);
    });

    socket.on("chat:leave", (channelId: string) => {
      socket.leave(`channel:${channelId}`);
    });

    socket.on("chat:typing", (data: { channelId: string; isTyping: boolean }) => {
      if (!data?.channelId) return;
      if (!socket.rooms.has(`channel:${data.channelId}`)) return;
      socket.to(`channel:${data.channelId}`).emit("chat:typing", {
        channelId: data.channelId,
        userId,
        userName: user.name,
        isTyping: Boolean(data.isTyping),
      });
    });

    // ---- Meeting Room, Waiting Lobby, Host Controls & WebRTC Signaling ----
    socket.on("meeting:join", async (roomCode: string) => {
      if (!roomCode) return;
      const meeting = await prisma.meeting.findUnique({
        where: { roomCode },
        select: {
          id: true,
          workspaceId: true,
          organizerId: true,
          title: true,
          status: true,
          participants: { select: { userId: true } },
        },
      });
      if (!meeting) {
        socket.emit("meeting:denied", { roomCode, reason: "Meeting not found." });
        return;
      }
      if (meeting.status === "ENDED" || meeting.status === "CANCELLED") {
        socket.emit("meeting:ended", { roomCode });
        return;
      }
      const member = await prisma.workspaceMember.findUnique({
        where: { workspaceId_userId: { workspaceId: meeting.workspaceId, userId } },
      });
      if (!member) {
        socket.emit("meeting:denied", {
          roomCode,
          reason: "You are not a member of this workspace.",
        });
        return;
      }

      if (!meetingHostState.has(roomCode)) {
        meetingHostState.set(roomCode, {
          organizerId: meeting.organizerId,
          locked: false,
          allowChat: true,
          allowScreenShare: true,
          allowMic: true,
        });
      }
      const state = meetingHostState.get(roomCode)!;
      const isHost = meeting.organizerId === userId;
      const isInvited = meeting.participants.some((p) => p.userId === userId);

      // Strict security: only host or invited/admitted participants enter directly.
      if (!isHost && !isInvited) {
        if (state.locked) {
          socket.emit("meeting:denied", {
            roomCode,
            reason: "This meeting is locked by the host.",
          });
          return;
        }
        if (!meetingWaiting.has(roomCode)) meetingWaiting.set(roomCode, new Map());
        evictUserSocketsFromRoom(io, roomCode, user.id, socket.id);
        meetingWaiting.get(roomCode)!.set(socket.id, {
          userId: user.id,
          name: user.name,
          avatarColor: user.avatarColor,
          requestedAt: new Date().toISOString(),
        });
        socket.emit("meeting:waiting", { roomCode, title: meeting.title });
        emitWaitingListToHost(io, roomCode);
        return;
      }

      const roomKey = `meeting:${roomCode}`;
      evictUserSocketsFromRoom(io, roomCode, user.id, socket.id);
      socket.join(roomKey);
      if (!meetingRooms.has(roomCode)) meetingRooms.set(roomCode, new Map());
      meetingRooms.get(roomCode)!.set(socket.id, {
        userId: user.id,
        name: user.name,
        avatarColor: user.avatarColor,
        isHost,
      });

      socket.emit("meeting:admitted", { roomCode, hostState: state });
      broadcastParticipants(io, roomCode);
      if (isHost) emitWaitingListToHost(io, roomCode);
    });

    socket.on(
      "meeting:admit",
      async (data: { roomCode: string; targetSocketId?: string; admitAll?: boolean }) => {
        if (!data?.roomCode) return;
        const state = meetingHostState.get(data.roomCode);
        if (!state || state.organizerId !== userId) return;
        const waitingMap = meetingWaiting.get(data.roomCode);
        if (!waitingMap || waitingMap.size === 0) return;

        const meeting = await prisma.meeting.findUnique({
          where: { roomCode: data.roomCode },
          select: { id: true },
        });
        if (!meeting) return;

        const targets = data.admitAll
          ? Array.from(waitingMap.entries())
          : data.targetSocketId && waitingMap.has(data.targetSocketId)
          ? [[data.targetSocketId, waitingMap.get(data.targetSocketId)!] as const]
          : [];

        if (!meetingRooms.has(data.roomCode)) meetingRooms.set(data.roomCode, new Map());
        const roomMap = meetingRooms.get(data.roomCode)!;

        for (const [sid, info] of targets) {
          waitingMap.delete(sid);
          await prisma.meetingParticipant
            .upsert({
              where: { meetingId_userId: { meetingId: meeting.id, userId: info.userId } },
              update: { rsvp: "ACCEPTED" },
              create: { meetingId: meeting.id, userId: info.userId, rsvp: "ACCEPTED" },
            })
            .catch(() => {});

          const targetSocket = io.sockets.sockets.get(sid);
          if (targetSocket) {
            evictUserSocketsFromRoom(io, data.roomCode, info.userId, sid);
            targetSocket.join(`meeting:${data.roomCode}`);
            roomMap.set(sid, {
              userId: info.userId,
              name: info.name,
              avatarColor: info.avatarColor,
              isHost: false,
            });
            targetSocket.emit("meeting:admitted", {
              roomCode: data.roomCode,
              hostState: state,
            });
          }
        }
        broadcastParticipants(io, data.roomCode);
        emitWaitingListToHost(io, data.roomCode);
      }
    );

    socket.on(
      "meeting:deny",
      (data: { roomCode: string; targetSocketId: string }) => {
        if (!data?.roomCode || !data.targetSocketId) return;
        const state = meetingHostState.get(data.roomCode);
        if (!state || state.organizerId !== userId) return;
        const waitingMap = meetingWaiting.get(data.roomCode);
        if (!waitingMap?.has(data.targetSocketId)) return;
        waitingMap.delete(data.targetSocketId);
        io.to(data.targetSocketId).emit("meeting:denied", {
          roomCode: data.roomCode,
          reason: "The host declined your request to join.",
        });
        emitWaitingListToHost(io, data.roomCode);
      }
    );

    socket.on(
      "meeting:host-controls",
      (data: {
        roomCode: string;
        locked?: boolean;
        allowChat?: boolean;
        allowScreenShare?: boolean;
        allowMic?: boolean;
      }) => {
        if (!data?.roomCode) return;
        const state = meetingHostState.get(data.roomCode);
        if (!state || state.organizerId !== userId) return;
        if (typeof data.locked === "boolean") state.locked = data.locked;
        if (typeof data.allowChat === "boolean") state.allowChat = data.allowChat;
        if (typeof data.allowScreenShare === "boolean") {
          state.allowScreenShare = data.allowScreenShare;
        }
        if (typeof data.allowMic === "boolean") state.allowMic = data.allowMic;
        io.to(`meeting:${data.roomCode}`).emit("meeting:host-controls", {
          roomCode: data.roomCode,
          hostState: state,
        });
      }
    );

    socket.on("meeting:mute-all", (data: { roomCode: string }) => {
      if (!data?.roomCode) return;
      const state = meetingHostState.get(data.roomCode);
      const roomMap = meetingRooms.get(data.roomCode);
      if (!state || state.organizerId !== userId || !roomMap) return;
      for (const [sid, p] of roomMap.entries()) {
        if (p.userId !== userId) {
          io.to(sid).emit("meeting:force-mute", { roomCode: data.roomCode });
        }
      }
    });

    socket.on(
      "meeting:mute-user",
      (data: { roomCode: string; targetSocketId: string }) => {
        if (!data?.roomCode || !data.targetSocketId) return;
        const state = meetingHostState.get(data.roomCode);
        if (!state || state.organizerId !== userId) return;
        if (!meetingRooms.get(data.roomCode)?.has(data.targetSocketId)) return;
        io.to(data.targetSocketId).emit("meeting:force-mute", {
          roomCode: data.roomCode,
        });
      }
    );

    socket.on(
      "meeting:kick",
      async (data: { roomCode: string; targetSocketId: string }) => {
        if (!data?.roomCode || !data.targetSocketId) return;
        const state = meetingHostState.get(data.roomCode);
        const roomMap = meetingRooms.get(data.roomCode);
        if (!state || state.organizerId !== userId || !roomMap) return;
        const target = roomMap.get(data.targetSocketId);
        if (!target || target.userId === userId) return;

        roomMap.delete(data.targetSocketId);
        const targetSocket = io.sockets.sockets.get(data.targetSocketId);
        if (targetSocket) {
          targetSocket.leave(`meeting:${data.roomCode}`);
          targetSocket.emit("meeting:kicked", {
            roomCode: data.roomCode,
            reason: "You were removed by the host.",
          });
        }
        // Revoke invite so kicked user cannot silently rejoin without host admission
        const meeting = await prisma.meeting.findUnique({
          where: { roomCode: data.roomCode },
          select: { id: true },
        });
        if (meeting) {
          await prisma.meetingParticipant
            .deleteMany({ where: { meetingId: meeting.id, userId: target.userId } })
            .catch(() => {});
        }
        broadcastParticipants(io, data.roomCode);
      }
    );

    socket.on("meeting:leave", (roomCode: string) => {
      leaveMeetingRoom(io, socket.id, roomCode);
      socket.leave(`meeting:${roomCode}`);
    });

    socket.on("webrtc:offer", (data: { toSocketId: string; sdp: unknown; roomCode: string }) => {
      if (!data?.roomCode || !socket.rooms.has(`meeting:${data.roomCode}`)) return;
      if (!meetingRooms.get(data.roomCode)?.has(data.toSocketId)) return;
      io.to(data.toSocketId).emit("webrtc:offer", {
        fromSocketId: socket.id,
        fromUser: user,
        sdp: data.sdp,
        roomCode: data.roomCode,
      });
    });

    socket.on("webrtc:answer", (data: { toSocketId: string; sdp: unknown; roomCode: string }) => {
      if (!data?.roomCode || !socket.rooms.has(`meeting:${data.roomCode}`)) return;
      if (!meetingRooms.get(data.roomCode)?.has(data.toSocketId)) return;
      io.to(data.toSocketId).emit("webrtc:answer", {
        fromSocketId: socket.id,
        sdp: data.sdp,
        roomCode: data.roomCode,
      });
    });

    socket.on("webrtc:ice", (data: { toSocketId: string; candidate: unknown; roomCode: string }) => {
      if (!data?.roomCode || !socket.rooms.has(`meeting:${data.roomCode}`)) return;
      if (!meetingRooms.get(data.roomCode)?.has(data.toSocketId)) return;
      io.to(data.toSocketId).emit("webrtc:ice", {
        fromSocketId: socket.id,
        candidate: data.candidate,
        roomCode: data.roomCode,
      });
    });

    socket.on("meeting:notes:update", (data: { roomCode: string; notes: string }) => {
      if (!data?.roomCode || !socket.rooms.has(`meeting:${data.roomCode}`)) return;
      socket.to(`meeting:${data.roomCode}`).emit("meeting:notes:update", {
        roomCode: data.roomCode,
        notes: data.notes,
        updatedBy: user.name,
      });
    });

    socket.on("meeting:chat", (data: { roomCode: string; text: string }) => {
      if (!data?.roomCode || !socket.rooms.has(`meeting:${data.roomCode}`)) return;
      const state = meetingHostState.get(data.roomCode);
      if (state && !state.allowChat && state.organizerId !== userId) return;
      const text = typeof data.text === "string" ? data.text.trim().slice(0, 1000) : "";
      if (!text) return;
      io.to(`meeting:${data.roomCode}`).emit("meeting:chat", {
        id: `${socket.id}-${Date.now()}`,
        roomCode: data.roomCode,
        userId: user.id,
        userName: user.name,
        avatarColor: user.avatarColor,
        text,
        createdAt: new Date().toISOString(),
      });
    });

    socket.on("meeting:hand", (data: { roomCode: string; raised: boolean }) => {
      if (!data?.roomCode || !socket.rooms.has(`meeting:${data.roomCode}`)) return;
      io.to(`meeting:${data.roomCode}`).emit("meeting:hand", {
        roomCode: data.roomCode,
        socketId: socket.id,
        userId: user.id,
        raised: Boolean(data.raised),
      });
    });

    socket.on("meeting:reaction", (data: { roomCode: string; emoji: string }) => {
      if (!data?.roomCode || !socket.rooms.has(`meeting:${data.roomCode}`)) return;
      const emoji = typeof data.emoji === "string" ? data.emoji.slice(0, 8) : "";
      if (!emoji) return;
      io.to(`meeting:${data.roomCode}`).emit("meeting:reaction", {
        id: `${socket.id}-${Date.now()}`,
        roomCode: data.roomCode,
        userId: user.id,
        userName: user.name,
        emoji,
      });
    });

    socket.on(
      "meeting:media-state",
      (data: { roomCode: string; micOn: boolean; camOn: boolean; sharing?: boolean }) => {
        if (!data?.roomCode || !socket.rooms.has(`meeting:${data.roomCode}`)) return;
        const state = meetingHostState.get(data.roomCode);
        const isHost = state?.organizerId === userId;
        const micOn = state && !state.allowMic && !isHost ? false : Boolean(data.micOn);
        const sharing =
          state && !state.allowScreenShare && !isHost ? false : Boolean(data.sharing);
        io.to(`meeting:${data.roomCode}`).emit("meeting:media-state", {
          roomCode: data.roomCode,
          socketId: socket.id,
          userId: user.id,
          micOn,
          camOn: Boolean(data.camOn),
          sharing,
        });
      }
    );

    socket.on("disconnect", () => {
      const gSet = globalOnline.get(userId);
      if (gSet) {
        gSet.delete(socket.id);
        if (gSet.size === 0) globalOnline.delete(userId);
      }
      for (const [wsId, userMap] of workspaceOnline.entries()) {
        const sockets = userMap.get(userId);
        if (sockets) {
          sockets.delete(socket.id);
          if (sockets.size === 0) userMap.delete(userId);
          io.to(`workspace:${wsId}`).emit("presence:update", {
            workspaceId: wsId,
            onlineUserIds: Array.from(userMap.keys()),
          });
        }
      }
      for (const roomCode of new Set([
        ...meetingRooms.keys(),
        ...meetingWaiting.keys(),
      ])) {
        leaveMeetingRoom(io, socket.id, roomCode);
      }
    });
  });

  ioInstance = io;
  return io;
}

function leaveMeetingRoom(io: SocketServer, socketId: string, roomCode: string) {
  const waitingMap = meetingWaiting.get(roomCode);
  if (waitingMap?.has(socketId)) {
    waitingMap.delete(socketId);
    emitWaitingListToHost(io, roomCode);
    if (waitingMap.size === 0) meetingWaiting.delete(roomCode);
  }
  const participants = meetingRooms.get(roomCode);
  if (!participants?.has(socketId)) return;
  participants.delete(socketId);
  broadcastParticipants(io, roomCode);
  if (participants.size === 0 && (meetingWaiting.get(roomCode)?.size ?? 0) === 0) {
    meetingRooms.delete(roomCode);
    meetingHostState.delete(roomCode);
  }
}
