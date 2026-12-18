import crypto from "node:crypto";
import {
  createInitialState,
  dispatchGameAction,
  endPrisonTurn,
  endTurn,
  getBuildablePropertyIds,
  rollDice,
  validateBoardAndEconomyCompatibility,
} from "../../../src/engine/GameEngine.js";
import type { GameState, PlayerId } from "../../../src/types/game.js";
import type { GameRoom } from "../types/room.js";
import { RoomServiceError } from "./room.service.js";

export type ClientGameIntent =
  | { type: "ROLL_DICE" }
  | { type: "BUY_PROPERTY"; propertyId: string }
  | { type: "SKIP_PROPERTY"; propertyId: string }
  | { type: "END_TURN" }
  | { type: "END_PRISON_TURN" }
  | { type: "BUILD_HOUSE"; propertyId: string }
  | { type: "FINISH_HOUSING" }
  | { type: "USE_TOLL"; destination: number }
  | { type: "SKIP_TOLL" }
  | { type: "USE_PROTECTION_ITEM"; cardId: string }
  | { type: "SKIP_PROTECTION_ITEM" }
  | { type: "LIQUIDATE_ASSET"; propertyId: string; mode: "house" | "property" }
  | { type: "DECLARE_BANKRUPTCY" }
  | { type: "PAY_PRISON_BAIL" }
  | { type: "ROLL_PRISON_ESCAPE" }
  | { type: "DRAW_CARD" }
  | { type: "ROLL_DISASTER_DIE" }
  | { type: "ROLL_DESTINY_DIE" }
  | { type: "USE_SHORTCUT_TICKET"; destination: number }
  | { type: "SKIP_SHORTCUT_TICKET" }
  | { type: "USE_PUNGLI_EXEMPTION" }
  | { type: "SKIP_PUNGLI_EXEMPTION" }
  | { type: "USE_JAIL_ESCAPE_CARD" };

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
    const avatarIds = room.players.map((p, idx) => p.avatarId ?? String(idx % 24));
    const initialState = createInitialState(playerNames, undefined, undefined, avatarIds);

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
      nextState.phase !== "awaiting_roll" &&
      nextState.phase !== "awaiting_prison_turn" &&
      nextState.phase !== "finished" &&
      !nextState.pendingDecision &&
      !nextState.pendingPayment
    ) {
      if (nextState.phase === "resolving_housing") {
        const activePlayer = nextState.players[nextState.currentPlayerIndex];
        if (
          nextState.startBuildAvailable &&
          activePlayer &&
          getBuildablePropertyIds(nextState, activePlayer).length > 0
        ) {
          break;
        }
      }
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
    validateBoardAndEconomyCompatibility(currentState);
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
        case "BUILD_HOUSE": {
          if (typeof intent.propertyId !== "string" || !intent.propertyId) {
            throw new RoomServiceError("INVALID_ACTION", "ID properti tidak valid.");
          }
          nextState = dispatchGameAction(currentState, {
            id: `srv-${currentState.revision}-build-${crypto.randomUUID()}`,
            type: "BUILD_HOUSE",
            propertyId: intent.propertyId,
          });
          break;
        }
        case "FINISH_HOUSING": {
          const finished = dispatchGameAction(currentState, {
            id: `srv-${currentState.revision}-finish-housing-${crypto.randomUUID()}`,
            type: "FINISH_HOUSING",
          });
          nextState = this.advancePostDestination(finished);
          break;
        }
        case "USE_TOLL": {
          if (!Number.isInteger(intent.destination)) {
            throw new RoomServiceError("INVALID_ACTION", "Tujuan Tol tidak valid.");
          }
          const moved = dispatchGameAction(currentState, {
            id: `srv-${currentState.revision}-toll-${crypto.randomUUID()}`,
            type: "USE_TOLL",
            destination: intent.destination,
          });
          nextState = this.advancePostDestination(moved);
          break;
        }
        case "SKIP_TOLL": {
          const skipped = dispatchGameAction(currentState, {
            id: `srv-${currentState.revision}-skip-toll-${crypto.randomUUID()}`,
            type: "SKIP_TOLL",
          });
          nextState = this.advancePostDestination(skipped);
          break;
        }
        case "USE_PROTECTION_ITEM": {
          if (typeof intent.cardId !== "string" || !intent.cardId) {
            throw new RoomServiceError("INVALID_ACTION", "ID kartu tidak valid.");
          }
          const used = dispatchGameAction(currentState, {
            id: `srv-${currentState.revision}-use-item-${crypto.randomUUID()}`,
            type: "USE_PROTECTION_ITEM",
            cardId: intent.cardId,
          });
          nextState = this.advancePostDestination(used);
          break;
        }
        case "SKIP_PROTECTION_ITEM": {
          const skipped = dispatchGameAction(currentState, {
            id: `srv-${currentState.revision}-skip-item-${crypto.randomUUID()}`,
            type: "SKIP_PROTECTION_ITEM",
          });
          nextState = this.advancePostDestination(skipped);
          break;
        }
        case "LIQUIDATE_ASSET": {
          if (
            typeof intent.propertyId !== "string" ||
            !intent.propertyId ||
            (intent.mode !== "house" && intent.mode !== "property")
          ) {
            throw new RoomServiceError("INVALID_ACTION", "Parameter likuidasi tidak valid.");
          }
          const liq = dispatchGameAction(currentState, {
            id: `srv-${currentState.revision}-liquidate-${crypto.randomUUID()}`,
            type: "LIQUIDATE_ASSET",
            propertyId: intent.propertyId,
            mode: intent.mode,
          });
          nextState = liq.pendingPayment ? liq : this.advancePostDestination(liq);
          break;
        }
        case "DECLARE_BANKRUPTCY": {
          const bankrupt = dispatchGameAction(currentState, {
            id: `srv-${currentState.revision}-bankrupt-${crypto.randomUUID()}`,
            type: "DECLARE_BANKRUPTCY",
          });
          nextState = this.advancePostDestination(bankrupt);
          break;
        }
        case "PAY_PRISON_BAIL": {
          nextState = dispatchGameAction(currentState, {
            id: `srv-${currentState.revision}-bail-${crypto.randomUUID()}`,
            type: "PAY_PRISON_BAIL",
          });
          break;
        }
        case "ROLL_PRISON_ESCAPE": {
          const serverDice = rollDice();
          const rolled = dispatchGameAction(currentState, {
            id: `srv-${currentState.revision}-prison-roll-${crypto.randomUUID()}`,
            type: "ROLL_PRISON_ESCAPE",
            dice: serverDice,
          });
          if (rolled.phase === "moving") {
            const moved = dispatchGameAction(rolled, {
              id: `srv-${rolled.revision}-prison-move-${crypto.randomUUID()}`,
              type: "RESOLVE_MOVEMENT",
            });
            nextState = this.advancePostDestination(moved);
          } else {
            nextState = this.advancePostDestination(rolled);
          }
          break;
        }
        case "DRAW_CARD": {
          const drawn = dispatchGameAction(currentState, {
            id: `srv-${currentState.revision}-draw-${crypto.randomUUID()}`,
            type: "DRAW_CARD",
          });
          nextState = this.advancePostDestination(drawn);
          break;
        }
        case "ROLL_DISASTER_DIE": {
          const rolled = dispatchGameAction(currentState, {
            id: `srv-${currentState.revision}-disaster-die-${crypto.randomUUID()}`,
            type: "ROLL_DISASTER_DIE",
          });
          nextState = this.advancePostDestination(rolled);
          break;
        }
        case "ROLL_DESTINY_DIE": {
          const rolled = dispatchGameAction(currentState, {
            id: `srv-${currentState.revision}-destiny-die-${crypto.randomUUID()}`,
            type: "ROLL_DESTINY_DIE",
          });
          nextState = this.advancePostDestination(rolled);
          break;
        }
        case "USE_SHORTCUT_TICKET": {
          const moved = dispatchGameAction(currentState, {
            id: `srv-${currentState.revision}-shortcut-${crypto.randomUUID()}`,
            type: "USE_SHORTCUT_TICKET",
            destination: intent.destination,
          });
          nextState = this.advancePostDestination(moved);
          break;
        }
        case "SKIP_SHORTCUT_TICKET": {
          const skipped = dispatchGameAction(currentState, {
            id: `srv-${currentState.revision}-skip-shortcut-${crypto.randomUUID()}`,
            type: "SKIP_SHORTCUT_TICKET",
          });
          nextState = this.advancePostDestination(skipped);
          break;
        }
        case "USE_PUNGLI_EXEMPTION": {
          const used = dispatchGameAction(currentState, {
            id: `srv-${currentState.revision}-pungli-exempt-${crypto.randomUUID()}`,
            type: "USE_PUNGLI_EXEMPTION",
          });
          nextState = this.advancePostDestination(used);
          break;
        }
        case "SKIP_PUNGLI_EXEMPTION": {
          const skipped = dispatchGameAction(currentState, {
            id: `srv-${currentState.revision}-skip-pungli-exempt-${crypto.randomUUID()}`,
            type: "SKIP_PUNGLI_EXEMPTION",
          });
          nextState = this.advancePostDestination(skipped);
          break;
        }
        case "USE_JAIL_ESCAPE_CARD": {
          nextState = dispatchGameAction(currentState, {
            id: `srv-${currentState.revision}-jail-card-${crypto.randomUUID()}`,
            type: "USE_JAIL_ESCAPE_CARD",
          });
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
