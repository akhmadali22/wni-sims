import { afterEach, describe, expect, it, vi } from "vitest";
import { nextTick } from "vue";

import { board } from "../../data/board";
import { START_SALARY } from "../../engine/GameEngine";
import { useGame } from "../useGame";

afterEach(() => {
  vi.useRealTimers();
});

describe("animated roll orchestration", () => {
  it("menahan pion di petak asal selama presentasi dadu", async () => {
    vi.useFakeTimers();
    const game = useGame({
      rollDice: () => [1, 1],
      hopDurationMs: 20,
      dicePresentationMs: 620,
      prefersReducedMotion: () => false,
    });
    game.startGame(["Ali", "Budi"]);
    const movement = game.throwDice();
    await nextTick();
    expect(game.state.value?.dice).toEqual([1, 1]);
    await vi.advanceTimersByTimeAsync(619);
    expect(game.movementAnimation.value?.currentStep).toBe(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(game.movementAnimation.value?.currentStep).toBe(1);
    await vi.runAllTimersAsync();
    await movement;
    expect(game.state.value?.players[0].position).toBe(2);
    expect(game.movementAnimation.value).toBeNull();
  });

  it("menampilkan tepat lima hop sebelum posisi authoritative berubah", async () => {
    vi.useFakeTimers();
    const game = useGame({
      rollDice: () => [2, 3],
      hopDurationMs: 20,
      prefersReducedMotion: () => false,
    });
    game.startGame(["Ali", "Budi"]);

    const movement = game.throwDice();
    expect(game.state.value?.phase).toBe("moving");
    expect(game.state.value?.players[0].position).toBe(0);
    expect(game.isAnimatingMovement.value).toBe(true);

    await nextTick();
    for (let step = 1; step <= 5; step += 1) {
      expect(game.movementAnimation.value?.currentStep).toBe(step);
      expect(game.movementAnimation.value?.currentTile).toBe(step);
      expect(game.state.value?.players[0].position).toBe(0);
      await vi.advanceTimersByTimeAsync(20);
    }
    await movement;

    expect(game.state.value?.players[0].position).toBe(5);
    expect(game.state.value?.phase).toBe("resolving_destination");
    expect(game.pendingPropertyOffer.value?.decision.kind).toBe("buy_property");
    game.skipPendingProperty();
    expect(game.state.value?.phase).toBe("awaiting_end_turn");
    expect(game.movementAnimation.value).toBeNull();
    expect(game.isAnimatingMovement.value).toBe(false);
  });

  it("menolak roll kedua selama animasi dan membuka turn setelah selesai", async () => {
    vi.useFakeTimers();
    const game = useGame({
      rollDice: () => [1, 1],
      hopDurationMs: 20,
      prefersReducedMotion: () => false,
    });
    game.startGame(["Ali", "Budi"]);

    const movement = game.throwDice();
    await expect(game.throwDice()).rejects.toThrow(/tidak tersedia/);
    await vi.runAllTimersAsync();
    await movement;

    expect(
      game.state.value?.logs.filter((entry) =>
        entry.message.includes("dadu kembar"),
      ),
    ).toHaveLength(1);
    if (game.pendingPropertyOffer.value) {
      game.skipPendingProperty();
    }
    if (game.state.value?.pendingDecision?.kind === "draw_card") {
      game.drawCard();
    }
    if (game.state.value?.pendingDecision?.kind === "roll_destiny_die") {
      game.rollDestinyDie();
    }
    game.finishTurn();
    expect(game.state.value?.currentPlayerIndex).toBe(1);
    expect(game.state.value?.phase).toBe("awaiting_roll");
  });

  it("membayar salary tepat sekali setelah animasi melewati Start", async () => {
    vi.useFakeTimers();
    const game = useGame({
      rollDice: () => [2, 2],
      hopDurationMs: 20,
      prefersReducedMotion: () => false,
    });
    game.startGame(["Ali", "Budi"]);
    const initialCash = game.state.value?.players[0].cash ?? 0;
    if (!game.state.value) throw new Error("State test tidak tersedia.");
    game.state.value = {
      ...game.state.value,
      players: game.state.value.players.map((player, index) =>
        index === 0
          ? { ...player, position: board.length - 2 }
          : player,
      ),
    };

    const movement = game.throwDice();
    await nextTick();
    expect(game.movementAnimation.value?.path).toEqual([
      board.length - 2,
      board.length - 1,
      0,
      1,
      2,
    ]);
    expect(game.state.value.players[0].cash).toBe(initialCash);

    await vi.runAllTimersAsync();
    await movement;

    expect(game.state.value.players[0].position).toBe(2);
    expect(game.state.value.players[0].cash).toBe(
      initialCash + START_SALARY,
    );
    expect(
      game.state.value.transactions.filter(
        (transaction) => transaction.reason === "start_salary",
      ),
    ).toHaveLength(1);
  });

  it("reduced motion langsung sinkron ke tujuan authoritative", async () => {
    const game = useGame({
      rollDice: () => [4, 5],
      prefersReducedMotion: () => true,
    });
    game.startGame(["Ali", "Budi"]);

    await game.throwDice();

    expect(game.state.value?.players[0].position).toBe(9);
    expect(game.state.value?.phase).toBe("awaiting_end_turn");
    expect(game.movementAnimation.value).toBeNull();
  });

  it("pembatalan menyelesaikan movement dan tidak meninggalkan lock", async () => {
    vi.useFakeTimers();
    const game = useGame({
      rollDice: () => [4, 6],
      hopDurationMs: 20,
      prefersReducedMotion: () => false,
    });
    game.startGame(["Ali", "Budi"]);

    const movement = game.throwDice();
    await nextTick();
    game.cancelMovementAnimation();
    await movement;

    expect(game.movementAnimation.value).toBeNull();
    expect(game.state.value?.players[0].position).toBe(10);
    expect(game.state.value?.phase).toBe("resolving_destination");
    expect(game.pendingPropertyOffer.value?.decision.kind).toBe("buy_property");
    game.skipPendingProperty();
    expect(game.state.value?.phase).toBe("awaiting_end_turn");
  });

  it("declareBankruptcy memproses bangkrut dan rotasi giliran tanpa error fase", () => {
    const game = useGame({ prefersReducedMotion: () => true });
    game.startGame(["Ali", "Budi"]);
    expect(game.state.value).not.toBeNull();
    game.state.value = {
      ...game.state.value!,
      pendingPayment: {
        id: "debt-1",
        payerId: game.state.value!.players[0].id,
        payeeId: "state",
        amount: 20_000_000,
        reason: "annual_tax",
        source: "test",
        shortfall: 10_000_000,
      },
      phase: "resolving_destination",
    };

    game.declareBankruptcy();

    expect(game.state.value?.players[0].status).toBe("bankrupt");
    expect(game.state.value?.players[0].cash).toBe(0);
    expect(game.state.value?.currentPlayerIndex).toBe(1);
    expect(game.state.value?.phase).toBe("awaiting_roll");
  });

  it("rollPrisonEscape gagal kembar berotasi bersih & berhasil kembar membebaskan pemain", async () => {
    let dicePair: [number, number] = [2, 5];
    const game = useGame({
      rollDice: () => dicePair,
      prefersReducedMotion: () => true,
    });
    game.startGame(["Ali", "Budi"]);
    game.state.value = {
      ...game.state.value!,
      phase: "awaiting_prison_turn",
      players: game.state.value!.players.map((p, idx) =>
        idx === 0
          ? { ...p, position: 9, status: "jailed", prison: { turnsRemaining: 3 } }
          : p,
      ),
    };

    await game.rollPrisonEscape();
    expect(game.state.value?.players[0].status).toBe("jailed");
    expect(game.state.value?.players[0].prison.turnsRemaining).toBe(2);
    expect(game.state.value?.currentPlayerIndex).toBe(1);
    expect(game.state.value?.phase).toBe("awaiting_roll");

    // Kembalikan ke giliran Ali dan lempar dadu kembar (3, 3) -> keluar & bergerak ke petak 15 (Takdir)
    dicePair = [3, 3];
    game.state.value = {
      ...game.state.value!,
      currentPlayerIndex: 0,
      phase: "awaiting_prison_turn",
    };
    await game.rollPrisonEscape();
    expect(game.state.value?.players[0].status).toBe("active");
    expect(game.state.value?.players[0].prison.turnsRemaining).toBe(0);
    expect(game.state.value?.players[0].position).toBe(15);
  });

  it("finishPrisonTurn mengurangi sisa giliran Lapas hingga bebas otomatis", () => {
    const game = useGame({ prefersReducedMotion: () => true });
    game.startGame(["Ali", "Budi"]);
    game.state.value = {
      ...game.state.value!,
      phase: "awaiting_prison_turn",
      players: game.state.value!.players.map((p, idx) =>
        idx === 0
          ? { ...p, position: 9, status: "jailed", prison: { turnsRemaining: 1 } }
          : p,
      ),
    };

    game.finishPrisonTurn();
    expect(game.state.value?.players[0].status).toBe("active");
    expect(game.state.value?.players[0].prison.turnsRemaining).toBe(0);
    expect(game.state.value?.currentPlayerIndex).toBe(1);
  });
});
