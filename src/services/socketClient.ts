import { io, type Socket } from "socket.io-client";
import type { AckResponse } from "../types/multiplayer";

const SERVER_URL_STORAGE_KEY = "wni_sims_lan_server_url";

export function getDefaultServerUrl(): string {
  if (typeof window !== "undefined") {
    const saved = window.localStorage.getItem(SERVER_URL_STORAGE_KEY);
    if (saved && saved.trim()) {
      return saved.trim();
    }
    const hostname = window.location.hostname || "localhost";
    return `http://${hostname}:3001`;
  }
  return "http://localhost:3001";
}

export function normalizeServerUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return getDefaultServerUrl();
  }
  const withProtocol = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `http://${trimmed}`;
  const parsed = new URL(withProtocol);
  if (!parsed.port) {
    parsed.port = "3001";
  }
  return parsed.origin;
}

export function saveServerUrl(url: string): void {
  if (typeof window !== "undefined") {
    window.localStorage.setItem(SERVER_URL_STORAGE_KEY, url);
  }
}

export function createLanSocket(serverUrl: string): Socket {
  return io(serverUrl, {
    transports: ["websocket", "polling"],
    autoConnect: false,
    reconnection: true,
    reconnectionAttempts: 10,
    reconnectionDelay: 1000,
    timeout: 8000,
  });
}

export function emitWithAck<TReq, TRes>(
  socket: Socket,
  event: string,
  payload?: TReq,
  timeoutMs = 8000,
): Promise<AckResponse<TRes>> {
  return new Promise((resolve) => {
    if (!socket.connected) {
      resolve({
        ok: false,
        error: {
          code: "DISCONNECTED",
          message: "Tidak terhubung ke server LAN.",
        },
      });
      return;
    }

    let settled = false;
    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      resolve({
        ok: false,
        error: {
          code: "TIMEOUT",
          message: "Permintaan ke server melebihi batas waktu.",
        },
      });
    }, timeoutMs);

    const handleResponse = (response: AckResponse<TRes>) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(response);
    };

    if (payload === undefined) {
      socket.emit(event, handleResponse);
    } else {
      socket.emit(event, payload, handleResponse);
    }
  });
}
