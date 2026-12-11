import crypto from "node:crypto";
import {
  createInitialState,
  dispatchGameAction,
  endPrisonTurn,
  endTurn,
  rollDice,
} from "../../../src/engine/GameEngine.js";
import type { GameState, PlayerId } from "../../../src/types/game.js";
import type { GameRoom } from "../types/room.js";
import { RoomServiceError } from "./room.service.js";

export type ClientGameIntent =
  | { type: "ROLL_DICE" }
  | { type: "BUY_PROPERTY"; propertyId: string }
  | { type: "SKIP_PROPERTY"; propertyId: string }
  | { type: "END_TURN" }
  | { type: "END_PRISON_TURN" };

export interface RoomGameSession {
  roomId: string;
  state: GameState;
  /** Pemetaan dari RoomPlayer.id (UUID sesi) ke GameState Player.id ("player-1", dst.) */
  enginePlayerIdByRoomPlayerId: Map<string, PlayerId>;
  /** Pemetaan balik dari GameState Player.id ke RoomPlayer.id */
  roomPlayerIdByEnginePlayerId: Map<PlayerId, string>;
}

export interface GameActionOutcome {
  roomId: string;
  state: GameState;
  turnChanged: boolean;
  finished: boolean;
  activeRoomPlayerId: string | null;
}

export class GameService {
  private readonly gamesByRoomId = new Map<string, RoomGameSession>();

  createGameForRoom(room: GameRoom): RoomGameSession {
    const playerNames = room.players.map((p) => p.name);
    const initialState = createInitialState(playerNames);

    const enginePlayerIdByRoomPlayerId = new Map<string, PlayerId>();
    const roomPlayerIdByEnginePlayerId = new Map<PlayerId, string>();

    room.players.forEach((roomPlayer, index) => {
      const enginePlayer = initialState.players[index];
      if (enginePlayer) {
        enginePlayerIdByRoomPlayerId.set(roomPlayer.id, enginePlayer.id);
        roomPlayerIdByEnginePlayerId.set(enginePlayer.id, roomPlayer.id);
      }
    });

    const session: RoomGameSession = {
      roomId: room.id,
      state: initialState,
      enginePlayerIdByRoomPlayerId,
      roomPlayerIdByEnginePlayerId,
    };

    this.gamesByRoomId.set(room.id, session);
    return session;
  }

  getGameSession(roomId: string): RoomGameSession | undefined {
    return this.gamesByRoomId.get(roomId);
  }

  getEnginePlayerId(roomId: string, roomPlayerId: string): PlayerId | null {
    const session = this.gamesByRoomId.get(roomId);
    if (!session) return null;
    return session.enginePlayerIdByRoomPlayerId.get(roomPlayerId) ?? null;
  }

  getActiveRoomPlayerId(session: RoomGameSession): string | null {
    const activeEnginePlayer =
      session.state.players[session.state.currentPlayerIndex];
    if (!activeEnginePlayer) return null;
    return (
      session.roomPlayerIdByEnginePlayerId.get(activeEnginePlayer.id) ?? null
    );
  }

  deleteGameForRoom(roomId: string): void {
    this.gamesByRoomId.delete(roomId);
  }

  private advancePostDestination(state: GameState): GameState {
    let nextState = state;
    while (
      nextState.phase !== "awaiting_end_turn" &&
      nextState.phase !== "finished" &&
      !nextState.pendingDecision &&
      !nextState.pendingPayment
    ) {
      nextState = dispatchGameAction(nextState, {
        id: `srv-${nextState.revision}-advance-${crypto.randomUUID()}`,
        type: "ADVANCE_RESOLUTION",
      });
    }
    return nextState;
  }

  processPlayerAction(
    roomId: string,
    roomPlayerId: string,
    intent: ClientGameIntent,
  ): GameActionOutcome {
    const session = this.gamesByRoomId.get(roomId);
    if (!session) {
      throw new RoomServiceError(
        "GAME_NOT_STARTED",
        "Permainan di room ini belum dimulai.",
      );
    }

    const enginePlayerId =
      session.enginePlayerIdByRoomPlayerId.get(roomPlayerId);
    if (!enginePlayerId) {
      throw new RoomServiceError(
        "PLAYER_NOT_IN_GAME",
        "Anda tidak terdaftar sebagai pemain dalam sesi permainan ini.",
      );
    }

    const currentState = session.state;
    if (currentState.phase === "finished") {
      throw new RoomServiceError(
        "GAME_ALREADY_FINISHED",
        "Permainan sudah selesai.",
      );
    }

    const activePlayer = currentState.players[currentState.currentPlayerIndex];
    if (!activePlayer || activePlayer.id !== enginePlayerId) {
      throw new RoomServiceError(
        "NOT_YOUR_TURN",
        "Bukan giliran Anda untuk melakukan aksi ini.",
      );
    }

    if (
      currentState.pendingDecision &&
      currentState.pendingDecision.actorId !== enginePlayerId
    ) {
      throw new RoomServiceError(
        "NOT_DECISION_ACTOR",
        "Keputusan saat ini bukan milik Anda.",
      );
    }

    let nextState: GameState;
    try {
      switch (intent.type) {
        case "ROLL_DICE": {
          // Server menghasilkan angka dadu secara otoritatif
          const serverDice = rollDice();
          const rolledState = dispatchGameAction(currentState, {
            id: `srv-${currentState.revision}-roll-${crypto.randomUUID()}`,
            type: "ROLL_DICE",
            dice: serverDice,
          });
          const movedState = dispatchGameAction(rolledState, {
            id: `srv-${rolledState.revision}-move-${crypto.randomUUID()}`,
            type: "RESOLVE_MOVEMENT",
          });
          nextState = this.advancePostDestination(movedState);
          break;
        }
        case "BUY_PROPERTY": {
          if (typeof intent.propertyId !== "string" || !intent.propertyId) {
            throw new RoomServiceError(
              "INVALID_ACTION",
              "ID properti tidak valid.",
            );
          }
          const boughtState = dispatchGameAction(currentState, {
            id: `srv-${currentState.revision}-buy-${crypto.randomUUID()}`,
            type: "BUY_PROPERTY",
            propertyId: intent.propertyId,
          });
          nextState = this.advancePostDestination(boughtState);
          break;
        }
        case "SKIP_PROPERTY": {
          if (typeof intent.propertyId !== "string" || !intent.propertyId) {
            throw new RoomServiceError(
              "INVALID_ACTION",
              "ID properti tidak valid.",
            );
          }
          const skippedState = dispatchGameAction(currentState, {
            id: `srv-${currentState.revision}-skip-${crypto.randomUUID()}`,
            type: "SKIP_PROPERTY",
            propertyId: intent.propertyId,
          });
          nextState = this.advancePostDestination(skippedState);
          break;
        }
        case "END_TURN": {
          nextState = endTurn(currentState);
          break;
        }
        case "END_PRISON_TURN": {
          nextState = endPrisonTurn(currentState);
          break;
        }
        default: {
          throw new RoomServiceError(
            "UNSUPPORTED_ACTION",
            "Jenis aksi permainan tidak dikenali.",
          );
        }
      }
    } catch (error) {
      if (error instanceof RoomServiceError) {
        throw error;
      }
      throw new RoomServiceError(
        "ILLEGAL_GAME_ACTION",
        error instanceof Error ? error.message : "Aksi permainan tidak valid.",
      );
    }

    const turnChanged =
      nextState.currentPlayerIndex !== currentState.currentPlayerIndex ||
      nextState.turnNumber !== currentState.turnNumber;
    const finished = nextState.phase === "finished";

    session.state = nextState;

    return {
      roomId,
      state: nextState,
      turnChanged,
      finished,
      activeRoomPlayerId: this.getActiveRoomPlayerId(session),
    };
  }
}
