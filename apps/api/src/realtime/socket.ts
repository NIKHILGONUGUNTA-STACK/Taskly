import type http from "http";
import { Server as SocketServer } from "socket.io";
import { allowedOrigins } from "../config/env.js";
import { prisma } from "../config/prisma.js";
import { verifyAccessToken } from "../core/jwt.js";

let ioInstance: SocketServer | null = null;

// Track online users per workspace: workspaceId -> Set<userId>
const workspaceOnline = new Map<string, Map<string, Set<string>>>();
// Track meeting room participants: roomCode -> Map<socketId, { userId, name, avatarColor }>
const meetingRooms = new Map<string, Map<string, { userId: string; name: string; avatarColor: string }>>();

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

    // ---- Meeting Room & WebRTC Signaling ----
    socket.on("meeting:join", async (roomCode: string) => {
      if (!roomCode) return;
      const meeting = await prisma.meeting.findUnique({
        where: { roomCode },
        select: { workspaceId: true },
      });
      if (!meeting) return;
      const member = await prisma.workspaceMember.findUnique({
        where: { workspaceId_userId: { workspaceId: meeting.workspaceId, userId } },
      });
      if (!member) return;

      const roomKey = `meeting:${roomCode}`;
      socket.join(roomKey);
      if (!meetingRooms.has(roomCode)) {
        meetingRooms.set(roomCode, new Map());
      }
      const participants = meetingRooms.get(roomCode)!;
      participants.set(socket.id, {
        userId: user.id,
        name: user.name,
        avatarColor: user.avatarColor,
      });

      const list = Array.from(participants.entries()).map(([socketId, info]) => ({
        socketId,
        ...info,
      }));
      io.to(roomKey).emit("meeting:participants", { roomCode, participants: list });
    });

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

    socket.on("disconnect", () => {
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
      for (const roomCode of meetingRooms.keys()) {
        leaveMeetingRoom(io, socket.id, roomCode);
      }
    });
  });

  ioInstance = io;
  return io;
}

function leaveMeetingRoom(io: SocketServer, socketId: string, roomCode: string) {
  const participants = meetingRooms.get(roomCode);
  if (!participants?.has(socketId)) return;
  participants.delete(socketId);
  const list = Array.from(participants.entries()).map(([id, info]) => ({
    socketId: id,
    ...info,
  }));
  io.to(`meeting:${roomCode}`).emit("meeting:participants", {
    roomCode,
    participants: list,
  });
  if (participants.size === 0) meetingRooms.delete(roomCode);
}
