/**
 * Simulasi Ekonomi Headless BATCH-03 (Phase F)
 * Menjalankan 1.000 seed deterministik untuk konfigurasi 2–5 pemain dengan strategi campuran.
 * Jalankan: npx tsx scripts/econ-sim.ts
 */
import { applyRoll, createInitialState, dispatchGameAction, getBuildablePropertyIds } from "../src/engine/GameEngine.js";
import { properties } from "../src/data/properties.js";
import type { GameState } from "../src/types/game.js";

const propById = new Map(properties.map((p) => [p.id, p]));

type Strategy = "conservative" | "aggressive" | "builder" | "premium" | "mixed" | "survival" | "reckless";

function createSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

function rollDie(rng: () => number): number {
  return Math.floor(rng() * 6) + 1;
}

function shouldBuy(state: GameState, strategy: Strategy): boolean {
  const offer = state.pendingDecision;
  if (!offer || offer.kind !== "buy_property" || !offer.propertyId) return false;
  const actor = state.players.find((p) => p.id === offer.actorId);
  const prop = state.propertyStates[offer.propertyId];
  if (!actor || !prop) return false;
  const remaining = actor.cash - (state.propertyStates[offer.propertyId] ? 0 : 0);
  if (strategy === "reckless") return true;
  if (strategy === "conservative" || strategy === "survival") {
    return actor.cash >= 2_500_000;
  }
  if (strategy === "premium") {
    return actor.cash >= 1_500_000;
  }
  return remaining >= 800_000;
}

function simulateOneGame(playerCount: number, seed: number, maxRounds = 150) {
  const rng = createSeededRng(seed);
  const strategies: Strategy[] = ["mixed", "builder", "conservative", "aggressive", "survival"];
  const names = Array.from({ length: playerCount }, (_, i) => `P${i + 1}`);
  let state = createInitialState(names);

  let safetySteps = 0;
  let ongoingAt5Rounds = true;
  let ongoingAt5Laps = true;
  let activePlayersAt5Laps = playerCount;
  let recorded5Rounds = false;
  let recorded5Laps = false;
  let deadlock = false;

  let actionSeq = 0;
  const nextId = (tag: string) => `sim-${seed}-${++actionSeq}-${tag}`;

  while (state.phase !== "finished" && state.turnNumber <= maxRounds * playerCount && safetySteps < 5000) {
    safetySteps += 1;
    const round = Math.ceil(state.turnNumber / playerCount);
    const maxLaps = Math.max(...state.players.map((p) => p.completedLaps));

    if (!recorded5Rounds && round > 5) {
      recorded5Rounds = true;
      ongoingAt5Rounds = state.players.filter((p) => p.status !== "bankrupt").length > 0;
    }
    if (!recorded5Laps && maxLaps >= 5) {
      recorded5Laps = true;
      activePlayersAt5Laps = state.players.filter((p) => p.status !== "bankrupt").length;
      ongoingAt5Laps = activePlayersAt5Laps > 0;
    }

    const active = state.players[state.currentPlayerIndex];
    const strategy = strategies[state.currentPlayerIndex % strategies.length];
    const prevRev = state.revision;

    if (state.pendingPayment) {
      const payerId = state.pendingPayment.payerId;
      const owned = Object.entries(state.propertyStates).find(
        ([, ps]) => ps.owner.kind === "player" && ps.owner.playerId === payerId,
      );
      if (owned) {
        const [pid, ps] = owned;
        state = dispatchGameAction(
          state,
          {
            id: nextId("liq"),
            type: "LIQUIDATE_ASSET",
            actorId: payerId,
            propertyId: pid,
            mode: ps.housingLevel > 0 ? "house" : "property",
          },
          rng,
        );
      } else {
        state = dispatchGameAction(
          state,
          { id: nextId("bnk"), type: "DECLARE_BANKRUPTCY", actorId: payerId },
          rng,
        );
      }
      while (
        state.phase !== "awaiting_end_turn" &&
        state.phase !== "finished" &&
        state.phase !== "awaiting_roll" &&
        state.phase !== "awaiting_prison_turn" &&
        !state.pendingDecision &&
        !state.pendingPayment
      ) {
        if (state.phase === "resolving_housing") break;
        state = dispatchGameAction(state, { id: nextId("padv"), type: "ADVANCE_RESOLUTION" }, rng);
      }
    } else if (state.pendingDecision) {
      const pd = state.pendingDecision;
      if (pd.kind === "buy_property" && pd.propertyId) {
        state = dispatchGameAction(
          state,
          {
            id: nextId("buy"),
            type: shouldBuy(state, strategy) ? "BUY_PROPERTY" : "SKIP_PROPERTY",
            actorId: pd.actorId,
            propertyId: pd.propertyId,
          },
          rng,
        );
      } else if (pd.kind === "use_tol") {
        state = dispatchGameAction(state, { id: nextId("tol"), type: "SKIP_TOLL", actorId: pd.actorId }, rng);
      } else if (pd.kind === "draw_card") {
        state = dispatchGameAction(state, { id: nextId("draw"), type: "DRAW_CARD", actorId: pd.actorId }, rng);
      } else if (pd.kind === "roll_disaster_die") {
        state = dispatchGameAction(state, { id: nextId("ddie"), type: "ROLL_DISASTER_DIE", actorId: pd.actorId }, rng);
      } else if (pd.kind === "roll_destiny_die") {
        state = dispatchGameAction(state, { id: nextId("tdie"), type: "ROLL_DESTINY_DIE", actorId: pd.actorId }, rng);
      } else if (pd.kind === "use_shortcut_ticket") {
        state = dispatchGameAction(state, { id: nextId("sksc"), type: "SKIP_SHORTCUT_TICKET", actorId: pd.actorId }, rng);
      } else if (pd.kind === "use_pungli_exemption") {
        state = dispatchGameAction(state, { id: nextId("usepe"), type: "USE_PUNGLI_EXEMPTION", actorId: pd.actorId }, rng);
      } else if (pd.kind === "use_protection_item") {
        const cardId = active.inventory[0];
        state = dispatchGameAction(
          state,
          cardId
            ? { id: nextId("prot"), type: "USE_PROTECTION_ITEM", actorId: pd.actorId, cardId }
            : { id: nextId("sprot"), type: "SKIP_PROTECTION_ITEM", actorId: pd.actorId },
          rng,
        );
      }
    } else if (state.phase === "awaiting_roll") {
      state = applyRoll(state, [rollDie(rng), rollDie(rng)], rng);
    } else if (state.phase === "awaiting_prison_turn") {
      if (active.cash >= 2_500_000) {
        state = dispatchGameAction(state, { id: nextId("bail"), type: "PAY_PRISON_BAIL", actorId: active.id }, rng);
      } else {
        state = dispatchGameAction(
          state,
          { id: nextId("esc"), type: "ROLL_PRISON_ESCAPE", actorId: active.id, dice: [rollDie(rng), rollDie(rng)] },
          rng,
        );
        if (state.phase === "moving") {
          state = dispatchGameAction(state, { id: nextId("emov"), type: "RESOLVE_MOVEMENT" }, rng);
          while (
            state.phase !== "awaiting_end_turn" &&
            state.phase !== "finished" &&
            !state.pendingDecision &&
            !state.pendingPayment
          ) {
            state = dispatchGameAction(state, { id: nextId("eadv"), type: "ADVANCE_RESOLUTION" }, rng);
          }
        }
      }
    } else if (state.phase === "resolving_housing") {
      const buildable = getBuildablePropertyIds(state, active);
      const affordableId = buildable.find((id) => {
        const def = propById.get(id);
        const ps = state.propertyStates[id];
        if (!def || !ps) return false;
        const cost = ps.housingLevel === 2 ? def.buildingCost.okb : def.buildingCost.subsidy;
        return active.cash >= cost + 500_000;
      });
      if (affordableId) {
        state = dispatchGameAction(
          state,
          { id: nextId("bld"), type: "BUILD_HOUSE", actorId: active.id, propertyId: affordableId },
          rng,
        );
      } else {
        state = dispatchGameAction(state, { id: nextId("fhb"), type: "FINISH_HOUSING", actorId: active.id }, rng);
        while (
          state.phase !== "awaiting_end_turn" &&
          state.phase !== "finished" &&
          !state.pendingDecision &&
          !state.pendingPayment
        ) {
          state = dispatchGameAction(state, { id: nextId("hadv"), type: "ADVANCE_RESOLUTION" }, rng);
        }
      }
    } else if (state.phase === "awaiting_end_turn") {
      state = dispatchGameAction(state, { id: nextId("end"), type: "END_TURN", actorId: active.id }, rng);
    } else {
      state = dispatchGameAction(state, { id: nextId("adv"), type: "ADVANCE_RESOLUTION" }, rng);
    }

    if (state.revision === prevRev) {
      if (seed === 7921 || seed === 7922) {
        console.log("DEADLOCK DEBUG:", state.phase, state.pendingDecision, state.pendingPayment);
      }
      deadlock = true;
      break;
    }
  }

  return {
    finished: state.phase === "finished",
    rounds: Math.ceil(state.turnNumber / playerCount),
    maxLaps: Math.max(...state.players.map((p) => p.completedLaps)),
    ongoingAt5Rounds,
    ongoingAt5Laps,
    activePlayersAt5Laps,
    deadlock,
    transactions: state.transactions.length,
  };
}

const SEEDS = 1000;
console.log("=== Simulasi Ekonomi Headless BATCH-03 (V4 + Papan Baru, 1.000 seed/jumlah pemain) ===");
for (const count of [2, 3, 4, 5]) {
  let ongoing5R = 0;
  let ongoing5L = 0;
  let deadlocks = 0;
  let finishedCount = 0;
  let totalRounds = 0;
  const activeAt5LList: number[] = [];

  for (let s = 1; s <= SEEDS; s += 1) {
    const res = simulateOneGame(count, s * 7919 + count);
    if (res.ongoingAt5Rounds) ongoing5R += 1;
    if (res.ongoingAt5Laps) ongoing5L += 1;
    if (res.deadlock) deadlocks += 1;
    if (res.finished) finishedCount += 1;
    totalRounds += res.rounds;
    activeAt5LList.push(res.activePlayersAt5Laps);
  }
  activeAt5LList.sort((a, b) => a - b);
  const medianActive5L = activeAt5LList[Math.floor(activeAt5LList.length / 2)];
  console.log(
    `${count} Pemain | 5-Round Ongoing: ${((ongoing5R / SEEDS) * 100).toFixed(1)}% | 5-Lap Ongoing: ${((ongoing5L / SEEDS) * 100).toFixed(1)}% | Median Aktif@5Lap: ${medianActive5L}/${count} | Rata2 Ronde: ${(totalRounds / SEEDS).toFixed(1)} | Selesai(Negara Menang): ${finishedCount}/${SEEDS} | Deadlock: ${deadlocks}`,
  );
}
