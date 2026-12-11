import { afterEach, describe, expect, it } from "vitest";
import { io as createClient, type Socket } from "socket.io-client";
import { createAppServer, type CreatedAppServer } from "../index.js";
import type {
  AckResponse,
  PublicGameRoom,
  RoomSessionData,
  RoomSummary,
} from "../types/room.js";

describe("Room Socket.IO Multi-Client", () => {
  let server: CreatedAppServer | null = null;
  const sockets: Socket[] = [];

  async function setupServer(): Promise<string> {
    server = createAppServer({ port: 0, host: "localhost" });
    const info = await server.listen();
    return `http://localhost:${info.port}`;
  }

  function connectClient(url: string): Promise<Socket> {
    return new Promise((resolve, reject) => {
      const socket = createClient(url, {
        transports: ["websocket"],
        reconnection: false,
      });
      sockets.push(socket);
      socket.once("connect", () => resolve(socket));
      socket.once("connect_error", reject);
    });
  }

  function emitAck<TReq, TRes>(
    socket: Socket,
    event: string,
    payload?: TReq,
  ): Promise<AckResponse<TRes>> {
    return new Promise((resolve) => {
      if (payload === undefined) {
        socket.emit(event, (res: AckResponse<TRes>) => resolve(res));
      } else {
        socket.emit(event, payload, (res: AckResponse<TRes>) => resolve(res));
      }
    });
  }

  afterEach(async () => {
    for (const s of sockets.splice(0)) {
      if (s.connected) {
        s.disconnect();
      }
    }
    if (server) {
      await server.close();
      server = null;
    }
  });

  it("mengizinkan create room, list room, join room, ready, dan start game oleh host", async () => {
    const url = await setupServer();
    const host = await connectClient(url);
    const guest = await connectClient(url);

    const createRes = await emitAck<
      { playerName: string; roomName: string; maxPlayers: number },
      RoomSessionData
    >(host, "room:create", {
      playerName: "Andi",
      roomName: "Meja Nusantara",
      maxPlayers: 3,
    });

    expect(createRes.ok).toBe(true);
    if (!createRes.ok) return;
    const roomCode = createRes.data.room.code;
    expect(roomCode).toHaveLength(6);
    expect(createRes.data.room.players).toHaveLength(1);
    expect(createRes.data.room.players[0].isHost).toBe(true);

    const listRes = await emitAck<undefined, RoomSummary[]>(guest, "room:list");
    expect(listRes.ok).toBe(true);
    if (listRes.ok) {
      expect(listRes.data).toHaveLength(1);
      expect(listRes.data[0].code).toBe(roomCode);
    }

    const joinRes = await emitAck<
      { code: string; playerName: string },
      RoomSessionData & { reconnected: boolean }
    >(guest, "room:join", {
      code: roomCode,
      playerName: "Budi",
    });

    expect(joinRes.ok).toBe(true);
    if (!joinRes.ok) return;
    expect(joinRes.data.reconnected).toBe(false);
    expect(joinRes.data.room.players).toHaveLength(2);

    const prematureStart = await emitAck<undefined, { started: true }>(
      host,
      "room:start",
    );
    expect(prematureStart.ok).toBe(false);

    const guestStart = await emitAck<undefined, { started: true }>(
      guest,
      "room:start",
    );
    expect(guestStart.ok).toBe(false);

    const readyRes = await emitAck<{ ready: boolean }, { ready: boolean }>(
      guest,
      "room:ready",
      { ready: true },
    );
    expect(readyRes.ok).toBe(true);

    const startRes = await emitAck<undefined, { started: true }>(
      host,
      "room:start",
    );
    expect(startRes.ok).toBe(true);

    const latecomer = await connectClient(url);
    const lateJoin = await emitAck<
      { code: string; playerName: string },
      RoomSessionData
    >(latecomer, "room:join", {
      code: roomCode,
      playerName: "Citra",
    });
    expect(lateJoin.ok).toBe(false);
    if (!lateJoin.ok) {
      expect(lateJoin.error.code).toBe("ROOM_ALREADY_STARTED");
    }
  });

  it("menangani disconnect dan reconnect saat permainan berlangsung", async () => {
    const url = await setupServer();
    const host = await connectClient(url);
    const guest = await connectClient(url);

    const createRes = await emitAck<
      { playerName: string; roomName: string },
      RoomSessionData
    >(host, "room:create", {
      playerName: "Andi",
      roomName: "Room Reconnect",
    });
    expect(createRes.ok).toBe(true);
    if (!createRes.ok) return;
    const code = createRes.data.room.code;

    const joinRes = await emitAck<
      { code: string; playerName: string },
      RoomSessionData & { reconnected: boolean }
    >(guest, "room:join", {
      code,
      playerName: "Budi",
    });
    expect(joinRes.ok).toBe(true);
    if (!joinRes.ok) return;
    const guestToken = joinRes.data.sessionToken;

    await emitAck(guest, "room:ready", { ready: true });
    await emitAck(host, "room:start");

    const updatedPromise = new Promise<PublicGameRoom>((resolve) => {
      host.once("room:updated", (room: PublicGameRoom) => resolve(room));
    });

    guest.disconnect();
    const afterDisconnect = await updatedPromise;
    const disconnectedGuest = afterDisconnect.players.find(
      (p) => p.name === "Budi",
    );
    expect(disconnectedGuest?.connected).toBe(false);

    const guestReconnected = await connectClient(url);
    const reconnectRes = await emitAck<
      { code: string; playerName: string; sessionToken: string },
      RoomSessionData & { reconnected: boolean }
    >(guestReconnected, "room:join", {
      code,
      playerName: "Budi",
      sessionToken: guestToken,
    });
    expect(reconnectRes.ok).toBe(true);
    if (reconnectRes.ok) {
      expect(reconnectRes.data.reconnected).toBe(true);
      const p = reconnectRes.data.room.players.find((pl) => pl.name === "Budi");
      expect(p?.connected).toBe(true);
    }
  });

  it("menghapus room kosong saat semua pemain leave", async () => {
    const url = await setupServer();
    const host = await connectClient(url);

    const createRes = await emitAck<
      { playerName: string; roomName: string },
      RoomSessionData
    >(host, "room:create", {
      playerName: "Andi",
      roomName: "Room Sementara",
    });
    expect(createRes.ok).toBe(true);

    const leaveRes = await emitAck<undefined, { left: true }>(
      host,
      "room:leave",
    );
    expect(leaveRes.ok).toBe(true);

    const listRes = await emitAck<undefined, RoomSummary[]>(host, "room:list");
    expect(listRes.ok).toBe(true);
    if (listRes.ok) {
      expect(listRes.data).toHaveLength(0);
    }
  });
});
