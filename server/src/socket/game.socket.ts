import type { Server, Socket } from "socket.io";
import type { GameState, PlayerId } from "../../../src/types/game.js";
import {
  GameService,
  type ClientGameIntent,
} from "../services/game.service.js";
import {
  RoomService,
  RoomServiceError,
} from "../services/room.service.js";
import type { AckResponse } from "../types/room.js";

export interface GameSyncPayload {
  roomId: string;
  state: GameState;
  activeRoomPlayerId: string | null;
}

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
  return {
    ok: false,
    error: {
      code: "INTERNAL_ERROR",
      message:
        error instanceof Error ? error.message : "Terjadi kesalahan pada server.",
    },
  };
}

export function registerGameHandlers(
  io: Server,
  socket: Socket,
  roomService: RoomService,
  gameService: GameService,
): void {
  socket.on(
    "game:state",
    (
      ack?: (
        response: AckResponse<{
          state: GameState;
          enginePlayerId: PlayerId | null;
          activeRoomPlayerId: string | null;
        }>,
      ) => void,
    ) => {
      try {
        const session = roomService.getSessionBySocket(socket.id);
        if (!session) {
          throw new RoomServiceError(
            "NOT_IN_ROOM",
            "Anda belum tergabung ke dalam room.",
          );
        }

        const gameSession = gameService.getGameSession(session.roomId);
        if (!gameSession) {
          throw new RoomServiceError(
            "GAME_NOT_STARTED",
            "Permainan di room ini belum dimulai.",
          );
        }

        ack?.({
          ok: true,
          data: {
            state: gameSession.state,
            enginePlayerId: gameService.getEnginePlayerId(
              session.roomId,
              session.playerId,
            ),
            activeRoomPlayerId: gameService.getActiveRoomPlayerId(gameSession),
          },
        });
      } catch (error) {
        ack?.(toErrorResponse(error));
      }
    },
  );

  socket.on(
    "game:action",
    (
      intent: ClientGameIntent,
      ack?: (response: AckResponse<{ state: GameState }>) => void,
    ) => {
      try {
        if (!intent || typeof intent !== "object" || typeof intent.type !== "string") {
          throw new RoomServiceError(
            "INVALID_PAYLOAD",
            "Format aksi permainan tidak valid.",
          );
        }

        const session = roomService.getSessionBySocket(socket.id);
        if (!session) {
          throw new RoomServiceError(
            "NOT_IN_ROOM",
            "Anda belum tergabung ke dalam room.",
          );
        }

        const room = roomService.getRoomById(session.roomId);
        if (!room || room.status !== "playing") {
          throw new RoomServiceError(
            "ROOM_NOT_PLAYING",
            "Room tidak sedang dalam status bermain.",
          );
        }

        const outcome = gameService.processPlayerAction(
          session.roomId,
          session.playerId,
          intent,
        );

        const syncPayload: GameSyncPayload = {
          roomId: outcome.roomId,
          state: outcome.state,
          activeRoomPlayerId: outcome.activeRoomPlayerId,
        };

        io.to(outcome.roomId).emit("game:state", syncPayload);

        if (outcome.turnChanged) {
          io.to(outcome.roomId).emit("game:turn-changed", {
            roomId: outcome.roomId,
            currentPlayerIndex: outcome.state.currentPlayerIndex,
            turnNumber: outcome.state.turnNumber,
            activeRoomPlayerId: outcome.activeRoomPlayerId,
          });
        }

        if (outcome.finished) {
          roomService.markRoomFinished(outcome.roomId);
          const updatedRoom = roomService.getRoomById(outcome.roomId);
          if (updatedRoom) {
            io.to(outcome.roomId).emit(
              "room:updated",
              roomService.toPublicRoom(updatedRoom),
            );
          }
          io.to(outcome.roomId).emit("game:finished", {
            roomId: outcome.roomId,
            winnerId: outcome.state.winnerId,
            endReason: outcome.state.endReason,
            state: outcome.state,
          });
        }

        ack?.({
          ok: true,
          data: { state: outcome.state },
        });
      } catch (error) {
        ack?.(toErrorResponse(error));
      }
    },
  );
}
