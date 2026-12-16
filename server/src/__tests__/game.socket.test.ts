import { afterEach, describe, expect, it } from "vitest";
import { io as createClient, type Socket } from "socket.io-client";
import { createAppServer, type CreatedAppServer } from "../index.js";
import type { GameState } from "../../../src/types/game.js";
import type { AckResponse, RoomSessionData } from "../types/room.js";
import type { GameSyncPayload } from "../socket/game.socket.js";

describe("Game Socket.IO Authoritative Synchronization", () => {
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

  it("mensinkronkan state awal saat room:start dan menolak aksi ilegal di luar giliran", async () => {
    const url = await setupServer();
    const host = await connectClient(url);
    const guest = await connectClient(url);

    const createRes = await emitAck<
      { playerName: string; roomName: string },
      RoomSessionData
    >(host, "room:create", {
      playerName: "Andi",
      roomName: "Meja Utama",
    });
    expect(createRes.ok).toBe(true);
    if (!createRes.ok) return;

    const joinRes = await emitAck<
      { code: string; playerName: string },
      RoomSessionData & { reconnected: boolean }
    >(guest, "room:join", {
      code: createRes.data.room.code,
      playerName: "Budi",
    });
    expect(joinRes.ok).toBe(true);
    if (!joinRes.ok) return;

    await emitAck(guest, "room:ready", { ready: true });

    const hostGameStatePromise = new Promise<GameSyncPayload>((resolve) => {
      host.once("game:state", (payload: GameSyncPayload) => resolve(payload));
    });
    const guestGameStatePromise = new Promise<GameSyncPayload>((resolve) => {
      guest.once("game:state", (payload: GameSyncPayload) => resolve(payload));
    });

    const startRes = await emitAck<undefined, { started: true }>(
      host,
      "room:start",
    );
    expect(startRes.ok).toBe(true);

    const [hostInitial, guestInitial] = await Promise.all([
      hostGameStatePromise,
      guestGameStatePromise,
    ]);

    expect(hostInitial.state.players.map((p) => p.name)).toEqual([
      "Andi",
      "Budi",
    ]);
    expect(guestInitial.state.revision).toBe(hostInitial.state.revision);
    expect(hostInitial.activeRoomPlayerId).toBe(createRes.data.playerId);

    // Guest mencoba lempar dadu saat giliran Host -> harus ditolak
    const illegalRoll = await emitAck<{ type: "ROLL_DICE" }, { state: GameState }>(
      guest,
      "game:action",
      { type: "ROLL_DICE" },
    );
    expect(illegalRoll.ok).toBe(false);
    if (!illegalRoll.ok) {
      expect(illegalRoll.error.code).toBe("NOT_YOUR_TURN");
    }

    // Host lempar dadu -> state ter-broadcast ke kedua client
    const guestAfterRollPromise = new Promise<GameSyncPayload>((resolve) => {
      guest.once("game:state", (payload: GameSyncPayload) => resolve(payload));
    });

    const hostRoll = await emitAck<{ type: "ROLL_DICE" }, { state: GameState }>(
      host,
      "game:action",
      { type: "ROLL_DICE" },
    );
    expect(hostRoll.ok).toBe(true);
    if (!hostRoll.ok) return;
    expect(hostRoll.data.state.dice).not.toBeNull();
    expect(hostRoll.data.state.players[0].position).toBeGreaterThan(0);

    const guestAfterRoll = await guestAfterRollPromise;
    expect(guestAfterRoll.state.players[0].position).toBe(
      hostRoll.data.state.players[0].position,
    );
    expect(guestAfterRoll.state.dice).toEqual(hostRoll.data.state.dice);

    // Jika mendarat di properti atau keputusan tertunda lainnya, selesaikan terlebih dahulu
    let latestState = hostRoll.data.state;
    let guard = 0;
    while (latestState.pendingDecision && guard < 6) {
      guard += 1;
      const pd = latestState.pendingDecision;
      if (pd.kind === "buy_property" && pd.propertyId) {
        const skipRes = await emitAck<
          { type: "SKIP_PROPERTY"; propertyId: string },
          { state: GameState }
        >(host, "game:action", {
          type: "SKIP_PROPERTY",
          propertyId: pd.propertyId,
        });
        expect(skipRes.ok).toBe(true);
        if (skipRes.ok) latestState = skipRes.data.state;
      } else if (pd.kind === "use_tol") {
        const skipTollRes = await emitAck<
          { type: "SKIP_TOLL" },
          { state: GameState }
        >(host, "game:action", { type: "SKIP_TOLL" });
        expect(skipTollRes.ok).toBe(true);
        if (skipTollRes.ok) latestState = skipTollRes.data.state;
      } else if (pd.kind === "draw_card") {
        const drawRes = await emitAck<
          { type: "DRAW_CARD" },
          { state: GameState }
        >(host, "game:action", { type: "DRAW_CARD" });
        expect(drawRes.ok).toBe(true);
        if (drawRes.ok) latestState = drawRes.data.state;
      } else if (pd.kind === "roll_disaster_die") {
        const dieRes = await emitAck<
          { type: "ROLL_DISASTER_DIE" },
          { state: GameState }
        >(host, "game:action", { type: "ROLL_DISASTER_DIE" });
        expect(dieRes.ok).toBe(true);
        if (dieRes.ok) latestState = dieRes.data.state;
      } else if (pd.kind === "roll_destiny_die") {
        const tDieRes = await emitAck<
          { type: "ROLL_DESTINY_DIE" },
          { state: GameState }
        >(host, "game:action", { type: "ROLL_DESTINY_DIE" });
        expect(tDieRes.ok).toBe(true);
        if (tDieRes.ok) latestState = tDieRes.data.state;
      } else if (pd.kind === "use_protection_item") {
        const skipProtRes = await emitAck<
          { type: "SKIP_PROTECTION_ITEM" },
          { state: GameState }
        >(host, "game:action", { type: "SKIP_PROTECTION_ITEM" });
        expect(skipProtRes.ok).toBe(true);
        if (skipProtRes.ok) latestState = skipProtRes.data.state;
      } else {
        break;
      }
    }

    // Host mengakhiri giliran -> giliran berpindah ke Guest
    const turnChangedPromise = new Promise<{
      currentPlayerIndex: number;
      activeRoomPlayerId: string | null;
    }>((resolve) => {
      guest.once("game:turn-changed", (payload) => resolve(payload));
    });

    const endTurnRes = await emitAck<{ type: "END_TURN" }, { state: GameState }>(
      host,
      "game:action",
      { type: "END_TURN" },
    );
    expect(endTurnRes.ok).toBe(true);

    const turnChanged = await turnChangedPromise;
    expect(turnChanged.currentPlayerIndex).toBe(1);
    expect(turnChanged.activeRoomPlayerId).toBe(joinRes.data.playerId);
  });
});
