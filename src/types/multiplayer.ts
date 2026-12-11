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
