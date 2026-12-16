import crypto from "node:crypto";
import type {
  GameRoom,
  PublicGameRoom,
  RoomPlayer,
  RoomSessionData,
  RoomSummary,
} from "../types/room.js";

export const MIN_ROOM_PLAYERS = 2;
export const MAX_ROOM_PLAYERS = 5;
const ROOM_CODE_LENGTH = 6;
const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export class RoomServiceError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "RoomServiceError";
    this.code = code;
  }
}

export class RoomService {
  private readonly roomsById = new Map<string, GameRoom>();
  private readonly roomIdByCode = new Map<string, string>();
  private readonly socketSession = new Map<
    string,
    { roomId: string; playerId: string }
  >();

  private generateUniqueCode(): string {
    for (let attempt = 0; attempt < 100; attempt += 1) {
      let code = "";
      for (let i = 0; i < ROOM_CODE_LENGTH; i += 1) {
        const index = crypto.randomInt(0, ROOM_CODE_ALPHABET.length);
        code += ROOM_CODE_ALPHABET[index];
      }
      if (!this.roomIdByCode.has(code)) {
        return code;
      }
    }
    throw new RoomServiceError(
      "CODE_GENERATION_FAILED",
      "Gagal membuat kode room unik.",
    );
  }

  private normalizeCode(code: string): string {
    return code.trim().toUpperCase();
  }

  private validatePlayerName(rawName: string): string {
    const trimmed = rawName.trim();
    if (!trimmed) {
      throw new RoomServiceError(
        "INVALID_PLAYER_NAME",
        "Nama pemain tidak boleh kosong.",
      );
    }
    if (trimmed.length > 32) {
      throw new RoomServiceError(
        "INVALID_PLAYER_NAME",
        "Nama pemain maksimal 32 karakter.",
      );
    }
    return trimmed;
  }

  private validateRoomName(rawName: string): string {
    const trimmed = rawName.trim();
    if (!trimmed) {
      throw new RoomServiceError(
        "INVALID_ROOM_NAME",
        "Nama room tidak boleh kosong.",
      );
    }
    if (trimmed.length > 48) {
      throw new RoomServiceError(
        "INVALID_ROOM_NAME",
        "Nama room maksimal 48 karakter.",
      );
    }
    return trimmed;
  }

  private validateMaxPlayers(maxPlayers?: number): number {
    const value = maxPlayers ?? MAX_ROOM_PLAYERS;
    if (
      !Number.isInteger(value) ||
      value < MIN_ROOM_PLAYERS ||
      value > MAX_ROOM_PLAYERS
    ) {
      throw new RoomServiceError(
        "INVALID_MAX_PLAYERS",
        `Jumlah maksimal pemain harus antara ${MIN_ROOM_PLAYERS} dan ${MAX_ROOM_PLAYERS}.`,
      );
    }
    return value;
  }

  toPublicRoom(room: GameRoom): PublicGameRoom {
    return {
      id: room.id,
      name: room.name,
      code: room.code,
      hostId: room.hostId,
      players: room.players.map((player) => ({
        id: player.id,
        name: player.name,
        avatarId: player.avatarId,
        isHost: player.isHost,
        connected: player.connected,
        ready: player.ready,
      })),
      maxPlayers: room.maxPlayers,
      status: room.status,
      createdAt: room.createdAt,
    };
  }

  createRoom(
    socketId: string,
    input: { playerName: string; roomName: string; maxPlayers?: number; avatarId?: string },
  ): RoomSessionData {
    this.leaveBySocket(socketId);

    const playerName = this.validatePlayerName(input.playerName);
    const roomName = this.validateRoomName(input.roomName);
    const maxPlayers = this.validateMaxPlayers(input.maxPlayers);

    const roomId = crypto.randomUUID();
    const playerId = crypto.randomUUID();
    const sessionToken = crypto.randomUUID();
    const code = this.generateUniqueCode();

    const hostPlayer: RoomPlayer = {
      id: playerId,
      socketId,
      sessionToken,
      name: playerName,
      avatarId: input.avatarId,
      isHost: true,
      connected: true,
      ready: false,
    };

    const room: GameRoom = {
      id: roomId,
      name: roomName,
      code,
      hostId: playerId,
      players: [hostPlayer],
      maxPlayers,
      status: "waiting",
      createdAt: Date.now(),
    };

    this.roomsById.set(roomId, room);
    this.roomIdByCode.set(code, roomId);
    this.socketSession.set(socketId, { roomId, playerId });

    return {
      room: this.toPublicRoom(room),
      playerId,
      sessionToken,
    };
  }

  joinRoom(
    socketId: string,
    input: { code: string; playerName: string; sessionToken?: string; avatarId?: string },
  ): {
    session: RoomSessionData;
    reconnected: boolean;
    player: RoomPlayer;
  } {
    const normalizedCode = this.normalizeCode(input.code);
    const roomId = this.roomIdByCode.get(normalizedCode);
    if (!roomId) {
      throw new RoomServiceError("ROOM_NOT_FOUND", "Room tidak ditemukan.");
    }

    const room = this.roomsById.get(roomId);
    if (!room) {
      throw new RoomServiceError("ROOM_NOT_FOUND", "Room tidak ditemukan.");
    }

    // Reconnect menggunakan sessionToken jika ada
    if (input.sessionToken) {
      const existingPlayer = room.players.find(
        (player) => player.sessionToken === input.sessionToken,
      );
      if (existingPlayer) {
        if (existingPlayer.socketId && existingPlayer.socketId !== socketId) {
          this.socketSession.delete(existingPlayer.socketId);
        }
        existingPlayer.socketId = socketId;
        existingPlayer.connected = true;
        this.socketSession.set(socketId, {
          roomId: room.id,
          playerId: existingPlayer.id,
        });

        return {
          session: {
            room: this.toPublicRoom(room),
            playerId: existingPlayer.id,
            sessionToken: existingPlayer.sessionToken,
          },
          reconnected: true,
          player: existingPlayer,
        };
      }
    }

    if (room.status !== "waiting") {
      throw new RoomServiceError(
        "ROOM_ALREADY_STARTED",
        "Permainan di room ini sudah dimulai atau selesai.",
      );
    }

    if (room.players.length >= room.maxPlayers) {
      throw new RoomServiceError("ROOM_FULL", "Room sudah penuh.");
    }

    const playerName = this.validatePlayerName(input.playerName);
    const duplicateName = room.players.some(
      (player) => player.name.toLowerCase() === playerName.toLowerCase(),
    );
    if (duplicateName) {
      throw new RoomServiceError(
        "DUPLICATE_PLAYER_NAME",
        "Nama pemain sudah digunakan di room ini.",
      );
    }

    this.leaveBySocket(socketId);

    const playerId = crypto.randomUUID();
    const sessionToken = crypto.randomUUID();
    const newPlayer: RoomPlayer = {
      id: playerId,
      socketId,
      sessionToken,
      name: playerName,
      avatarId: input.avatarId,
      isHost: false,
      connected: true,
      ready: false,
    };

    room.players.push(newPlayer);
    this.socketSession.set(socketId, { roomId: room.id, playerId });

    return {
      session: {
        room: this.toPublicRoom(room),
        playerId,
        sessionToken,
      },
      reconnected: false,
      player: newPlayer,
    };
  }

  listAvailableRooms(): RoomSummary[] {
    const summaries: RoomSummary[] = [];
    for (const room of this.roomsById.values()) {
      if (room.status !== "waiting") {
        continue;
      }
      const host = room.players.find((player) => player.id === room.hostId);
      summaries.push({
        id: room.id,
        name: room.name,
        code: room.code,
        hostName: host?.name ?? "Host",
        playerCount: room.players.length,
        maxPlayers: room.maxPlayers,
        status: room.status,
        createdAt: room.createdAt,
      });
    }
    return summaries.sort((a, b) => b.createdAt - a.createdAt);
  }

  setPlayerReady(
    socketId: string,
    ready: boolean,
  ): { room: PublicGameRoom; playerId: string } {
    const session = this.requireSession(socketId);
    const room = this.requireRoom(session.roomId);

    if (room.status !== "waiting") {
      throw new RoomServiceError(
        "INVALID_ROOM_STATE",
        "Status ready hanya dapat diubah saat menunggu di lobby.",
      );
    }

    const player = room.players.find((p) => p.id === session.playerId);
    if (!player) {
      throw new RoomServiceError("PLAYER_NOT_FOUND", "Pemain tidak ditemukan.");
    }

    player.ready = Boolean(ready);
    return {
      room: this.toPublicRoom(room),
      playerId: player.id,
    };
  }

  canStartRoom(room: GameRoom): { valid: boolean; reason?: string } {
    if (room.status !== "waiting") {
      return { valid: false, reason: "Room sudah dimulai." };
    }
    if (room.players.length < MIN_ROOM_PLAYERS) {
      return {
        valid: false,
        reason: `Minimal ${MIN_ROOM_PLAYERS} pemain diperlukan untuk memulai.`,
      };
    }
    const allConnected = room.players.every((p) => p.connected);
    if (!allConnected) {
      return {
        valid: false,
        reason: "Semua pemain harus terhubung sebelum memulai permainan.",
      };
    }
    const nonHostReady = room.players
      .filter((p) => !p.isHost)
      .every((p) => p.ready);
    if (!nonHostReady) {
      return {
        valid: false,
        reason: "Semua pemain selain host harus berstatus Ready.",
      };
    }
    return { valid: true };
  }

  startRoom(socketId: string): PublicGameRoom {
    const session = this.requireSession(socketId);
    const room = this.requireRoom(session.roomId);

    if (room.hostId !== session.playerId) {
      throw new RoomServiceError(
        "NOT_HOST",
        "Hanya host yang dapat memulai permainan.",
      );
    }

    const check = this.canStartRoom(room);
    if (!check.valid) {
      throw new RoomServiceError(
        "CANNOT_START_ROOM",
        check.reason ?? "Syarat memulai permainan belum terpenuhi.",
      );
    }

    room.status = "playing";
    return this.toPublicRoom(room);
  }

  leaveBySocket(socketId: string): {
    room: PublicGameRoom | null;
    leftPlayerId: string;
    roomDeleted: boolean;
  } | null {
    const session = this.socketSession.get(socketId);
    if (!session) {
      return null;
    }

    this.socketSession.delete(socketId);
    const room = this.roomsById.get(session.roomId);
    if (!room) {
      return null;
    }

    const playerIndex = room.players.findIndex(
      (p) => p.id === session.playerId,
    );
    if (playerIndex === -1) {
      return null;
    }

    const [removed] = room.players.splice(playerIndex, 1);

    if (room.players.length === 0) {
      this.roomsById.delete(room.id);
      this.roomIdByCode.delete(room.code);
      return {
        room: null,
        leftPlayerId: removed.id,
        roomDeleted: true,
      };
    }

    if (removed.isHost) {
      const nextHost =
        room.players.find((p) => p.connected) ?? room.players[0];
      nextHost.isHost = true;
      room.hostId = nextHost.id;
    }

    return {
      room: this.toPublicRoom(room),
      leftPlayerId: removed.id,
      roomDeleted: false,
    };
  }

  handleDisconnect(socketId: string): {
    room: PublicGameRoom | null;
    playerId: string;
    roomDeleted: boolean;
    removedFromLobby: boolean;
  } | null {
    const session = this.socketSession.get(socketId);
    if (!session) {
      return null;
    }

    const room = this.roomsById.get(session.roomId);
    if (!room) {
      this.socketSession.delete(socketId);
      return null;
    }

    // Jika permainan sedang berlangsung, pertahankan slot pemain agar bisa reconnect
    if (room.status === "playing") {
      this.socketSession.delete(socketId);
      const player = room.players.find((p) => p.id === session.playerId);
      if (!player) {
        return null;
      }
      player.socketId = null;
      player.connected = false;
      return {
        room: this.toPublicRoom(room),
        playerId: player.id,
        roomDeleted: false,
        removedFromLobby: false,
      };
    }

    // Jika masih di lobby (waiting), keluarkan pemain dan bersihkan room jika kosong
    const left = this.leaveBySocket(socketId);
    if (!left) {
      return null;
    }
    return {
      room: left.room,
      playerId: left.leftPlayerId,
      roomDeleted: left.roomDeleted,
      removedFromLobby: true,
    };
  }

  getRoomById(roomId: string): GameRoom | undefined {
    return this.roomsById.get(roomId);
  }

  getSessionBySocket(
    socketId: string,
  ): { roomId: string; playerId: string } | undefined {
    return this.socketSession.get(socketId);
  }

  getRoomCount(): number {
    return this.roomsById.size;
  }

  markRoomFinished(roomId: string): void {
    const room = this.roomsById.get(roomId);
    if (room) {
      room.status = "finished";
    }
  }

  private requireSession(socketId: string): {
    roomId: string;
    playerId: string;
  } {
    const session = this.socketSession.get(socketId);
    if (!session) {
      throw new RoomServiceError(
        "NOT_IN_ROOM",
        "Anda belum tergabung ke dalam room mana pun.",
      );
    }
    return session;
  }

  private requireRoom(roomId: string): GameRoom {
    const room = this.roomsById.get(roomId);
    if (!room) {
      throw new RoomServiceError("ROOM_NOT_FOUND", "Room tidak ditemukan.");
    }
    return room;
  }
}
