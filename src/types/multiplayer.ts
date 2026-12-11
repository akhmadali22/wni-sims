import type { GameState, PlayerId } from "./game";

export type RoomStatus = "waiting" | "playing" | "finished";

export interface RoomPlayer {
  id: string;
  name: string;
  isHost: boolean;
  connected: boolean;
  ready: boolean;
}

export interface GameRoom {
  id: string;
  name: string;
  code: string;
  hostId: string;
  players: RoomPlayer[];
  maxPlayers: number;
  status: RoomStatus;
  createdAt: number;
}

export interface RoomSummary {
  id: string;
  name: string;
  code: string;
  hostName: string;
  playerCount: number;
  maxPlayers: number;
  status: RoomStatus;
  createdAt: number;
}

export interface AckSuccess<T> {
  ok: true;
  data: T;
}

export interface AckError {
  ok: false;
  error: {
    code: string;
    message: string;
  };
}

export type AckResponse<T> = AckSuccess<T> | AckError;

export interface RoomSessionData {
  room: GameRoom;
  playerId: string;
  sessionToken: string;
}

export type ClientGameIntent =
  | { type: "ROLL_DICE" }
  | { type: "BUY_PROPERTY"; propertyId: string }
  | { type: "SKIP_PROPERTY"; propertyId: string }
  | { type: "END_TURN" }
  | { type: "END_PRISON_TURN" };

export interface GameSyncPayload {
  roomId: string;
  state: GameState;
  activeRoomPlayerId: string | null;
}

export interface GameStateAckData {
  state: GameState;
  enginePlayerId: PlayerId | null;
  activeRoomPlayerId: string | null;
}

export interface GameFinishedPayload {
  roomId: string;
  winnerId: string | null;
  endReason: string | null;
  state: GameState;
}
