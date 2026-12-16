export type RoomStatus = "waiting" | "playing" | "finished";

export interface RoomPlayer {
  id: string;
  socketId: string | null;
  sessionToken: string;
  name: string;
  avatarId?: string;
  isHost: boolean;
  connected: boolean;
  ready: boolean;
}

export interface PublicRoomPlayer {
  id: string;
  name: string;
  avatarId?: string;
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

export interface PublicGameRoom {
  id: string;
  name: string;
  code: string;
  hostId: string;
  players: PublicRoomPlayer[];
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

export interface CreateRoomPayload {
  playerName: string;
  roomName: string;
  maxPlayers?: number;
}

export interface JoinRoomPayload {
  code: string;
  playerName: string;
  sessionToken?: string;
}

export interface RoomSessionData {
  room: PublicGameRoom;
  playerId: string;
  sessionToken: string;
}

export interface ReadyPayload {
  ready: boolean;
}
