import { io, type Socket } from "socket.io-client";
import { getAccessToken, tryRefresh } from "./api";

let socket: Socket | null = null;
let refreshingToken = false;

export function connectSocket(): Socket | null {
  const token = getAccessToken();
  if (!token) return null;

  if (socket && socket.connected) return socket;

  const wsUrl =
    (import.meta.env.VITE_WS_URL || "").trim().replace(/\/+$/, "") || undefined;
  socket = io(wsUrl ?? window.location.origin, {
    auth: { token },
    transports: ["websocket", "polling"],
    withCredentials: true,
  });

  // Silently refresh expired access tokens on socket reconnect attempts
  socket.on("connect_error", async (err) => {
    const msg = (err?.message || "").toLowerCase();
    if (
      refreshingToken ||
      (!msg.includes("expired") && !msg.includes("token") && !msg.includes("invalid"))
    ) {
      return;
    }
    refreshingToken = true;
    try {
      const fresh = await tryRefresh();
      if (fresh && socket) {
        socket.auth = { token: fresh };
        socket.connect();
      }
    } finally {
      refreshingToken = false;
    }
  });

  return socket;
}

export function getSocket(): Socket | null {
  return socket;
}

export function disconnectSocket() {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
}
