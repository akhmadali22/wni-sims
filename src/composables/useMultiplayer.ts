import { computed, getCurrentScope, nextTick, onScopeDispose, ref } from "vue";
import type { Socket } from "socket.io-client";
import {
  buildMovementPath,
  createPawnMovementAnimation,
  DEFAULT_HOP_DURATION_MS,
  type PawnMovementAnimation,
} from "../animation/pawnMovement";
import { board } from "../data/board";
import {
  getPropertyDefinitionForTile,
  validateBoardAndEconomyCompatibility,
} from "../engine/GameEngine";
import {
  createLanSocket,
  emitWithAck,
  getDefaultServerUrl,
  normalizeServerUrl,
  saveServerUrl,
} from "../services/socketClient";
import type { GameState, PlayerId } from "../types/game";
import type {
  ClientGameIntent,
  GameFinishedPayload,
  GameRoom,
  GameStateAckData,
  GameSyncPayload,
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

export function useMultiplayer(dicePresentationMs = 0) {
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

  // State permainan multiplayer otoritatif dari server
  const gameState = ref<GameState | null>(null);
  const myEnginePlayerId = ref<PlayerId | null>(null);
  const activeRoomPlayerId = ref<string | null>(null);
  const isGameActionPending = ref<boolean>(false);

  // State animasi loncat pion (pawn-hop) saat menerima pergerakan dadu di multiplayer
  const movementAnimation = ref<PawnMovementAnimation | null>(null);
  const isAnimatingMovement = computed(() => movementAnimation.value !== null);
  let animationRunId = 0;
  let animationTimer: ReturnType<typeof setTimeout> | null = null;
  let resolveAnimationTimer: (() => void) | null = null;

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

  const activeEnginePlayer = computed(() => {
    if (!gameState.value) return null;
    return (
      gameState.value.players[gameState.value.currentPlayerIndex] ?? null
    );
  });

  const resolvedMyEnginePlayerId = computed<PlayerId | null>(() => {
    if (myEnginePlayerId.value) return myEnginePlayerId.value;
    if (!currentRoom.value || !currentPlayerId.value || !gameState.value) {
      return null;
    }
    const playerIndex = currentRoom.value.players.findIndex(
      (p) => p.id === currentPlayerId.value,
    );
    if (playerIndex < 0) return null;
    return gameState.value.players[playerIndex]?.id ?? null;
  });

  const isMyTurn = computed(() => {
    if (!gameState.value || gameState.value.phase === "finished") return false;
    if (activeRoomPlayerId.value && currentPlayerId.value) {
      return activeRoomPlayerId.value === currentPlayerId.value;
    }
    const active = activeEnginePlayer.value;
    const myId = resolvedMyEnginePlayerId.value;
    return Boolean(active && myId && active.id === myId);
  });

  const pendingPropertyOffer = computed(() => {
    const decision = gameState.value?.pendingDecision;
    if (!decision || decision.kind !== "buy_property" || !decision.propertyId) {
      return null;
    }
    const actor = gameState.value?.players.find(
      (player) => player.id === decision.actorId,
    );
    const property =
      decision.tileIndex !== undefined
        ? getPropertyDefinitionForTile(decision.tileIndex)
        : null;
    if (!actor || !property) {
      return null;
    }
    const myId = resolvedMyEnginePlayerId.value;
    return {
      decision,
      actor,
      property,
      isActorMe: Boolean(myId && decision.actorId === myId),
    };
  });

  function prefersReducedMotion(): boolean {
    return (
      typeof window !== "undefined" &&
      Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches)
    );
  }

  function delayAnimation(duration: number): Promise<void> {
    return new Promise<void>((resolve) => {
      resolveAnimationTimer = resolve;
      animationTimer = setTimeout(() => {
        animationTimer = null;
        resolveAnimationTimer = null;
        resolve();
      }, duration);
    });
  }

  function cancelMovementAnimation(): void {
    animationRunId += 1;
    if (animationTimer) {
      clearTimeout(animationTimer);
      animationTimer = null;
    }
    resolveAnimationTimer?.();
    resolveAnimationTimer = null;
    movementAnimation.value = null;
  }

  async function runMultiplayerPawnHop(
    moverId: PlayerId,
    startPosition: number,
    steps: number,
  ): Promise<void> {
    cancelMovementAnimation();
    if (steps <= 0 || prefersReducedMotion()) {
      return;
    }

    const path = buildMovementPath(startPosition, steps, board.length);
    const runId = ++animationRunId;
    movementAnimation.value = createPawnMovementAnimation(
      moverId,
      path,
      DEFAULT_HOP_DURATION_MS,
    );

    try {
      await nextTick();
      if (dicePresentationMs > 0) await delayAnimation(dicePresentationMs);
      for (let step = 1; step < path.length; step += 1) {
        if (runId !== animationRunId || !movementAnimation.value) {
          return;
        }
        movementAnimation.value = {
          ...movementAnimation.value,
          currentTile: path[step],
          currentStep: step,
          isFinalHop: step === path.length - 1,
        };
        await delayAnimation(DEFAULT_HOP_DURATION_MS);
      }
    } finally {
      if (runId === animationRunId) {
        movementAnimation.value = null;
      }
    }
  }

  function applyIncomingGameState(
    nextState: GameState,
    nextActiveRoomPlayerId?: string | null,
  ): void {
    try {
      validateBoardAndEconomyCompatibility(nextState);
    } catch (err) {
      actionError.value =
        err instanceof Error ? err.message : "Versi papan atau ekonomi tidak kompatibel.";
      return;
    }
    const prevState = gameState.value;
    if (prevState && nextState.revision < prevState.revision) return;
    if (nextActiveRoomPlayerId !== undefined) {
      activeRoomPlayerId.value = nextActiveRoomPlayerId;
    }
    if (prevState && nextState.revision === prevState.revision) return;
    gameState.value = nextState;

    // Deteksi apakah pemain aktif baru saja melempar dadu & berpindah posisi
    if (
      prevState &&
      nextState.revision > prevState.revision &&
      nextState.dice !== null &&
      prevState.phase === "awaiting_roll" &&
      nextState.phase !== "awaiting_roll"
    ) {
      const mover = prevState.players[prevState.currentPlayerIndex];
      const updatedMover = mover
        ? nextState.players.find((p) => p.id === mover.id)
        : null;
      const steps = nextState.dice[0] + nextState.dice[1];
      const expectedTarget = mover
        ? (mover.position + steps) % board.length
        : -1;

      if (
        mover &&
        updatedMover &&
        steps > 0 &&
        updatedMover.position === expectedTarget
      ) {
        void runMultiplayerPawnHop(mover.id, mover.position, steps);
        return;
      }
    }

    // Hentikan animasi yang masih berjalan jika fase turn sudah berubah ke aksi berikutnya
    if (
      prevState &&
      nextState.revision > prevState.revision &&
      (nextState.currentPlayerIndex !== prevState.currentPlayerIndex ||
        nextState.phase === "awaiting_roll" ||
        nextState.phase === "finished")
    ) {
      cancelMovementAnimation();
    }
  }

  function clearGameState() {
    cancelMovementAnimation();
    gameState.value = null;
    myEnginePlayerId.value = null;
    activeRoomPlayerId.value = null;
    isGameActionPending.value = false;
  }

  async function syncGameStateFromServer(): Promise<void> {
    if (!socket?.connected) return;
    const res = await emitWithAck<undefined, GameStateAckData>(
      socket,
      "game:state",
    );
    if (res.ok) {
      applyIncomingGameState(res.data.state, res.data.activeRoomPlayerId);
      myEnginePlayerId.value = res.data.enginePlayerId;
    }
  }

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
      cancelMovementAnimation();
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
        if (
          (room.status === "playing" || room.status === "finished") &&
          !gameState.value
        ) {
          void syncGameStateFromServer();
        }
      }
    });

    activeSocket.on("game:state", (payload: GameSyncPayload) => {
      if (currentRoom.value && payload.roomId !== currentRoom.value.id) {
        return;
      }
      applyIncomingGameState(payload.state, payload.activeRoomPlayerId);
      if (!myEnginePlayerId.value) {
        void syncGameStateFromServer();
      }
    });

    activeSocket.on("game:finished", (payload: GameFinishedPayload) => {
      if (currentRoom.value && payload.roomId !== currentRoom.value.id) {
        return;
      }
      cancelMovementAnimation();
      gameState.value = payload.state;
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
      if (
        res.data.room.status === "playing" ||
        res.data.room.status === "finished"
      ) {
        await syncGameStateFromServer();
      }
    } else {
      writeStoredSession(null);
      clearGameState();
    }
  }

  async function connectToServer(rawUrl?: string): Promise<boolean> {
    let targetUrl: string;
    try {
      targetUrl = normalizeServerUrl(rawUrl ?? serverUrl.value);
    } catch {
      connectionError.value =
        "Alamat server tidak valid. Contoh: 192.168.1.31:3001";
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
    clearGameState();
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
    avatarId?: string;
  }): Promise<boolean> {
    actionError.value = "";
    isSubmitting.value = true;
    try {
      const ok = await ensureConnected();
      if (!ok || !socket) return false;

      const res = await emitWithAck<
        { playerName: string; roomName: string; maxPlayers: number; avatarId?: string },
        RoomSessionData
      >(socket, "room:create", input);

      if (!res.ok) {
        actionError.value = res.error.message;
        return false;
      }

      clearGameState();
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
    avatarId?: string;
  }): Promise<boolean> {
    actionError.value = "";
    isSubmitting.value = true;
    try {
      const ok = await ensureConnected();
      if (!ok || !socket) return false;

      const res = await emitWithAck<
        { code: string; playerName: string; avatarId?: string },
        RoomSessionData & { reconnected: boolean }
      >(socket, "room:join", input);

      if (!res.ok) {
        actionError.value = res.error.message;
        return false;
      }

      clearGameState();
      currentRoom.value = res.data.room;
      currentPlayerId.value = res.data.playerId;
      sessionToken.value = res.data.sessionToken;
      writeStoredSession({
        serverUrl: serverUrl.value,
        roomCode: res.data.room.code,
        playerName: input.playerName.trim(),
        sessionToken: res.data.sessionToken,
      });
      if (
        res.data.room.status === "playing" ||
        res.data.room.status === "finished"
      ) {
        await syncGameStateFromServer();
      }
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
      clearGameState();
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
      clearGameState();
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
      await syncGameStateFromServer();
      return true;
    } finally {
      isSubmitting.value = false;
    }
  }

  async function sendGameAction(intent: ClientGameIntent): Promise<boolean> {
    actionError.value = "";
    if (!socket?.connected) {
      actionError.value = "Koneksi ke server terputus.";
      return false;
    }
    if (isGameActionPending.value) {
      return false;
    }

    isGameActionPending.value = true;
    try {
      const res = await emitWithAck<ClientGameIntent, { state: GameState }>(
        socket,
        "game:action",
        intent,
      );
      if (!res.ok) {
        actionError.value = res.error.message;
        return false;
      }
      applyIncomingGameState(res.data.state);
      return true;
    } finally {
      isGameActionPending.value = false;
    }
  }

  function throwMultiplayerDice() {
    return sendGameAction({ type: "ROLL_DICE" });
  }

  function buyMultiplayerProperty() {
    const offer = pendingPropertyOffer.value;
    if (!offer) return Promise.resolve(false);
    return sendGameAction({
      type: "BUY_PROPERTY",
      propertyId: offer.property.id,
    });
  }

  function skipMultiplayerProperty() {
    const offer = pendingPropertyOffer.value;
    if (!offer) return Promise.resolve(false);
    return sendGameAction({
      type: "SKIP_PROPERTY",
      propertyId: offer.property.id,
    });
  }

  function finishMultiplayerTurn() {
    return sendGameAction({ type: "END_TURN" });
  }

  function finishMultiplayerPrisonTurn() {
    return sendGameAction({ type: "END_PRISON_TURN" });
  }

  function buildMultiplayerHouse(propertyId: string) {
    return sendGameAction({ type: "BUILD_HOUSE", propertyId });
  }

  function finishMultiplayerHousing() {
    return sendGameAction({ type: "FINISH_HOUSING" });
  }

  function useMultiplayerToll(destination: number) {
    return sendGameAction({ type: "USE_TOLL", destination });
  }

  function skipMultiplayerToll() {
    return sendGameAction({ type: "SKIP_TOLL" });
  }

  function useMultiplayerProtectionItem(cardId: string) {
    return sendGameAction({ type: "USE_PROTECTION_ITEM", cardId });
  }

  function skipMultiplayerProtectionItem() {
    return sendGameAction({ type: "SKIP_PROTECTION_ITEM" });
  }

  function liquidateMultiplayerAsset(propertyId: string, mode: "house" | "property") {
    return sendGameAction({ type: "LIQUIDATE_ASSET", propertyId, mode });
  }

  function declareMultiplayerBankruptcy() {
    return sendGameAction({ type: "DECLARE_BANKRUPTCY" });
  }

  function payMultiplayerPrisonBail() {
    return sendGameAction({ type: "PAY_PRISON_BAIL" });
  }

  function rollMultiplayerPrisonEscape() {
    return sendGameAction({ type: "ROLL_PRISON_ESCAPE" });
  }

  function drawMultiplayerCard() {
    return sendGameAction({ type: "DRAW_CARD" });
  }

  function rollMultiplayerDisasterDie() {
    return sendGameAction({ type: "ROLL_DISASTER_DIE" });
  }

  function rollMultiplayerDestinyDie() {
    return sendGameAction({ type: "ROLL_DESTINY_DIE" });
  }

  function useMultiplayerShortcutTicket(destination: number) {
    return sendGameAction({ type: "USE_SHORTCUT_TICKET", destination });
  }

  function skipMultiplayerShortcutTicket() {
    return sendGameAction({ type: "SKIP_SHORTCUT_TICKET" });
  }

  function useMultiplayerPungliExemption() {
    return sendGameAction({ type: "USE_PUNGLI_EXEMPTION" });
  }

  function skipMultiplayerPungliExemption() {
    return sendGameAction({ type: "SKIP_PUNGLI_EXEMPTION" });
  }

  function useMultiplayerJailEscapeCard() {
    return sendGameAction({ type: "USE_JAIL_ESCAPE_CARD" });
  }

  function getSocket(): Socket | null {
    return socket;
  }

  if (getCurrentScope()) {
    onScopeDispose(() => {
      cancelMovementAnimation();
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
    gameState,
    movementAnimation,
    isAnimatingMovement,
    myEnginePlayerId: resolvedMyEnginePlayerId,
    activeEnginePlayer,
    isMyTurn,
    isGameActionPending,
    pendingPropertyOffer,
    connectToServer,
    disconnectFromServer,
    refreshRooms,
    createRoom,
    joinRoom,
    leaveRoom,
    setReady,
    startRoom,
    syncGameStateFromServer,
    sendGameAction,
    throwMultiplayerDice,
    buyMultiplayerProperty,
    skipMultiplayerProperty,
    finishMultiplayerTurn,
    finishMultiplayerPrisonTurn,
    buildMultiplayerHouse,
    finishMultiplayerHousing,
    useMultiplayerToll,
    skipMultiplayerToll,
    useMultiplayerProtectionItem,
    skipMultiplayerProtectionItem,
    liquidateMultiplayerAsset,
    declareMultiplayerBankruptcy,
    payMultiplayerPrisonBail,
    rollMultiplayerPrisonEscape,
    drawMultiplayerCard,
    rollMultiplayerDisasterDie,
    rollMultiplayerDestinyDie,
    useMultiplayerShortcutTicket,
    skipMultiplayerShortcutTicket,
    useMultiplayerPungliExemption,
    skipMultiplayerPungliExemption,
    useMultiplayerJailEscapeCard,
    getSocket,
  };
}
