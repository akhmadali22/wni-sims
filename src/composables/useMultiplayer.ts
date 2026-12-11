import { computed, onScopeDispose, getCurrentScope, ref } from "vue";
import type { Socket } from "socket.io-client";
import {
  createLanSocket,
  emitWithAck,
  getDefaultServerUrl,
  normalizeServerUrl,
  saveServerUrl,
} from "../services/socketClient";
import type {
  GameRoom,
  RoomSessionData,
  RoomSummary,
} from "../types/multiplayer";

export type ConnectionStatus = "disconnected" | "connecting" | "connected";

const SESSION_STORAGE_KEY = "wni_sims_lan_session";

interface StoredSession {
  serverUrl: string;
  roomCode: string;
  playerName: string;
  sessionToken: string;
}

function readStoredSession(): StoredSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as StoredSession;
  } catch {
    return null;
  }
}

function writeStoredSession(session: StoredSession | null): void {
  if (typeof window === "undefined") return;
  if (!session) {
    window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
    return;
  }
  window.sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
}

export function useMultiplayer() {
  const stored = readStoredSession();
  const serverUrl = ref<string>(stored?.serverUrl ?? getDefaultServerUrl());
  const connectionStatus = ref<ConnectionStatus>("disconnected");
  const connectionError = ref<string>("");
  const actionError = ref<string>("");
  const isSubmitting = ref<boolean>(false);

  const availableRooms = ref<RoomSummary[]>([]);
  const currentRoom = ref<GameRoom | null>(null);
  const currentPlayerId = ref<string | null>(null);
  const sessionToken = ref<string | null>(stored?.sessionToken ?? null);

  let socket: Socket | null = null;

  const currentPlayer = computed(() => {
    if (!currentRoom.value || !currentPlayerId.value) return null;
    return (
      currentRoom.value.players.find((p) => p.id === currentPlayerId.value) ??
      null
    );
  });

  const isHost = computed(() => Boolean(currentPlayer.value?.isHost));

  const canStartGame = computed(() => {
    const room = currentRoom.value;
    if (!room || !isHost.value || room.status !== "waiting") return false;
    if (room.players.length < 2) return false;
    if (!room.players.every((p) => p.connected)) return false;
    return room.players.filter((p) => !p.isHost).every((p) => p.ready);
  });

  const startDisabledReason = computed(() => {
    const room = currentRoom.value;
    if (!room) return "";
    if (room.players.length < 2) {
      return "Minimal 2 pemain diperlukan untuk memulai permainan.";
    }
    if (!room.players.every((p) => p.connected)) {
      return "Menunggu seluruh pemain terhubung.";
    }
    const unreadyPlayers = room.players.filter((p) => !p.isHost && !p.ready);
    if (unreadyPlayers.length > 0) {
      return `Menunggu pemain Ready (${unreadyPlayers.map((p) => p.name).join(", ")}).`;
    }
    return "";
  });

  function bindSocketListeners(activeSocket: Socket) {
    activeSocket.on("connect", () => {
      connectionStatus.value = "connected";
      connectionError.value = "";
      void refreshRooms();

      // Coba pulihkan sesi jika sebelumnya berada di dalam room
      const savedSession = readStoredSession();
      if (savedSession && !currentRoom.value) {
        void attemptSessionRestore(savedSession);
      } else if (currentRoom.value && sessionToken.value && currentPlayer.value) {
        void attemptSessionRestore({
          serverUrl: serverUrl.value,
          roomCode: currentRoom.value.code,
          playerName: currentPlayer.value.name,
          sessionToken: sessionToken.value,
        });
      }
    });

    activeSocket.on("disconnect", () => {
      connectionStatus.value = "disconnected";
    });

    activeSocket.on("connect_error", (err: Error) => {
      connectionStatus.value = "disconnected";
      connectionError.value = `Gagal terhubung ke server LAN (${serverUrl.value}): ${err.message}`;
    });

    activeSocket.on("room:list", (rooms: RoomSummary[]) => {
      availableRooms.value = rooms;
    });

    activeSocket.on("room:updated", (room: GameRoom) => {
      if (currentRoom.value?.id === room.id) {
        currentRoom.value = room;
      }
    });
  }

  async function attemptSessionRestore(saved: StoredSession): Promise<void> {
    if (!socket?.connected) return;
    const res = await emitWithAck<
      { code: string; playerName: string; sessionToken: string },
      RoomSessionData & { reconnected: boolean }
    >(socket, "room:join", {
      code: saved.roomCode,
      playerName: saved.playerName,
      sessionToken: saved.sessionToken,
    });

    if (res.ok) {
      currentRoom.value = res.data.room;
      currentPlayerId.value = res.data.playerId;
      sessionToken.value = res.data.sessionToken;
    } else {
      writeStoredSession(null);
    }
  }

  async function connectToServer(rawUrl?: string): Promise<boolean> {
    let targetUrl: string;
    try {
      targetUrl = normalizeServerUrl(rawUrl ?? serverUrl.value);
    } catch {
      connectionError.value = "Alamat server tidak valid. Contoh: 192.168.1.31:3001";
      return false;
    }

    serverUrl.value = targetUrl;
    saveServerUrl(targetUrl);
    connectionError.value = "";
    actionError.value = "";

    if (socket) {
      if (socket.connected) {
        await refreshRooms();
        return true;
      }
      socket.removeAllListeners();
      socket.disconnect();
      socket = null;
    }

    connectionStatus.value = "connecting";
    const newSocket = createLanSocket(targetUrl);
    socket = newSocket;
    bindSocketListeners(newSocket);

    return new Promise((resolve) => {
      const onConnect = () => {
        newSocket.off("connect_error", onError);
        resolve(true);
      };
      const onError = () => {
        newSocket.off("connect", onConnect);
        resolve(false);
      };
      newSocket.once("connect", onConnect);
      newSocket.once("connect_error", onError);
      newSocket.connect();
    });
  }

  function disconnectFromServer(): void {
    if (socket) {
      socket.removeAllListeners();
      socket.disconnect();
      socket = null;
    }
    connectionStatus.value = "disconnected";
    currentRoom.value = null;
    currentPlayerId.value = null;
    sessionToken.value = null;
    availableRooms.value = [];
    writeStoredSession(null);
  }

  async function ensureConnected(): Promise<boolean> {
    if (socket?.connected) return true;
    return connectToServer(serverUrl.value);
  }

  async function refreshRooms(): Promise<void> {
    if (!socket?.connected) return;
    const res = await emitWithAck<undefined, RoomSummary[]>(
      socket,
      "room:list",
    );
    if (res.ok) {
      availableRooms.value = res.data;
    }
  }

  async function createRoom(input: {
    playerName: string;
    roomName: string;
    maxPlayers: number;
  }): Promise<boolean> {
    actionError.value = "";
    isSubmitting.value = true;
    try {
      const ok = await ensureConnected();
      if (!ok || !socket) return false;

      const res = await emitWithAck<
        { playerName: string; roomName: string; maxPlayers: number },
        RoomSessionData
      >(socket, "room:create", input);

      if (!res.ok) {
        actionError.value = res.error.message;
        return false;
      }

      currentRoom.value = res.data.room;
      currentPlayerId.value = res.data.playerId;
      sessionToken.value = res.data.sessionToken;
      writeStoredSession({
        serverUrl: serverUrl.value,
        roomCode: res.data.room.code,
        playerName: input.playerName.trim(),
        sessionToken: res.data.sessionToken,
      });
      return true;
    } finally {
      isSubmitting.value = false;
    }
  }

  async function joinRoom(input: {
    code: string;
    playerName: string;
  }): Promise<boolean> {
    actionError.value = "";
    isSubmitting.value = true;
    try {
      const ok = await ensureConnected();
      if (!ok || !socket) return false;

      const res = await emitWithAck<
        { code: string; playerName: string },
        RoomSessionData & { reconnected: boolean }
      >(socket, "room:join", input);

      if (!res.ok) {
        actionError.value = res.error.message;
        return false;
      }

      currentRoom.value = res.data.room;
      currentPlayerId.value = res.data.playerId;
      sessionToken.value = res.data.sessionToken;
      writeStoredSession({
        serverUrl: serverUrl.value,
        roomCode: res.data.room.code,
        playerName: input.playerName.trim(),
        sessionToken: res.data.sessionToken,
      });
      return true;
    } finally {
      isSubmitting.value = false;
    }
  }

  async function leaveRoom(): Promise<boolean> {
    actionError.value = "";
    if (!socket?.connected) {
      currentRoom.value = null;
      currentPlayerId.value = null;
      sessionToken.value = null;
      writeStoredSession(null);
      return true;
    }

    isSubmitting.value = true;
    try {
      const res = await emitWithAck<undefined, { left: true }>(
        socket,
        "room:leave",
      );
      if (!res.ok && res.error.code !== "NOT_IN_ROOM") {
        actionError.value = res.error.message;
        return false;
      }

      currentRoom.value = null;
      currentPlayerId.value = null;
      sessionToken.value = null;
      writeStoredSession(null);
      await refreshRooms();
      return true;
    } finally {
      isSubmitting.value = false;
    }
  }

  async function setReady(ready: boolean): Promise<boolean> {
    actionError.value = "";
    if (!socket?.connected) {
      actionError.value = "Koneksi ke server terputus.";
      return false;
    }

    const res = await emitWithAck<{ ready: boolean }, { ready: boolean }>(
      socket,
      "room:ready",
      { ready },
    );
    if (!res.ok) {
      actionError.value = res.error.message;
      return false;
    }
    return true;
  }

  async function startRoom(): Promise<boolean> {
    actionError.value = "";
    if (!socket?.connected) {
      actionError.value = "Koneksi ke server terputus.";
      return false;
    }

    isSubmitting.value = true;
    try {
      const res = await emitWithAck<undefined, { started: true }>(
        socket,
        "room:start",
      );
      if (!res.ok) {
        actionError.value = res.error.message;
        return false;
      }
      return true;
    } finally {
      isSubmitting.value = false;
    }
  }

  function getSocket(): Socket | null {
    return socket;
  }

  if (getCurrentScope()) {
    onScopeDispose(() => {
      if (socket) {
        socket.removeAllListeners();
        socket.disconnect();
        socket = null;
      }
    });
  }

  return {
    serverUrl,
    connectionStatus,
    connectionError,
    actionError,
    isSubmitting,
    availableRooms,
    currentRoom,
    currentPlayerId,
    currentPlayer,
    isHost,
    canStartGame,
    startDisabledReason,
    connectToServer,
    disconnectFromServer,
    refreshRooms,
    createRoom,
    joinRoom,
    leaveRoom,
    setReady,
    startRoom,
    getSocket,
  };
}
