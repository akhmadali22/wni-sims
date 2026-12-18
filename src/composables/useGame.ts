import {
  computed,
  getCurrentScope,
  nextTick,
  onScopeDispose,
  ref,
} from "vue";

import {
  createInitialState,
  dispatchGameAction,
  endPrisonTurn,
  endTurn,
  getBuildablePropertyIds,
  getPropertyDefinitionForTile,
  rollDice,
} from "../engine/GameEngine";
import { board } from "../data/board";
import {
  buildMovementPath,
  createPawnMovementAnimation,
  DEFAULT_HOP_DURATION_MS,
} from "../animation/pawnMovement";
import type { GameState } from "../types/game";
import type { PawnMovementAnimation } from "../animation/pawnMovement";

export interface UseGameOptions {
  rollDice?: () => [number, number];
  hopDurationMs?: number;
  dicePresentationMs?: number;
  prefersReducedMotion?: () => boolean;
}

export function useGame(options: UseGameOptions = {}) {
  const state = ref<GameState | null>(null);
  const movementAnimation = ref<PawnMovementAnimation | null>(null);
  const isAnimatingMovement = computed(
    () => movementAnimation.value !== null,
  );
  const hopDurationMs = options.hopDurationMs ?? DEFAULT_HOP_DURATION_MS;
  if (!Number.isFinite(hopDurationMs) || hopDurationMs < 0) {
    throw new Error("Durasi hop tidak valid.");
  }
  let animationRunId = 0;
  let animationTimer: ReturnType<typeof setTimeout> | null = null;
  let resolveAnimationTimer: (() => void) | null = null;

  const currentPlayer = computed(() => {
    if (!state.value) {
      return null;
    }
    return state.value.players[state.value.currentPlayerIndex] ?? null;
  });

  function startGame(playerNames: string[], avatarIds?: string[]) {
    cancelMovementAnimation();
    state.value = createInitialState(playerNames, undefined, undefined, avatarIds);
  }

  function actionId(gameState: GameState, suffix: string) {
    return `ui-${gameState.revision}-${suffix}`;
  }

  const pendingPropertyOffer = computed(() => {
    const decision = state.value?.pendingDecision;
    if (!decision || decision.kind !== "buy_property" || !decision.propertyId) {
      return null;
    }
    const actor = state.value?.players.find(
      (player) => player.id === decision.actorId,
    );
    const property =
      decision.tileIndex !== undefined
        ? getPropertyDefinitionForTile(decision.tileIndex)
        : null;
    if (!actor || !property) {
      return null;
    }
    return {
      decision,
      actor,
      property,
    };
  });

  function advancePostDestination(gameState: GameState): GameState {
    let nextState = gameState;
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
        id: actionId(nextState, "advance"),
        type: "ADVANCE_RESOLUTION",
      });
    }
    return nextState;
  }

  function resolvePendingMovement(gameState: GameState): GameState {
    const movedState = dispatchGameAction(gameState, {
      id: actionId(gameState, "move"),
      type: "RESOLVE_MOVEMENT",
    });

    return advancePostDestination(movedState);
  }

  function delay(duration: number) {
    return new Promise<void>((resolve) => {
      resolveAnimationTimer = resolve;
      animationTimer = setTimeout(() => {
        animationTimer = null;
        resolveAnimationTimer = null;
        resolve();
      }, duration);
    });
  }

  function prefersReducedMotion() {
    if (options.prefersReducedMotion) {
      return options.prefersReducedMotion();
    }

    return typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  }

  async function animatePendingDiceMovement(
    rolledState: GameState,
    startPosition: number,
  ): Promise<void> {
    const pendingMovement = rolledState.pendingMovement;
    if (
      pendingMovement?.cause !== "dice" ||
      pendingMovement.steps === undefined
    ) {
      throw new Error("Pergerakan dadu tidak tersedia setelah roll.");
    }

    const path = buildMovementPath(
      startPosition,
      pendingMovement.steps,
      board.length,
    );
    const runId = ++animationRunId;
    state.value = rolledState;
    movementAnimation.value = createPawnMovementAnimation(
      pendingMovement.playerId,
      path,
      prefersReducedMotion() ? 0 : hopDurationMs,
    );

    try {
      await nextTick();

      if (prefersReducedMotion()) {
        movementAnimation.value = {
          ...movementAnimation.value,
          currentTile: path.at(-1) ?? startPosition,
          currentStep: pendingMovement.steps,
          isFinalHop: true,
        };
      } else {
        if (options.dicePresentationMs) await delay(options.dicePresentationMs);
        for (let step = 1; step < path.length; step += 1) {
          if (runId !== animationRunId || !movementAnimation.value) {
            return;
          }

          movementAnimation.value = {
            ...movementAnimation.value,
            currentTile: path[step],
            currentStep: step,
            isFinalHop: step === path.length - 1,
          };
          await delay(hopDurationMs);
        }
      }

      if (runId === animationRunId && state.value?.phase === "moving") {
        state.value = resolvePendingMovement(state.value);
      }
    } catch (error) {
      if (state.value?.phase === "moving") {
        state.value = resolvePendingMovement(state.value);
      }
      throw error;
    } finally {
      if (runId === animationRunId) {
        movementAnimation.value = null;
      }
    }
  }

  async function throwDice() {
    if (!state.value) {
      throw new Error("Permainan belum dimulai.");
    }
    if (movementAnimation.value || state.value.phase !== "awaiting_roll") {
      throw new Error("Aksi dadu tidak tersedia saat ini.");
    }

    const player = currentPlayer.value;
    if (!player) {
      throw new Error("Pemain aktif tidak ditemukan.");
    }

    const dice = options.rollDice?.() ?? rollDice();
    const rolledState = dispatchGameAction(state.value, {
      id: actionId(state.value, "roll"),
      type: "ROLL_DICE",
      dice,
    });
    await animatePendingDiceMovement(rolledState, player.position);
  }

  function cancelMovementAnimation() {
    animationRunId += 1;
    if (animationTimer) {
      clearTimeout(animationTimer);
      animationTimer = null;
    }
    resolveAnimationTimer?.();
    resolveAnimationTimer = null;
    movementAnimation.value = null;

    if (state.value?.phase === "moving") {
      state.value = resolvePendingMovement(state.value);
    }
  }

  function buyPendingProperty() {
    if (!state.value || !pendingPropertyOffer.value) {
      throw new Error("Tidak ada penawaran properti aktif.");
    }
    const afterBuy = dispatchGameAction(state.value, {
      id: actionId(state.value, "buy-property"),
      type: "BUY_PROPERTY",
      propertyId: pendingPropertyOffer.value.property.id,
    });
    state.value = advancePostDestination(afterBuy);
  }

  function skipPendingProperty() {
    if (!state.value || !pendingPropertyOffer.value) {
      throw new Error("Tidak ada penawaran properti aktif.");
    }
    const afterSkip = dispatchGameAction(state.value, {
      id: actionId(state.value, "skip-property"),
      type: "SKIP_PROPERTY",
      propertyId: pendingPropertyOffer.value.property.id,
    });
    state.value = advancePostDestination(afterSkip);
  }

  function finishTurn() {
    if (!state.value) {
      throw new Error("Permainan belum dimulai.");
    }
    state.value = endTurn(state.value);
  }

  function finishPrisonTurn() {
    if (!state.value) {
      throw new Error("Permainan belum dimulai.");
    }
    state.value = endPrisonTurn(state.value);
  }

  function buildHouse(propertyId: string) {
    if (!state.value) throw new Error("Permainan belum dimulai.");
    state.value = dispatchGameAction(state.value, {
      id: actionId(state.value, `build-${propertyId}`),
      type: "BUILD_HOUSE",
      propertyId,
    });
  }

  function finishHousing() {
    if (!state.value) throw new Error("Permainan belum dimulai.");
    const next = dispatchGameAction(state.value, {
      id: actionId(state.value, "finish-housing"),
      type: "FINISH_HOUSING",
    });
    state.value = advancePostDestination(next);
  }

  function useToll(destination: number) {
    if (!state.value) throw new Error("Permainan belum dimulai.");
    const next = dispatchGameAction(state.value, {
      id: actionId(state.value, `toll-${destination}`),
      type: "USE_TOLL",
      destination,
    });
    state.value = advancePostDestination(next);
  }

  function skipToll() {
    if (!state.value) throw new Error("Permainan belum dimulai.");
    const next = dispatchGameAction(state.value, {
      id: actionId(state.value, "skip-toll"),
      type: "SKIP_TOLL",
    });
    state.value = advancePostDestination(next);
  }

  function useProtectionItem(cardId: string) {
    if (!state.value) throw new Error("Permainan belum dimulai.");
    const next = dispatchGameAction(state.value, {
      id: actionId(state.value, `use-item-${cardId}`),
      type: "USE_PROTECTION_ITEM",
      cardId,
    });
    state.value = advancePostDestination(next);
  }

  function skipProtectionItem() {
    if (!state.value) throw new Error("Permainan belum dimulai.");
    const next = dispatchGameAction(state.value, {
      id: actionId(state.value, "skip-item"),
      type: "SKIP_PROTECTION_ITEM",
    });
    state.value = advancePostDestination(next);
  }

  function liquidateAsset(propertyId: string, mode: "house" | "property") {
    if (!state.value) throw new Error("Permainan belum dimulai.");
    const next = dispatchGameAction(state.value, {
      id: actionId(state.value, `liquidate-${propertyId}-${mode}`),
      type: "LIQUIDATE_ASSET",
      propertyId,
      mode,
    });
    state.value = next.pendingPayment ? next : advancePostDestination(next);
  }

  function declareBankruptcy() {
    if (!state.value) throw new Error("Permainan belum dimulai.");
    const next = dispatchGameAction(state.value, {
      id: actionId(state.value, "bankrupt"),
      type: "DECLARE_BANKRUPTCY",
    });
    state.value = advancePostDestination(next);
  }

  function payPrisonBail() {
    if (!state.value) throw new Error("Permainan belum dimulai.");
    state.value = dispatchGameAction(state.value, {
      id: actionId(state.value, "bail"),
      type: "PAY_PRISON_BAIL",
    });
  }

  async function rollPrisonEscape() {
    if (!state.value) throw new Error("Permainan belum dimulai.");
    if (movementAnimation.value || state.value.phase !== "awaiting_prison_turn") {
      throw new Error("Aksi dadu penjara tidak tersedia saat ini.");
    }
    const player = currentPlayer.value;
    if (!player) {
      throw new Error("Pemain aktif tidak ditemukan.");
    }
    const dice = options.rollDice?.() ?? rollDice();
    const rolled = dispatchGameAction(state.value, {
      id: actionId(state.value, "prison-roll"),
      type: "ROLL_PRISON_ESCAPE",
      dice,
    });
    if (rolled.phase === "moving") {
      await animatePendingDiceMovement(rolled, player.position);
    } else {
      state.value = advancePostDestination(rolled);
    }
  }

  function drawCard() {
    if (!state.value) throw new Error("Permainan belum dimulai.");
    const drawn = dispatchGameAction(state.value, {
      id: actionId(state.value, "draw"),
      type: "DRAW_CARD",
    });
    state.value = advancePostDestination(drawn);
  }

  function rollDisasterDie() {
    if (!state.value) throw new Error("Permainan belum dimulai.");
    const rolled = dispatchGameAction(state.value, {
      id: actionId(state.value, "disaster-die"),
      type: "ROLL_DISASTER_DIE",
    });
    state.value = advancePostDestination(rolled);
  }

  function rollDestinyDie() {
    if (!state.value) throw new Error("Permainan belum dimulai.");
    const rolled = dispatchGameAction(state.value, {
      id: actionId(state.value, "destiny-die"),
      type: "ROLL_DESTINY_DIE",
    });
    state.value = advancePostDestination(rolled);
  }

  function useShortcutTicket(destination: number) {
    if (!state.value) throw new Error("Permainan belum dimulai.");
    const next = dispatchGameAction(state.value, {
      id: actionId(state.value, "shortcut"),
      type: "USE_SHORTCUT_TICKET",
      destination,
    });
    state.value = advancePostDestination(next);
  }

  function skipShortcutTicket() {
    if (!state.value) throw new Error("Permainan belum dimulai.");
    const next = dispatchGameAction(state.value, {
      id: actionId(state.value, "skip-shortcut"),
      type: "SKIP_SHORTCUT_TICKET",
    });
    state.value = advancePostDestination(next);
  }

  function usePungliExemption() {
    if (!state.value) throw new Error("Permainan belum dimulai.");
    const next = dispatchGameAction(state.value, {
      id: actionId(state.value, "pungli-exempt"),
      type: "USE_PUNGLI_EXEMPTION",
    });
    state.value = advancePostDestination(next);
  }

  function skipPungliExemption() {
    if (!state.value) throw new Error("Permainan belum dimulai.");
    const next = dispatchGameAction(state.value, {
      id: actionId(state.value, "skip-pungli-exempt"),
      type: "SKIP_PUNGLI_EXEMPTION",
    });
    state.value = advancePostDestination(next);
  }

  function useJailEscapeCard() {
    if (!state.value) throw new Error("Permainan belum dimulai.");
    state.value = dispatchGameAction(state.value, {
      id: actionId(state.value, "jail-card"),
      type: "USE_JAIL_ESCAPE_CARD",
    });
  }

  if (getCurrentScope()) {
    onScopeDispose(cancelMovementAnimation);
  }

  return {
    state,
    currentPlayer,
    movementAnimation,
    isAnimatingMovement,
    pendingPropertyOffer,
    startGame,
    throwDice,
    cancelMovementAnimation,
    buyPendingProperty,
    skipPendingProperty,
    finishTurn,
    finishPrisonTurn,
    buildHouse,
    finishHousing,
    useToll,
    skipToll,
    useProtectionItem,
    skipProtectionItem,
    liquidateAsset,
    declareBankruptcy,
    payPrisonBail,
    rollPrisonEscape,
    drawCard,
    rollDisasterDie,
    rollDestinyDie,
    useShortcutTicket,
    skipShortcutTicket,
    usePungliExemption,
    skipPungliExemption,
    useJailEscapeCard,
  };
}
