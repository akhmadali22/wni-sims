import type { Server, Socket } from "socket.io";
import { GameService } from "../services/game.service.js";
import {
  RoomService,
  RoomServiceError,
} from "../services/room.service.js";
import type {
  AckResponse,
  CreateRoomPayload,
  JoinRoomPayload,
  ReadyPayload,
  RoomSessionData,
  RoomSummary,
} from "../types/room.js";

function toErrorResponse(error: unknown): AckResponse<never> {
  if (error instanceof RoomServiceError) {
    return {
      ok: false,
      error: {
        code: error.code,
        message: error.message,
      },
    };
  }
  const message =
    error instanceof Error ? error.message : "Terjadi kesalahan pada server.";
  return {
    ok: false,
    error: {
      code: "INTERNAL_ERROR",
      message,
    },
  };
}

export function registerRoomHandlers(
  io: Server,
  socket: Socket,
  roomService: RoomService,
  gameService: GameService,
): void {
  socket.on(
    "room:create",
    (
      payload: CreateRoomPayload,
      ack?: (response: AckResponse<RoomSessionData>) => void,
    ) => {
      try {
        if (!payload || typeof payload !== "object") {
          throw new RoomServiceError(
            "INVALID_PAYLOAD",
            "Payload pembuatan room tidak valid.",
          );
        }

        const previousSession = roomService.getSessionBySocket(socket.id);
        if (previousSession) {
          socket.leave(previousSession.roomId);
        }

        const session = roomService.createRoom(socket.id, {
          playerName: String(payload.playerName ?? ""),
          roomName: String(payload.roomName ?? ""),
          maxPlayers: payload.maxPlayers,
        });

        socket.join(session.room.id);
        io.emit("room:list", roomService.listAvailableRooms());
        ack?.({ ok: true, data: session });
      } catch (error) {
        ack?.(toErrorResponse(error));
      }
    },
  );

  socket.on(
    "room:join",
    (
      payload: JoinRoomPayload,
      ack?: (
        response: AckResponse<RoomSessionData & { reconnected: boolean }>,
      ) => void,
    ) => {
      try {
        if (!payload || typeof payload !== "object") {
          throw new RoomServiceError(
            "INVALID_PAYLOAD",
            "Payload bergabung room tidak valid.",
          );
        }

        const previousSession = roomService.getSessionBySocket(socket.id);
        if (previousSession) {
          socket.leave(previousSession.roomId);
        }

        const result = roomService.joinRoom(socket.id, {
          code: String(payload.code ?? ""),
          playerName: String(payload.playerName ?? ""),
          sessionToken: payload.sessionToken,
        });

        socket.join(result.session.room.id);

        if (!result.reconnected) {
          socket.to(result.session.room.id).emit("room:player-joined", {
            roomId: result.session.room.id,
            player: {
              id: result.player.id,
              name: result.player.name,
              isHost: result.player.isHost,
              connected: result.player.connected,
              ready: result.player.ready,
            },
          });
        }

        io.to(result.session.room.id).emit("room:updated", result.session.room);
        io.emit("room:list", roomService.listAvailableRooms());

        // Jika permainan sedang berjalan, kirimkan state game terbaru ke pemain yang baru reconnect
        const activeGame = gameService.getGameSession(result.session.room.id);
        if (activeGame) {
          socket.emit("game:state", {
            roomId: activeGame.roomId,
            state: activeGame.state,
            activeRoomPlayerId: gameService.getActiveRoomPlayerId(activeGame),
          });
        }

        ack?.({
          ok: true,
          data: {
            ...result.session,
            reconnected: result.reconnected,
          },
        });
      } catch (error) {
        ack?.(toErrorResponse(error));
      }
    },
  );

  socket.on(
    "room:list",
    (ack?: (response: AckResponse<RoomSummary[]>) => void) => {
      try {
        const rooms = roomService.listAvailableRooms();
        ack?.({ ok: true, data: rooms });
      } catch (error) {
        ack?.(toErrorResponse(error));
      }
    },
  );

  socket.on(
    "room:leave",
    (ack?: (response: AckResponse<{ left: true }>) => void) => {
      try {
        const currentSession = roomService.getSessionBySocket(socket.id);
        const result = roomService.leaveBySocket(socket.id);

        if (!result || !currentSession) {
          throw new RoomServiceError(
            "NOT_IN_ROOM",
            "Anda tidak sedang berada di dalam room.",
          );
        }

        socket.leave(currentSession.roomId);

        if (result.roomDeleted) {
          gameService.deleteGameForRoom(currentSession.roomId);
        } else if (result.room) {
          io.to(currentSession.roomId).emit("room:player-left", {
            roomId: currentSession.roomId,
            playerId: result.leftPlayerId,
          });
          io.to(currentSession.roomId).emit("room:updated", result.room);
        }

        io.emit("room:list", roomService.listAvailableRooms());
        ack?.({ ok: true, data: { left: true } });
      } catch (error) {
        ack?.(toErrorResponse(error));
      }
    },
  );

  socket.on(
    "room:ready",
    (
      payload: ReadyPayload,
      ack?: (response: AckResponse<{ ready: boolean }>) => void,
    ) => {
      try {
        if (!payload || typeof payload.ready !== "boolean") {
          throw new RoomServiceError(
            "INVALID_PAYLOAD",
            "Status ready harus berupa boolean.",
          );
        }

        const result = roomService.setPlayerReady(socket.id, payload.ready);
        io.to(result.room.id).emit("room:updated", result.room);
        ack?.({ ok: true, data: { ready: payload.ready } });
      } catch (error) {
        ack?.(toErrorResponse(error));
      }
    },
  );

  socket.on(
    "room:start",
    (ack?: (response: AckResponse<{ started: true }>) => void) => {
      try {
        const publicRoom = roomService.startRoom(socket.id);
        const fullRoom = roomService.getRoomById(publicRoom.id);
        if (!fullRoom) {
          throw new RoomServiceError("ROOM_NOT_FOUND", "Room tidak ditemukan.");
        }

        const gameSession = gameService.createGameForRoom(fullRoom);
        const activeRoomPlayerId =
          gameService.getActiveRoomPlayerId(gameSession);

        io.to(publicRoom.id).emit("room:updated", publicRoom);
        io.to(publicRoom.id).emit("game:state", {
          roomId: publicRoom.id,
          state: gameSession.state,
          activeRoomPlayerId,
        });
        io.to(publicRoom.id).emit("game:turn-changed", {
          roomId: publicRoom.id,
          currentPlayerIndex: gameSession.state.currentPlayerIndex,
          turnNumber: gameSession.state.turnNumber,
          activeRoomPlayerId,
        });
        io.emit("room:list", roomService.listAvailableRooms());

        ack?.({ ok: true, data: { started: true } });
      } catch (error) {
        ack?.(toErrorResponse(error));
      }
    },
  );

  socket.on("disconnect", () => {
    const result = roomService.handleDisconnect(socket.id);
    if (!result) {
      return;
    }

    if (result.roomDeleted && result.room) {
      gameService.deleteGameForRoom(result.room.id);
    } else if (!result.roomDeleted && result.room) {
      if (result.removedFromLobby) {
        io.to(result.room.id).emit("room:player-left", {
          roomId: result.room.id,
          playerId: result.playerId,
        });
      }
      io.to(result.room.id).emit("room:updated", result.room);
    }

    io.emit("room:list", roomService.listAvailableRooms());
  });
}
