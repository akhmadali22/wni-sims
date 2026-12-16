import { describe, expect, it } from "vitest";

import {
  DEFAULT_INITIAL_CASH,
  MAX_PLAYERS,
  MIN_PLAYERS,
} from "../../config/game";
import { board } from "../../data/board";
import {
  applyRoll,
  createInitialState,
  dispatchGameAction,
  endTurn,
  movePlayer,
  rollDie,
  rollDice,
  START_SALARY,
} from "../GameEngine";

describe("GameEngine", () => {
  it("membuat permainan dengan dua pemain", () => {
    const state = createInitialState(["Ali", "Budi"]);

    expect(state.players).toHaveLength(2);
    expect(state.players[0].name).toBe("Ali");
    expect(
      state.players.every(
        (player) =>
          player.cash === DEFAULT_INITIAL_CASH &&
          player.position === 0,
      ),
    ).toBe(true);
    expect(state.phase).toBe("awaiting_roll");
  });

  it("menerima batas jumlah pemain yang valid", () => {
    expect(() =>
      createInitialState(
        Array.from(
          { length: MIN_PLAYERS },
          (_, index) => `Pemain ${index + 1}`,
        ),
      ),
    ).not.toThrow();

    const names = Array.from(
      { length: MAX_PLAYERS },
      (_, index) => `Pemain ${index + 1}`,
    );
    const state = createInitialState(names);

    expect(state.players).toHaveLength(MAX_PLAYERS);
    expect(state.players.map((player) => player.name)).toEqual(names);
    expect(state.players.every((player) => player.position === 0)).toBe(true);
  });

  it("menolak jumlah pemain di luar batas", () => {
    expect(() =>
      createInitialState(
        Array.from(
          { length: MIN_PLAYERS - 1 },
          (_, index) => `Pemain ${index + 1}`,
        ),
      ),
    ).toThrow();

    expect(() =>
      createInitialState(
        Array.from(
          { length: MAX_PLAYERS + 1 },
          (_, index) => `Pemain ${index + 1}`,
        ),
      ),
    ).toThrow();
  });

  it("menolak nama pemain kosong", () => {
    expect(() => createInitialState(["Ali", "   "])).toThrow(
      /Nama pemain tidak boleh kosong/,
    );
  });

  it("menghasilkan dadu antara satu dan enam", () => {
    expect(rollDie(() => 0)).toBe(1);
    expect(rollDie(() => 0.999)).toBe(6);
    expect(rollDice(() => 0.5)).toEqual([4, 4]);
  });

  it("memindahkan pemain sesuai jumlah langkah", () => {
    const state = createInitialState(
      ["Ali", "Budi"],
      5_000_000,
    );

    const nextState = movePlayer(
      state,
      "player-1",
      4,
    );

    expect(nextState.players[0].position).toBe(4);
    expect(nextState.players[0].cash).toBe(5_000_000);
  });

  it("memberikan gaji ketika pemain melewati Start", () => {
    const state = createInitialState(
      ["Ali", "Budi"],
      5_000_000,
    );

    const nearStart = {
      ...state,
      players: state.players.map((player, index) =>
        index === 0
          ? { ...player, position: board.length - 2 }
          : player,
      ),
    };

    const nextState = movePlayer(
      nearStart,
      "player-1",
      4,
    );

    expect(nextState.players[0].position).toBe(2);
    expect(nextState.players[0].cash).toBe(
      5_000_000 + START_SALARY,
    );
  });

  it("memberikan gaji ketika pemain berhenti tepat di Start", () => {
    const state = createInitialState(
      ["Ali", "Budi"],
      5_000_000,
    );

    const beforeStart = {
      ...state,
      players: state.players.map((player, index) =>
        index === 0
          ? { ...player, position: board.length - 1 }
          : player,
      ),
    };

    const nextState = movePlayer(
      beforeStart,
      "player-1",
      1,
    );

    expect(nextState.players[0].position).toBe(0);
    expect(nextState.players[0].cash).toBe(
      5_000_000 + START_SALARY,
    );
  });

  it("mencatat dadu kembar tanpa memberikan giliran tambahan", () => {
    const state = createInitialState(
      ["Ali", "Budi"],
      5_000_000,
    );

    let nextState = applyRoll(state, [3, 3]);
    if (nextState.pendingDecision?.kind === "buy_property" && nextState.pendingDecision.propertyId) {
      nextState = dispatchGameAction(nextState, {
        id: "skip-double-prop",
        type: "SKIP_PROPERTY",
        propertyId: nextState.pendingDecision.propertyId,
      });
    }
    if (nextState.phase === "resolving_doubles_destiny") {
      nextState = dispatchGameAction(nextState, {
        id: "resolve-double-destiny",
        type: "ADVANCE_RESOLUTION",
      });
    }
    if (nextState.pendingDecision?.kind === "draw_card") {
      nextState = dispatchGameAction(nextState, {
        id: "draw-double-destiny",
        type: "DRAW_CARD",
      });
    }
    if (nextState.pendingDecision?.kind === "roll_destiny_die") {
      nextState = dispatchGameAction(nextState, {
        id: "draw-double-destiny-die",
        type: "ROLL_DESTINY_DIE",
      });
    }

    expect(nextState.dice).toEqual([3, 3]);
    expect(nextState.phase).toBe("awaiting_end_turn");
    expect(
      nextState.logs.some((log) =>
        log.message.includes("dadu kembar"),
      ),
    ).toBe(true);
  });

  it("memindahkan giliran ke pemain berikutnya", () => {
    const state = createInitialState(
      ["Ali", "Budi"],
      5_000_000,
    );

    const rolledState = applyRoll(state, [1, 2]);
    const nextState = endTurn(rolledState);

    expect(nextState.currentPlayerIndex).toBe(1);
    expect(nextState.turnNumber).toBe(1);
    expect(nextState.phase).toBe("awaiting_roll");
  });

  it("menaikkan nomor giliran setelah semua pemain bermain", () => {
    const state = createInitialState(
      ["Ali", "Budi"],
      5_000_000,
    );

    let afterP1 = applyRoll(state, [2, 3]);
    if (afterP1.pendingDecision?.kind === "buy_property" && afterP1.pendingDecision.propertyId) {
      afterP1 = dispatchGameAction(afterP1, {
        id: "skip-p1-decision",
        type: "SKIP_PROPERTY",
        propertyId: afterP1.pendingDecision.propertyId,
      });
    }
    const playerOneTurn = endTurn(afterP1);

    let afterP2 = applyRoll(playerOneTurn, [2, 3]);
    if (afterP2.pendingDecision?.kind === "buy_property" && afterP2.pendingDecision.propertyId) {
      afterP2 = dispatchGameAction(afterP2, {
        id: "skip-p2-decision",
        type: "SKIP_PROPERTY",
        propertyId: afterP2.pendingDecision.propertyId,
      });
    }
    const playerTwoTurn = endTurn(afterP2);

    expect(playerTwoTurn.currentPlayerIndex).toBe(0);
    expect(playerTwoTurn.turnNumber).toBe(2);
  });
});
