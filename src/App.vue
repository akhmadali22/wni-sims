<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted, onUnmounted, ref, watch } from "vue";
import GameBoard from "./components/GameBoard.vue";
import PlayerPanel from "./components/PlayerPanel.vue";
import DiceRoller from "./components/DiceRoller.vue";
import GameLog from "./components/GameLog.vue";
import GameSetup from "./components/GameSetup.vue";
import AssetDrawer from "./components/AssetDrawer.vue";
import CardDeckOverlay from "./components/CardDeckOverlay.vue";

const MultiplayerLobby = defineAsyncComponent(() =>
  trackedDynamicImport(() => import("./components/MultiplayerLobby.vue"), {
    id: "chunk:MultiplayerLobby",
    name: "MultiplayerLobby.vue",
    category: "dynamic-import",
    critical: false,
  }),
);

import { useAppInit } from "./composables/useAppInit";
import { trackedDynamicImport } from "./services/resourceLoaderTracker";
import InitialLoadingScreen from "./components/InitialLoadingScreen.vue";
import { useGame } from "./composables/useGame";
import { useMultiplayer } from "./composables/useMultiplayer";
import { PRISON_BAIL_FEE, TOLL_FEE } from "./config/economy";
import { MAX_PLAYERS, MIN_PLAYERS } from "./config/game";
import { board } from "./data/board";
import type { GlobalEventSnapshot } from "./types/game";
import { destinyCards } from "./data/destiny-cards";
import { properties, type PropertyDefinition } from "./data/properties";
import {
  calculateAssetLiquidationValue,
  getBuildablePropertyIds,
} from "./engine/GameEngine";
import { createPawnMovementAnimation, DICE_TOSS_DURATION_MS } from "./animation/pawnMovement";
import { collectNewBoardEvents, type BoardEventNotice } from "./utils/boardEvents";
import {
  bgmVolume,
  isBgmMuted,
  isSfxMuted,
  playBuySuccessSound,
  playDiceRollSound,
  playGainMoneySound,
  playLossMoneySound,
  playPawnHopSound,
  playTollTeleportSound,
  setBgmVolume,
  setSfxVolume,
  sfxVolume,
  startBgmLoop,
  stopBgmLoop,
  toggleBgmMute,
  toggleSfxMute,
} from "./audio/soundEffects";

type PlayMode = "select" | "single" | "multiplayer";

const appInit = useAppInit();

function handleBoardRendererError(error: unknown): void {
  const detail = error instanceof Error ? error.stack || error.message : String(error);
  appInit.failCriticalStage(
    "renderer-prep",
    "Papan 3D gagal diinisialisasi. Aktifkan WebGL atau gunakan browser/perangkat yang mendukung WebGL.",
    detail,
  );
}

const playMode = ref<PlayMode>("select");
const isLogOpen = ref(false);
const isAudioMenuOpen = ref(false);
const isCardInventoryOpen = ref(false);

const isPhone = navigator.maxTouchPoints > 0 &&
  /iPhone|iPod|Android.*Mobile|Windows Phone/i.test(navigator.userAgent);
const orientation = window.screen?.orientation as
  | (ScreenOrientation & { lock?: (value: string) => Promise<void> })
  | undefined;
let ownsFullscreen = false;
let ownsOrientation = false;
let orientationRequest = 0;

async function tryLockLandscapeOnMobile(): Promise<void> {
  if (!isPhone || !orientation?.lock) return;
  const request = ++orientationRequest;
  try {
    if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
      await document.documentElement.requestFullscreen();
      ownsFullscreen = true;
    }
    if (request === orientationRequest) {
      await orientation.lock("landscape");
      ownsOrientation = true;
    }
    if (request !== orientationRequest) tryUnlockOrientation();
  } catch {
    tryUnlockOrientation();
  }
}

function tryUnlockOrientation(): void {
  orientationRequest++;
  try {
    if (ownsOrientation) orientation?.unlock?.();
  } catch {
    // Abaikan jika tidak didukung
  }
  ownsOrientation = false;
  if (ownsFullscreen && document.fullscreenElement === document.documentElement) {
    void document.exitFullscreen().catch(() => {});
  }
  ownsFullscreen = false;
}

const {
  state,
  currentPlayer,
  movementAnimation,
  isAnimatingMovement,
  pendingPropertyOffer,
  startGame,
  throwDice,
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
} = useGame({ dicePresentationMs: DICE_TOSS_DURATION_MS });

const mp = useMultiplayer(DICE_TOSS_DURATION_MS);

const isMultiplayerPlaying = computed(
  () =>
    playMode.value === "multiplayer" &&
    Boolean(mp.gameState.value && mp.activeEnginePlayer.value),
);

const activeGameState = computed(() =>
  isMultiplayerPlaying.value ? mp.gameState.value : state.value,
);

const activeTurnPlayer = computed(() =>
  isMultiplayerPlaying.value ? mp.activeEnginePlayer.value : currentPlayer.value,
);

const isPlayingNow = computed(() =>
  Boolean(activeGameState.value && activeTurnPlayer.value),
);

const presentationBusy = computed(() => isMultiplayerPlaying.value
  ? mp.isAnimatingMovement.value
  : isAnimatingMovement.value);
const highlightedTileIndex = ref<number | null>(null);
const focusTileRequest = ref<{ tileIndex: number; seq: number } | null>(null);
let focusSeq = 0;

function handleFocusAssetTile(tileIndex: number) {
  highlightedTileIndex.value = tileIndex;
  focusSeq += 1;
  focusTileRequest.value = { tileIndex, seq: focusSeq };
}

function handleClearAssetHighlight() {
  highlightedTileIndex.value = null;
}

const destinyCardById = new Map(destinyCards.map((c) => [c.id, c]));

const myInventoryCards = computed(() => {
  const gs = activeGameState.value;
  if (!gs) return [];
  const targetPlayer = isMultiplayerPlaying.value
    ? gs.players.find((p) => p.id === mp.myEnginePlayerId.value) ?? activeTurnPlayer.value
    : activeTurnPlayer.value;
  if (!targetPlayer) return [];
  return targetPlayer.inventory.map((id) => {
    const card = destinyCardById.get(id);
    return {
      id,
      title: card?.title ?? `Kartu #${id}`,
      description: card?.description ?? "Kartu item tersimpan.",
    };
  });
});

const propertyDefById = new Map<string, PropertyDefinition>(
  properties.map((p) => [p.id, p]),
);

const canActNow = computed(() => {
  if (presentationBusy.value) return false;
  if (isMultiplayerPlaying.value) {
    return mp.isMyTurn.value && !mp.isGameActionPending.value;
  }
  return true;
});

const pendingDecision = computed(() => {
  if (presentationBusy.value) return null;
  return activeGameState.value?.pendingDecision ?? null;
});

const isHousingDecisionActive = computed(() => {
  const gs = activeGameState.value;
  if (!gs || presentationBusy.value) return false;
  return gs.phase === "resolving_housing" && gs.startBuildAvailable;
});

const buildableProperties = computed(() => {
  const gs = activeGameState.value;
  const actor = activeTurnPlayer.value;
  if (!gs || !actor || !isHousingDecisionActive.value) return [];
  const ids = getBuildablePropertyIds(gs, actor);
  return ids.flatMap((id) => {
    const def = propertyDefById.get(id);
    const propState = gs.propertyStates[id];
    if (!def || !propState) return [];
    const isOkbUpgrade = propState.housingLevel === 2;
    const cost = isOkbUpgrade ? def.buildingCost.okb : def.buildingCost.subsidy;
    const label = isOkbUpgrade
      ? "Upgrade OKB"
      : `Bangun Subsidi ${propState.housingLevel + 1}`;
    return [{ id, def, propState, isOkbUpgrade, cost, label, remainingCash: actor.cash - cost }];
  });
});

const liquidatableProperties = computed(() => {
  const gs = activeGameState.value;
  if (!gs || !gs.pendingPayment) return [];
  const actorId = gs.pendingPayment.payerId;
  return Object.entries(gs.propertyStates).flatMap(([id, propState]) => {
    if (propState.owner.kind !== "player" || propState.owner.playerId !== actorId) {
      return [];
    }
    const def = propertyDefById.get(id);
    if (!def) return [];
    const mode: "house" | "property" = propState.housingLevel > 0 ? "house" : "property";
    const recovery = calculateAssetLiquidationValue(def, propState, mode);
    if (recovery <= 0) return [];
    return [{
      id,
      def,
      propState,
      mode,
      recovery,
      actionLabel: mode === "house" ? "Jual Bangunan (50%)" : "Jual Tanah (50%)",
    }];
  });
});

const runnerUpPlayer = computed(() => {
  const gs = activeGameState.value;
  if (!gs?.runnerUpId) return null;
  return gs.players.find((p) => p.id === gs.runnerUpId) ?? null;
});
const financialFeedback = ref<{ id: string; text: string; positive: boolean }[]>([]);
let feedbackTimer: ReturnType<typeof setTimeout> | undefined;
const seenTransactions = new Set<string>();
const boardEvents = ref<BoardEventNotice[]>([]);
let boardEventTimer: ReturnType<typeof setTimeout> | undefined;
const seenEventLogs = new Set<string>();
const activeGlobalEvent = ref<GlobalEventSnapshot | null>(null);
const lastSeenGlobalEventId = ref<string | null>(null);
interface PovPopupNotice {
  id: string;
  playerId: string;
  playerName: string;
  playerColor: string;
  icon: string;
  title: string;
  detail: string;
  tone: "gain" | "loss" | "jail" | "toll" | "neutral";
  isLocalPov: boolean;
}
const povPopup = ref<PovPopupNotice | null>(null);
let povPopupTimer: ReturnType<typeof setTimeout> | undefined;
function clearFeedback() {
  clearTimeout(feedbackTimer);
  financialFeedback.value = [];
  clearTimeout(boardEventTimer);
  boardEvents.value = [];
  clearTimeout(povPopupTimer);
  povPopup.value = null;
}

function triggerPovPopup(notice: PovPopupNotice) {
  clearTimeout(povPopupTimer);
  povPopup.value = notice;
  povPopupTimer = setTimeout(() => {
    povPopup.value = null;
  }, 2600);
}

watch([activeGameState, presentationBusy], ([next, busy], [previous]) => {
  if (next && previous && next.revision !== previous.revision) {
    highlightedTileIndex.value = null;
  }
  if (!next || !previous || next.revision < previous.revision) {
    clearFeedback();
    seenTransactions.clear();
    next?.transactions.forEach(({ id }) => seenTransactions.add(id));
    seenEventLogs.clear();
    lastSeenGlobalEventId.value = next?.lastGlobalEvent?.id ?? null;
    activeGlobalEvent.value = null;
    if (next?.logs) {
      collectNewBoardEvents(next.logs, seenEventLogs, true);
    }
    return;
  }
  if (busy) return;
  const localActorId = isMultiplayerPlaying.value ? mp.myEnginePlayerId.value : null;
  // Deteksi masuk penjara atau dijemput ke pengadilan untuk POV popup
  for (const np of next.players) {
    const pp = previous.players.find((p) => p.id === np.id);
    if (pp && pp.status !== "jailed" && np.status === "jailed") {
      triggerPovPopup({
        id: `jail-${next.revision}-${np.id}`,
        playerId: np.id,
        playerName: np.name,
        playerColor: np.color,
        icon: "🚓",
        title: "DICIDUK MOBIL POLISI!",
        detail: `${np.name} dijemput keliling papan menuju Lapas`,
        tone: "jail",
        isLocalPov: !localActorId || localActorId === np.id,
      });
    } else if (pp && pp.position !== 27 && np.position === 27 && np.status !== "jailed") {
      triggerPovPopup({
        id: `court-${next.revision}-${np.id}`,
        playerId: np.id,
        playerName: np.name,
        playerColor: np.color,
        icon: "⚖️",
        title: "DIJEMPUT MOBIL JAKSA!",
        detail: `${np.name} dikawal menuju kotak Pengadilan`,
        tone: "loss",
        isLocalPov: !localActorId || localActorId === np.id,
      });
    }
  }
  if (
    next.lastGlobalEvent &&
    next.lastGlobalEvent.id !== lastSeenGlobalEventId.value
  ) {
    lastSeenGlobalEventId.value = next.lastGlobalEvent.id;
    activeGlobalEvent.value = next.lastGlobalEvent;
    playLossMoneySound();
  }
  const newEvents = collectNewBoardEvents(next.logs, seenEventLogs, false);
  if (newEvents.length) {
    clearTimeout(boardEventTimer);
    boardEvents.value = [...boardEvents.value, ...newEvents].slice(-2);
    boardEventTimer = setTimeout(() => {
      boardEvents.value = [];
    }, 3200);
  }
  const entries = next.transactions.flatMap(({ id, amount, payerId, payeeId }) => {
    if (seenTransactions.has(id)) return [];
    seenTransactions.add(id);
    const money = `Rp${amount.toLocaleString("id-ID")}`;
    return next.players.flatMap(({ id: playerId, name }) => {
      if (playerId !== payerId && playerId !== payeeId) return [];
      const positive = playerId === payeeId;
      return [{ id: `${id}:${playerId}`, text: `${name} ${positive ? "+" : "−"}${money}`, positive }];
    });
  });
  if (!entries.length) return;
  if (entries.some((e) => e.positive)) {
    playGainMoneySound();
  } else {
    playLossMoneySound();
  }
  clearTimeout(feedbackTimer);
  financialFeedback.value = [...financialFeedback.value, ...entries].slice(-4);
  feedbackTimer = setTimeout(clearFeedback, 2500);

  // Tampilkan POV Pop-up ekspresif untuk transaksi utama pemain bersangkutan
  const latestTx = next.transactions[next.transactions.length - 1];
  if (latestTx) {
    const affectedId =
      latestTx.payerId !== "state" ? latestTx.payerId : latestTx.payeeId;
    const affectedPlayer = next.players.find((p) => p.id === affectedId);
    if (affectedPlayer) {
      const moneyText = `Rp${latestTx.amount.toLocaleString("id-ID")}`;
      const isGain = latestTx.payeeId === affectedPlayer.id;
      const reasonMeta: Record<string, { icon: string; title: string; tone: PovPopupNotice["tone"] }> = {
        start_salary: { icon: "💰", title: "GAJI MELEWATI START!", tone: "gain" },
        buy_property: { icon: "👑", title: "KOTA BERHASIL DIBELI!", tone: "neutral" },
        toll_usage: { icon: "🛣️", title: "MELINTAS JALAN TOL!", tone: "toll" },
        tol_fee: { icon: "🛣️", title: "MELINTAS JALAN TOL!", tone: "toll" },
        disaster_card: { icon: "⚠️", title: "KENA MUSIBAH!", tone: "loss" },
        destiny_gain: { icon: "✦", title: "BERKAH TAKDIR!", tone: "gain" },
        destiny_transfer: { icon: "✦", title: isGain ? "BERKAH TAKDIR!" : "UJIAN TAKDIR!", tone: isGain ? "gain" : "loss" },
        destiny_card: { icon: "✦", title: isGain ? "BERKAH TAKDIR!" : "UJIAN TAKDIR!", tone: isGain ? "gain" : "loss" },
        property_rent: { icon: "🏠", title: "BAYAR SEWA KOTA!", tone: "loss" },
        pungli_parking: { icon: "🚧", title: "PARKIRAN PUNGLI!", tone: "loss" },
        annual_tax: { icon: "🧾", title: "PAJAK TAHUNAN!", tone: "loss" },
        traffic_fine: { icon: "🚨", title: "KENA TILANG!", tone: "loss" },
      };
      const meta = reasonMeta[latestTx.reason];
      if (meta) {
        triggerPovPopup({
          id: `tx-${latestTx.id}`,
          playerId: affectedPlayer.id,
          playerName: affectedPlayer.name,
          playerColor: affectedPlayer.color,
          icon: meta.icon,
          title: meta.title,
          detail: `${affectedPlayer.name} ${isGain ? "+" : "−"}${moneyText}`,
          tone: meta.tone,
          isLocalPov: !localActorId || localActorId === affectedPlayer.id,
        });
      }
    }
  }
}, { flush: "post" });

watch(isPlayingNow, (playing) => {
  if (!playing) {
    tryUnlockOrientation();
    stopBgmLoop();
  } else if (!isBgmMuted.value && bgmVolume.value > 0) {
    startBgmLoop();
  }
});

watch(
  () => appInit.isReady.value,
  (ready) => {
    if (ready) {
      window.__wniDismissPrebootLoader?.();
    }
  },
  { immediate: true },
);

onMounted(() => {
  void appInit.runInitialization(false);
});

onUnmounted(() => {
  appInit.dispose();
  tryUnlockOrientation();
  stopBgmLoop();
  clearFeedback();
});

const activePropertyOffer = computed(() => {
  if (isMultiplayerPlaying.value) {
    if (mp.isAnimatingMovement.value) return null;
    return mp.pendingPropertyOffer.value;
  }
  if (!pendingPropertyOffer.value) return null;
  return {
    ...pendingPropertyOffer.value,
    isActorMe: true,
  };
});

const isDiceDisabled = computed(() => {
  const gs = activeGameState.value;
  if (!gs || gs.phase !== "awaiting_roll") return true;
  if (isMultiplayerPlaying.value) {
    return (
      !mp.isMyTurn.value ||
      mp.isGameActionPending.value ||
      mp.isAnimatingMovement.value
    );
  }
  return isAnimatingMovement.value;
});

function handleRollDice() {
  startBgmLoop();
  playDiceRollSound();
  if (isMultiplayerPlaying.value) {
    void mp.throwMultiplayerDice();
    return;
  }
  void throwDice();
}

function handleBuyProperty() {
  playBuySuccessSound();
  if (isMultiplayerPlaying.value) {
    void mp.buyMultiplayerProperty();
    return;
  }
  buyPendingProperty();
}

function handleSkipProperty() {
  if (isMultiplayerPlaying.value) {
    void mp.skipMultiplayerProperty();
    return;
  }
  skipPendingProperty();
}

function handleFinishTurn() {
  if (isMultiplayerPlaying.value) {
    void mp.finishMultiplayerTurn();
    return;
  }
  finishTurn();
}

function handleFinishPrisonTurn() {
  if (isMultiplayerPlaying.value) {
    void mp.finishMultiplayerPrisonTurn();
    return;
  }
  finishPrisonTurn();
}

function handleBuildHouse(propertyId: string) {
  playBuySuccessSound();
  if (isMultiplayerPlaying.value) {
    void mp.buildMultiplayerHouse(propertyId);
    return;
  }
  buildHouse(propertyId);
}

function handleFinishHousing() {
  if (isMultiplayerPlaying.value) {
    void mp.finishMultiplayerHousing();
    return;
  }
  finishHousing();
}

const previewTolDest = ref<number | null>(null);

watch(
  () => pendingDecision.value?.kind === "use_tol" ? pendingDecision.value.tolDestinations : null,
  (dests) => {
    if (dests && dests.length > 0) {
      previewTolDest.value = dests[0];
      handleFocusAssetTile(dests[0]);
    } else {
      previewTolDest.value = null;
    }
  },
);

function selectTolPreview(dest: number) {
  previewTolDest.value = dest;
  handleFocusAssetTile(dest);
}

function formatTolOptionLabel(dest: number): string {
  const tile = board[dest];
  if (!tile) return `Petak #${dest + 1}`;
  const island = tile.island ? `Pulau ${tile.island}` : "";
  return `${tile.name} ${island ? `(${island} · #${dest + 1})` : `(#${dest + 1})`}`;
}

watch(
  () =>
    (isMultiplayerPlaying.value
      ? mp.movementAnimation.value
      : movementAnimation.value)?.currentStep,
  (step) => {
    if (step === undefined || step <= 0) return;
    const anim = isMultiplayerPlaying.value
      ? mp.movementAnimation.value
      : movementAnimation.value;
    playPawnHopSound(Boolean(anim?.isFinalHop));
  },
);

function handleUseToll(destination: number) {
  playTollTeleportSound();
  previewTolDest.value = null;
  if (isMultiplayerPlaying.value) {
    void mp.useMultiplayerToll(destination);
    return;
  }
  useToll(destination);
}

function handleSkipToll() {
  if (isMultiplayerPlaying.value) {
    void mp.skipMultiplayerToll();
    return;
  }
  skipToll();
}

function handleUseProtectionItem(cardId: string) {
  if (isMultiplayerPlaying.value) {
    void mp.useMultiplayerProtectionItem(cardId);
    return;
  }
  useProtectionItem(cardId);
}

function handleSkipProtectionItem() {
  if (isMultiplayerPlaying.value) {
    void mp.skipMultiplayerProtectionItem();
    return;
  }
  skipProtectionItem();
}

function handleLiquidateAsset(propertyId: string, mode: "house" | "property") {
  if (isMultiplayerPlaying.value) {
    void mp.liquidateMultiplayerAsset(propertyId, mode);
    return;
  }
  liquidateAsset(propertyId, mode);
}

function handleDeclareBankruptcy() {
  if (isMultiplayerPlaying.value) {
    void mp.declareMultiplayerBankruptcy();
    return;
  }
  declareBankruptcy();
}

function handlePayPrisonBail() {
  if (isMultiplayerPlaying.value) {
    void mp.payMultiplayerPrisonBail();
    return;
  }
  payPrisonBail();
}

function handleRollPrisonEscape() {
  if (isMultiplayerPlaying.value) {
    void mp.rollMultiplayerPrisonEscape();
    return;
  }
  rollPrisonEscape();
}

function handleDrawCard() {
  if (isMultiplayerPlaying.value) {
    void mp.drawMultiplayerCard();
    return;
  }
  drawCard();
}

function handleRollDisasterDie() {
  if (isMultiplayerPlaying.value) {
    void mp.rollMultiplayerDisasterDie();
    return;
  }
  rollDisasterDie();
}

function handleRollDestinyDie() {
  if (isMultiplayerPlaying.value) {
    void mp.rollMultiplayerDestinyDie();
    return;
  }
  rollDestinyDie();
}

const shortcutDest = ref<number>(0);

watch(
  () => pendingDecision.value?.kind === "use_shortcut_ticket",
  (active) => {
    if (active) {
      shortcutDest.value = 0;
      handleFocusAssetTile(0);
    }
  },
);

function selectShortcutPreview(dest: number) {
  shortcutDest.value = dest;
  handleFocusAssetTile(dest);
}

function handleUseShortcutTicket(dest: number) {
  playTollTeleportSound();
  if (isMultiplayerPlaying.value) {
    void mp.useMultiplayerShortcutTicket(dest);
    return;
  }
  useShortcutTicket(dest);
}

function handleSkipShortcutTicket() {
  if (isMultiplayerPlaying.value) {
    void mp.skipMultiplayerShortcutTicket();
    return;
  }
  skipShortcutTicket();
}

function handleUsePungliExemption() {
  playBuySuccessSound();
  if (isMultiplayerPlaying.value) {
    void mp.useMultiplayerPungliExemption();
    return;
  }
  usePungliExemption();
}

function handleSkipPungliExemption() {
  if (isMultiplayerPlaying.value) {
    void mp.skipMultiplayerPungliExemption();
    return;
  }
  skipPungliExemption();
}

function handleUseJailEscapeCard() {
  playBuySuccessSound();
  if (isMultiplayerPlaying.value) {
    void mp.useMultiplayerJailEscapeCard();
    return;
  }
  useJailEscapeCard();
}

async function handleLeaveMultiplayerGame() {
  await mp.leaveRoom();
}

function enterSinglePlayer() {
  playMode.value = "single";
}

function enterMultiplayer() {
  playMode.value = "multiplayer";
}

function backToModeSelect() {
  mp.disconnectFromServer();
  playMode.value = "select";
}

if (import.meta.env.DEV) {
  onMounted(() => {
    const params = new URLSearchParams(window.location.search);
    if (!params.has("autoStart")) return;

    const count = Number.parseInt(params.get("autoStart") || "", 10);
    const playerCount = Number.isNaN(count)
      ? MIN_PLAYERS
      : Math.min(MAX_PLAYERS, Math.max(MIN_PLAYERS, count));
    enterSinglePlayer();
    startGame(["Andi", "Budi", "Citra", "Dewi", "Eko"].slice(0, playerCount));

    const initial = state.value;
    if (!initial) return;
    const tile = Number.parseInt(params.get("tile") ?? "", 10);
    if (tile >= 0 && tile < board.length) {
      state.value = {
        ...initial,
        players: initial.players.map((player) => ({ ...player, position: tile })),
      };
    }

    if (params.has("testHop")) {
      const step = Number.parseInt(params.get("testHop") || "3", 10);
      if (step >= 0 && step <= 4) {
        const preview = createPawnMovementAnimation(
          initial.players[0].id,
          [0, 1, 2, 3, 4],
        );
        movementAnimation.value = {
          ...preview,
          currentStep: step,
          currentTile: preview.path[step],
          isFinalHop: step === preview.totalSteps,
        };
      }
    }
  });
}
</script>

<template>
  <InitialLoadingScreen
    :visible="!appInit.isReady.value"
    :stage="appInit.stage.value"
    :status-message="appInit.statusMessage.value"
    :progress="appInit.progress.value"
    :error-message="appInit.errorMessage.value"
    :error-detail="appInit.errorDetail.value"
    :can-retry="true"
    :is-retrying="appInit.isRetrying.value"
    version-label="v0.0.0"
    @retry="void appInit.retryInitialization()"
  />

  <main
    class="app"
    :class="{ 'app--playing': Boolean(activeGameState && activeTurnPlayer) }"
  >
    <header v-if="!activeGameState" class="app-header">
      <div class="brand-block">
        <span class="brand-kicker">Permainan bertahan hidup ekonomi</span>
        <h1>WNI Simulator</h1>
        <p>Lima pulau, satu perjalanan penuh kejutan.</p>
      </div>
    </header>

    <!-- Pilihan Mode Awal: Single-Player vs Multiplayer LAN -->
    <section
      v-if="!activeGameState && playMode === 'select'"
      class="mode-select panel"
      aria-labelledby="mode-select-title"
    >
      <span class="panel-kicker">Pilih Mode Permainan</span>
      <h2 id="mode-select-title">Bagaimana Anda Ingin Bermain?</h2>
      <p class="mode-select-intro">
        Mainkan secara bergantian di satu perangkat atau hubungkan beberapa
        perangkat melalui Wi-Fi / LAN lokal.
      </p>

      <div class="mode-cards">
        <article class="mode-card">
          <h3>Single-Player / Lokal</h3>
          <p>
            Bermain bersama dalam satu layar (pass &amp; play) tanpa memerlukan
            server jaringan.
          </p>
          <button type="button" @click="enterSinglePlayer">
            Main Single-Player
          </button>
        </article>

        <article class="mode-card mode-card--lan">
          <h3>Multiplayer LAN</h3>
          <p>
            Buat room atau gabung ke room teman pada jaringan Wi-Fi/LAN yang
            sama dengan sinkronisasi real-time.
          </p>
          <button type="button" @click="enterMultiplayer">
            Main Multiplayer LAN
          </button>
        </article>
      </div>
    </section>

    <!-- Mode Single-Player (Tetap utuh) -->
    <template v-else-if="!activeGameState && playMode === 'single'">
      <div class="mode-back-bar">
        <button
          type="button"
          class="secondary-button"
          @click="backToModeSelect"
        >
          Kembali ke Pilihan Mode
        </button>
      </div>
      <GameSetup @start="(names, avatars) => { startGame(names, avatars); void tryLockLandscapeOnMobile(); }" />
    </template>

    <!-- Mode Multiplayer LAN: Create Room / Join Room / Lobby -->
    <MultiplayerLobby
      v-else-if="!activeGameState && playMode === 'multiplayer'"
      :server-url="mp.serverUrl.value"
      :connection-status="mp.connectionStatus.value"
      :connection-error="mp.connectionError.value"
      :action-error="mp.actionError.value"
      :is-submitting="mp.isSubmitting.value"
      :available-rooms="mp.availableRooms.value"
      :current-room="mp.currentRoom.value"
      :current-player-id="mp.currentPlayerId.value"
      :is-host="mp.isHost.value"
      :can-start-game="mp.canStartGame.value"
      :start-disabled-reason="mp.startDisabledReason.value"
      @back="backToModeSelect"
      @connect="mp.connectToServer"
      @refresh-rooms="mp.refreshRooms"
      @create-room="mp.createRoom"
      @join-room="mp.joinRoom"
      @leave-room="mp.leaveRoom"
      @toggle-ready="mp.setReady"
      @start-room="mp.startRoom"
    />

    <!-- Layar Permainan Aktif (Single-Player & Multiplayer LAN) -->
    <div v-else-if="activeGameState && activeTurnPlayer" class="layout">
      <div class="main-column">
        <GameBoard
          @renderer-error="handleBoardRendererError"
          :players="activeGameState.players"
          :movement-animation="
            isMultiplayerPlaying ? mp.movementAnimation.value : movementAnimation
          "
          :property-states="activeGameState.propertyStates"
          :active-player-id="activeTurnPlayer.id"
          :dice="activeGameState.dice"
          :phone="isPhone"
          :focus-tile-request="focusTileRequest"
          :highlighted-tile-index="highlightedTileIndex"
          @landscape="tryLockLandscapeOnMobile"
        >
          <!-- Top HUD: Brand + LAN Badge + Player Strip -->
          <template #top-hud>
            <div class="hud-brand-pill">
              <strong>WNI Simulator</strong>
              <span class="hud-turn-chip">
                Giliran {{ activeGameState.turnNumber }}
              </span>
              <template v-if="isMultiplayerPlaying && mp.currentRoom.value">
                <span class="mp-hud-badge">
                  LAN · {{ mp.currentRoom.value.code }}
                </span>
                <span
                  class="mp-hud-conn"
                  :class="{
                    'mp-hud-conn--online':
                      mp.connectionStatus.value === 'connected',
                  }"
                >
                  {{
                    mp.connectionStatus.value === "connected"
                      ? "●"
                      : "○"
                  }}
                </span>
                <button
                  type="button"
                  class="hud-leave-btn"
                  :disabled="mp.isSubmitting.value"
                  @click="handleLeaveMultiplayerGame"
                >
                  Keluar
                </button>
              </template>
            </div>

            <PlayerPanel
              :players="activeGameState.players"
              :current-player-id="activeTurnPlayer.id"
              :property-states="activeGameState.propertyStates"
            />
          </template>

          <!-- Top-right action: Kartu Saya + Audio Settings + Riwayat / Log toggle -->
          <template #top-actions>
            <div class="audio-menu-anchor">
              <button
                type="button"
                class="hud-pill-btn"
                :class="{ 'is-active': isCardInventoryOpen }"
                :aria-expanded="isCardInventoryOpen"
                aria-label="Lihat kartu Takdir dan Musibah"
                @click="isCardInventoryOpen = !isCardInventoryOpen"
              >
                <span>🃏 Kartu</span>
                <small>{{ myInventoryCards.length }}</small>
              </button>

              <div
                v-if="isCardInventoryOpen"
                class="audio-popover"
                style="width: 280px"
                role="dialog"
                aria-label="Kartu yang dimiliki"
              >
                <div class="audio-popover__row">
                  <strong>Kartu Tersimpan ({{ myInventoryCards.length }})</strong>
                  <button
                    type="button"
                    class="audio-mute-chip"
                    @click="isCardInventoryOpen = false"
                  >
                    Tutup
                  </button>
                </div>
                <div v-if="myInventoryCards.length === 0" class="audio-popover__label">
                  <small>Belum ada kartu item tersimpan.</small>
                </div>
                <ul v-else class="inventory-chips" style="list-style:none;margin:0;padding:0;display:grid;gap:6px;max-height:180px;overflow-y:auto;">
                  <li
                    v-for="(card, idx) in myInventoryCards"
                    :key="`${card.id}-${idx}`"
                    style="padding:7px 9px;border-radius:10px;background:#f2f8f4;border:1px solid rgba(22,121,86,0.2);font-size:11.5px;"
                  >
                    <strong style="display:block;color:#12563d;">{{ card.title }}</strong>
                    <span style="color:#435e50;">{{ card.description }}</span>
                  </li>
                </ul>
                <div
                  v-if="activeGameState.lastDrawnCard"
                  style="border-top:1px solid rgba(22,48,36,0.12);padding-top:8px;display:grid;gap:2px;"
                >
                  <small style="font-weight:800;color:#4f6c5d;">KARTU TERAKHIR DITARIK</small>
                  <strong style="font-size:12px;">{{ activeGameState.lastDrawnCard.title }}</strong>
                  <small style="color:#435e50;">{{ activeGameState.lastDrawnCard.subtypeLabel }} · {{ activeGameState.lastDrawnCard.description }}</small>
                </div>
              </div>
            </div>
            <div class="audio-menu-anchor">
              <button
                type="button"
                class="hud-pill-btn"
                :class="{ 'is-active': isAudioMenuOpen || (!isSfxMuted && !isBgmMuted) }"
                :aria-expanded="isAudioMenuOpen"
                aria-label="Pengaturan audio dan volume"
                title="Pengaturan Audio (BGM & SFX)"
                @click="isAudioMenuOpen = !isAudioMenuOpen"
              >
                <span>{{ isSfxMuted && isBgmMuted ? "🔇" : "🔊" }}</span>
                <span>Audio</span>
              </button>

              <div
                v-if="isAudioMenuOpen"
                class="audio-popover"
                role="dialog"
                aria-label="Konfigurasi volume suara"
              >
                <div class="audio-popover__row">
                  <div class="audio-popover__label">
                    <strong>Musik Latar (BGM)</strong>
                    <small>{{ isBgmMuted ? "Mati" : `${Math.round(bgmVolume * 100)}%` }}</small>
                  </div>
                  <button
                    type="button"
                    class="audio-mute-chip"
                    @click="toggleBgmMute()"
                  >
                    {{ isBgmMuted ? "Nyalakan" : "Bisu" }}
                  </button>
                </div>
                <input
                  type="range"
                  min="0"
                  max="100"
                  :value="Math.round(bgmVolume * 100)"
                  aria-label="Volume musik latar"
                  class="audio-slider"
                  @input="setBgmVolume(Number(($event.target as HTMLInputElement).value) / 100)"
                />

                <div class="audio-popover__row">
                  <div class="audio-popover__label">
                    <strong>Efek Suara (SFX)</strong>
                    <small>{{ isSfxMuted ? "Mati" : `${Math.round(sfxVolume * 100)}%` }}</small>
                  </div>
                  <button
                    type="button"
                    class="audio-mute-chip"
                    @click="toggleSfxMute()"
                  >
                    {{ isSfxMuted ? "Nyalakan" : "Bisu" }}
                  </button>
                </div>
                <input
                  type="range"
                  min="0"
                  max="100"
                  :value="Math.round(sfxVolume * 100)"
                  aria-label="Volume efek suara"
                  class="audio-slider"
                  @input="setSfxVolume(Number(($event.target as HTMLInputElement).value) / 100)"
                />
              </div>
            </div>
            <button
              type="button"
              class="hud-pill-btn"
              :class="{ 'is-active': isLogOpen }"
              :aria-expanded="isLogOpen"
              aria-label="Buka riwayat permainan"
              @click="isLogOpen = !isLogOpen"
            >
              <span>Riwayat</span>
              <small>{{ activeGameState.logs.length }}</small>
            </button>
          </template>

          <!-- Bottom-Center Floating Action Dock -->
          <template #bottom-dock>
            <div class="action-dock">
              <ul class="financial-feedback" aria-live="polite" aria-atomic="false">
                <li v-for="entry in financialFeedback" :key="entry.id" :class="{ 'is-income': entry.positive }">
                  {{ entry.text }}
                </li>
              </ul>
              <p
                v-if="isMultiplayerPlaying && mp.actionError.value"
                class="mp-action-error"
                role="alert"
              >
                {{ mp.actionError.value }}
              </p>

              <!-- Tawaran Beli Properti -->
              <section
                v-if="activePropertyOffer"
                class="dock-property-offer"
                aria-label="Opsi beli properti"
              >
                <div class="dock-property-copy">
                  <span class="property-offer-kicker">Properti Tersedia</span>
                  <strong>{{ activePropertyOffer.property.name }}</strong>
                  <small>
                    {{ activePropertyOffer.property.island }} · Harga
                    <b>
                      Rp{{
                        activePropertyOffer.property.price.toLocaleString(
                          "id-ID",
                        )
                      }}
                    </b>
                    · Sewa
                    <b>
                      Rp{{
                        activePropertyOffer.property.rent.empty.toLocaleString(
                          "id-ID",
                        )
                      }}
                    </b>
                    · Sisa
                    <b>
                      Rp{{
                        (
                          activePropertyOffer.actor.cash -
                          activePropertyOffer.property.price
                        ).toLocaleString("id-ID")
                      }}
                    </b>
                  </small>
                </div>

                <div
                  v-if="activePropertyOffer.isActorMe"
                  class="property-offer-actions"
                >
                  <button
                    v-if="activeTurnPlayer.inventory.includes('42')"
                    class="buy-property-button"
                    type="button"
                    :disabled="
                      isMultiplayerPlaying && mp.isGameActionPending.value
                    "
                    @click="handleUseJailEscapeCard"
                  >
                    Gunakan Surat Bebas Penjara
                  </button>
                  <button
                    class="buy-property-button"
                    type="button"
                    :disabled="
                      isMultiplayerPlaying && mp.isGameActionPending.value
                    "
                    @click="handleBuyProperty"
                  >
                    Beli Properti
                  </button>
                  <button
                    class="secondary-button skip-property-button"
                    type="button"
                    :disabled="
                      isMultiplayerPlaying && mp.isGameActionPending.value
                    "
                    @click="handleSkipProperty"
                  >
                    Lewati
                  </button>
                </div>
                <p v-else class="mp-waiting-decision">
                  Menunggu keputusan {{ activePropertyOffer.actor.name }}…
                </p>
              </section>

              <!-- Opsi Bangun Rumah setelah melewati START -->
              <section
                v-else-if="isHousingDecisionActive"
                class="dock-property-offer dock-context-card"
                aria-label="Opsi bangun rumah"
              >
                <div class="dock-property-copy">
                  <span class="property-offer-kicker">Kesempatan Bangun (START)</span>
                  <strong>Pilih properti untuk dibangun</strong>
                  <small>
                    Kas: <b>Rp{{ activeTurnPlayer.cash.toLocaleString("id-ID") }}</b>
                  </small>
                </div>
                <div v-if="canActNow" class="context-action-list">
                  <button
                    v-for="item in buildableProperties"
                    :key="item.id"
                    type="button"
                    class="context-chip-btn"
                    :disabled="item.remainingCash < 0"
                    @click="handleBuildHouse(item.id)"
                  >
                    {{ item.def.name }} · {{ item.label }} (Rp{{ item.cost.toLocaleString("id-ID") }} → Sisa Rp{{ item.remainingCash.toLocaleString("id-ID") }})
                  </button>
                  <button
                    type="button"
                    class="secondary-button"
                    @click="handleFinishHousing"
                  >
                    Selesai Membangun
                  </button>
                </div>
                <p v-else class="mp-waiting-decision">Menunggu pembangunan…</p>
              </section>

              <!-- Opsi Gerbang Tol (dengan Preview & Hint Arah Tujuan) -->
              <section
                v-else-if="pendingDecision?.kind === 'use_tol'"
                class="dock-property-offer dock-context-card"
                aria-label="Opsi Gerbang Tol"
              >
                <div class="dock-property-copy">
                  <span class="property-offer-kicker">Gerbang Tol · Pilih Tujuan</span>
                  <strong>
                    {{
                      previewTolDest !== null
                        ? `Preview Arah: ${formatTolOptionLabel(previewTolDest)}`
                        : `Pilih tujuan Tol (Biaya Rp${TOLL_FEE.toLocaleString("id-ID")})`
                    }}
                  </strong>
                  <small>
                    Biaya Rp{{ TOLL_FEE.toLocaleString("id-ID") }} · Sisa kas jika pindah:
                    <b>Rp{{ (activeTurnPlayer.cash - TOLL_FEE).toLocaleString("id-ID") }}</b>
                  </small>
                </div>
                <div v-if="canActNow" class="context-action-list">
                  <button
                    v-for="dest in pendingDecision.tolDestinations ?? []"
                    :key="dest"
                    type="button"
                    class="context-chip-btn"
                    :class="{ 'context-chip-btn--selected': previewTolDest === dest }"
                    :disabled="activeTurnPlayer.cash < TOLL_FEE"
                    @mouseenter="selectTolPreview(dest)"
                    @click="selectTolPreview(dest)"
                  >
                    {{ formatTolOptionLabel(dest) }}
                  </button>
                  <button
                    v-if="previewTolDest !== null"
                    type="button"
                    class="buy-property-button"
                    :disabled="activeTurnPlayer.cash < TOLL_FEE"
                    @click="handleUseToll(previewTolDest)"
                  >
                    Konfirmasi ke {{ board[previewTolDest]?.island ?? `Petak #${previewTolDest + 1}` }}
                  </button>
                  <button
                    type="button"
                    class="secondary-button"
                    @click="handleSkipToll"
                  >
                    Lewati Tol
                  </button>
                </div>
                <p v-else class="mp-waiting-decision">Menunggu keputusan Tol…</p>
              </section>

              <!-- Opsi Ambil Kartu Takdir / Musibah -->
              <section
                v-else-if="pendingDecision?.kind === 'draw_card'"
                class="dock-property-offer dock-context-card"
                aria-label="Ambil kartu"
              >
                <div class="dock-property-copy">
                  <span class="property-offer-kicker">
                    {{ pendingDecision.cardDeck === "disaster" ? "Petak Musibah" : "Petak Takdir" }}
                  </span>
                  <strong>
                    Klik dek kartu {{ pendingDecision.cardDeck === "disaster" ? "Musibah" : "Takdir" }} di papan atau tombol di bawah
                  </strong>
                </div>
                <div v-if="canActNow" class="context-action-list">
                  <button
                    type="button"
                    class="buy-property-button"
                    @click="handleDrawCard"
                  >
                    Ambil Kartu {{ pendingDecision.cardDeck === "disaster" ? "Musibah" : "Takdir" }}
                  </button>
                </div>
                <p v-else class="mp-waiting-decision">
                  Menunggu pemain mengambil kartu…
                </p>
              </section>

              <!-- Fallback Dock: Lempar Dadu Nasib Musibah / Takdir -->
              <section
                v-else-if="pendingDecision?.kind === 'roll_disaster_die' || pendingDecision?.kind === 'roll_destiny_die'"
                class="dock-property-offer dock-context-card"
                :class="{ 'dock-context-card--danger': pendingDecision.kind === 'roll_disaster_die' }"
                aria-label="Lempar dadu nasib kartu"
              >
                <div class="dock-property-copy">
                  <span class="property-offer-kicker">
                    {{ pendingDecision.kind === "roll_disaster_die" ? "Kartu Musibah" : "Kartu Takdir" }}
                  </span>
                  <strong>{{ pendingDecision.cardTitle }}</strong>
                  <small>Lempar satu dadu untuk menentukan nasib.</small>
                </div>
                <div v-if="canActNow" class="context-action-list">
                  <button
                    type="button"
                    :class="pendingDecision.kind === 'roll_disaster_die' ? 'danger-button' : 'buy-property-button'"
                    @click="pendingDecision.kind === 'roll_disaster_die' ? handleRollDisasterDie() : handleRollDestinyDie()"
                  >
                    🎲 Lempar Satu Dadu
                  </button>
                </div>
                <p v-else class="mp-waiting-decision">Menunggu lemparan dadu nasib…</p>
              </section>

              <!-- Opsi Tiket Jalan Pintas di Parkiran Pungli -->
              <section
                v-else-if="pendingDecision?.kind === 'use_shortcut_ticket'"
                class="dock-property-offer dock-context-card"
                aria-label="Opsi Tiket Jalan Pintas"
              >
                <div class="dock-property-copy">
                  <span class="property-offer-kicker">Tiket Jalan Pintas · Parkiran Pungli</span>
                  <strong>{{ formatTolOptionLabel(shortcutDest) }}</strong>
                  <small>{{ pendingDecision.cardDescription }}</small>
                </div>
                <div v-if="canActNow" class="context-action-list">
                  <select
                    :value="shortcutDest"
                    aria-label="Pilih petak tujuan jalan pintas"
                    class="context-chip-btn"
                    @change="selectShortcutPreview(Number(($event.target as HTMLSelectElement).value))"
                  >
                    <option
                      v-for="tile in board.filter((t) => t.type !== 'pungli')"
                      :key="tile.index"
                      :value="tile.index"
                    >
                      #{{ tile.index + 1 }} · {{ tile.name }}{{ tile.island ? ` (${tile.island})` : "" }}
                    </option>
                  </select>
                  <button
                    type="button"
                    class="buy-property-button"
                    @click="handleUseShortcutTicket(shortcutDest)"
                  >
                    Gunakan ke {{ board[shortcutDest]?.name ?? `Petak #${shortcutDest + 1}` }}
                  </button>
                  <button
                    type="button"
                    class="secondary-button"
                    @click="handleSkipShortcutTicket"
                  >
                    Simpan Tiket
                  </button>
                </div>
                <p v-else class="mp-waiting-decision">Menunggu keputusan Tiket Jalan Pintas…</p>
              </section>

              <!-- Opsi Kartu Bebas Parkir di Parkiran Pungli -->
              <section
                v-else-if="pendingDecision?.kind === 'use_pungli_exemption'"
                class="dock-property-offer dock-context-card"
                aria-label="Opsi Kartu Bebas Parkir"
              >
                <div class="dock-property-copy">
                  <span class="property-offer-kicker">Parkiran Pungli</span>
                  <strong>{{ pendingDecision.cardTitle }}</strong>
                  <small>{{ pendingDecision.cardDescription }}</small>
                </div>
                <div v-if="canActNow" class="context-action-list">
                  <button
                    type="button"
                    class="buy-property-button"
                    @click="handleUsePungliExemption"
                  >
                    Gunakan Bebas Parkir (Gratis)
                  </button>
                  <button
                    type="button"
                    class="secondary-button"
                    @click="handleSkipPungliExemption"
                  >
                    Bayar Rp500.000
                  </button>
                </div>
                <p v-else class="mp-waiting-decision">Menunggu keputusan Bebas Parkir…</p>
              </section>

              <!-- Opsi Item Perlindungan Musibah -->
              <section
                v-else-if="pendingDecision?.kind === 'use_protection_item'"
                class="dock-property-offer dock-context-card"
                aria-label="Opsi item perlindungan"
              >
                <div class="dock-property-copy">
                  <span class="property-offer-kicker">Kartu Musibah</span>
                  <strong>{{ pendingDecision.cardTitle }}</strong>
                  <small>{{ pendingDecision.cardDescription }}</small>
                </div>
                <div v-if="canActNow" class="context-action-list">
                  <button
                    v-for="itemId in activeTurnPlayer.inventory"
                    :key="itemId"
                    type="button"
                    class="buy-property-button"
                    @click="handleUseProtectionItem(itemId)"
                  >
                    Gunakan {{ itemId }}
                  </button>
                  <button
                    type="button"
                    class="secondary-button"
                    @click="handleSkipProtectionItem"
                  >
                    Terima Musibah
                  </button>
                </div>
                <p v-else class="mp-waiting-decision">Menunggu keputusan item…</p>
              </section>

              <!-- Penyelesaian Utang / Likuidasi Aset -->
              <section
                v-else-if="activeGameState.pendingPayment"
                class="dock-property-offer dock-context-card dock-context-card--danger"
                aria-label="Penyelesaian kewajiban pembayaran"
              >
                <div class="dock-property-copy">
                  <span class="property-offer-kicker">Kewajiban Pembayaran</span>
                  <strong>Tagihan Rp{{ activeGameState.pendingPayment.amount.toLocaleString("id-ID") }}</strong>
                  <small>
                    {{ activeGameState.pendingPayment.reason }} · Kas saat ini:
                    <b>Rp{{ activeTurnPlayer.cash.toLocaleString("id-ID") }}</b>
                  </small>
                </div>
                <div v-if="canActNow" class="context-action-list">
                  <button
                    v-for="asset in liquidatableProperties"
                    :key="asset.id"
                    type="button"
                    class="context-chip-btn"
                    @click="handleLiquidateAsset(asset.id, asset.mode)"
                  >
                    {{ asset.def.name }} · {{ asset.actionLabel }} (+Rp{{ asset.recovery.toLocaleString("id-ID") }})
                  </button>
                  <button
                    type="button"
                    class="danger-button"
                    @click="handleDeclareBankruptcy"
                  >
                    Nyatakan Bangkrut
                  </button>
                </div>
                <p v-else class="mp-waiting-decision">Menunggu penyelesaian pembayaran…</p>
              </section>

              <!-- Ringkasan Akhir Permainan -->
              <section
                v-else-if="activeGameState.phase === 'finished'"
                class="dock-property-offer dock-context-card"
                aria-label="Hasil akhir permainan"
              >
                <div class="dock-property-copy">
                  <span class="property-offer-kicker">Permainan Selesai</span>
                  <strong>{{ activeGameState.endReason ?? "Negara Menang — Seluruh Pemain Bangkrut" }}</strong>
                  <small v-if="runnerUpPlayer">
                    Pemain bertahan terlama (Runner-up): <b>{{ runnerUpPlayer.name }}</b>
                  </small>
                </div>
              </section>

              <div class="action-dock-main">
                <div
                  class="dock-turn-pill"
                  :style="{ '--active-player-color': activeTurnPlayer.color }"
                >
                  <span class="dock-turn-dot" aria-hidden="true" />
                  <div class="dock-turn-text">
                    <small v-if="isMultiplayerPlaying">
                      <template v-if="activeGameState.phase === 'finished'">
                        Permainan selesai!
                      </template>
                      <template v-else-if="mp.isMyTurn.value">
                        Giliran Anda
                      </template>
                      <template v-else>
                        Menunggu giliran
                      </template>
                    </small>
                    <small v-else>Giliran {{ activeGameState.turnNumber }}</small>
                    <strong>{{ activeTurnPlayer.name }}</strong>
                  </div>
                </div>

                <DiceRoller
                  :dice="activeGameState.dice"
                  :disabled="isDiceDisabled"
                  :tossing="Boolean(activeGameState.dice) && (isMultiplayerPlaying
                    ? mp.movementAnimation.value?.currentStep === 0
                    : movementAnimation?.currentStep === 0)"
                  :rolling="
                    isMultiplayerPlaying
                      ? mp.isGameActionPending.value ||
                        mp.isAnimatingMovement.value
                      : isAnimatingMovement
                  "
                  @roll="handleRollDice"
                />

                <button
                  v-if="
                    activeGameState.phase === 'awaiting_end_turn' &&
                    (!isMultiplayerPlaying ||
                      (mp.isMyTurn.value && !mp.isAnimatingMovement.value))
                  "
                  class="end-turn-button"
                  type="button"
                  :disabled="
                    isMultiplayerPlaying &&
                    (mp.isGameActionPending.value || mp.isAnimatingMovement.value)
                  "
                  @click="handleFinishTurn"
                >
                  Akhiri Giliran
                </button>

                <div
                  v-if="
                    activeGameState.phase === 'awaiting_prison_turn' &&
                    (!isMultiplayerPlaying || mp.isMyTurn.value)
                  "
                  class="prison-action-group"
                >
                  <button
                    v-if="activeTurnPlayer.inventory.includes('42')"
                    class="buy-property-button"
                    type="button"
                    :disabled="
                      presentationBusy ||
                      (isMultiplayerPlaying && mp.isGameActionPending.value)
                    "
                    @click="handleUseJailEscapeCard"
                  >
                    Gunakan Surat Bebas Penjara
                  </button>
                  <button
                    class="buy-property-button"
                    type="button"
                    :disabled="
                      presentationBusy ||
                      activeTurnPlayer.cash < PRISON_BAIL_FEE ||
                      (isMultiplayerPlaying && mp.isGameActionPending.value)
                    "
                    @click="handlePayPrisonBail"
                  >
                    Bayar Jaminan (Rp{{ PRISON_BAIL_FEE.toLocaleString("id-ID") }})
                  </button>
                  <button
                    class="context-chip-btn"
                    type="button"
                    :disabled="
                      presentationBusy ||
                      (isMultiplayerPlaying && mp.isGameActionPending.value)
                    "
                    @click="handleRollPrisonEscape"
                  >
                    Lempar Kembar
                  </button>
                  <button
                    class="end-turn-button"
                    type="button"
                    :disabled="
                      presentationBusy ||
                      (isMultiplayerPlaying && mp.isGameActionPending.value)
                    "
                    @click="handleFinishPrisonTurn"
                  >
                    Lewati ({{ activeTurnPlayer.prison.turnsRemaining }})
                  </button>
                </div>
              </div>
            </div>
          </template>

          <!-- Tumpukan Notifikasi & POV Pop-up Terpadu (Anti-Tumpuk) -->
          <div
            v-if="povPopup || boardEvents.length"
            class="board-notification-stack"
            aria-live="polite"
          >
            <Transition name="pov-pop">
              <div
                v-if="povPopup"
                :key="povPopup.id"
                class="pov-popup-card"
                :class="[
                  `pov-popup-card--${povPopup.tone}`,
                  { 'pov-popup-card--mine': povPopup.isLocalPov },
                ]"
                :style="{ '--pov-color': povPopup.playerColor }"
                role="status"
              >
                <span class="pov-popup-card__icon" aria-hidden="true">{{ povPopup.icon }}</span>
                <div class="pov-popup-card__body">
                  <span class="pov-popup-card__kicker">
                    {{ povPopup.isLocalPov ? "POV Giliran Anda" : povPopup.playerName }}
                  </span>
                  <strong>{{ povPopup.title }}</strong>
                  <small>{{ povPopup.detail }}</small>
                </div>
              </div>
            </Transition>

            <div
              v-if="boardEvents.length"
              class="board-event-banner"
              role="status"
            >
              <span
                v-for="ev in boardEvents"
                :key="ev.id"
                class="board-event-pill"
                :class="`board-event-pill--${ev.kind}`"
              >
                {{ ev.text }}
              </span>
            </div>
          </div>

          <!-- Collapsible Activity Log Drawer -->
          <aside
            v-if="isLogOpen"
            class="log-drawer"
            aria-label="Riwayat perjalanan permainan"
          >
            <GameLog :logs="activeGameState.logs" />
          </aside>

          <!-- Dek Kartu Solitaire di Papan + Animasi Flip Kartu -->
          <CardDeckOverlay
            :game-state="activeGameState"
            :can-act-now="canActNow"
            :presentation-busy="presentationBusy"
            @draw-card="handleDrawCard"
            @roll-disaster-die="handleRollDisasterDie"
            @roll-destiny-die="handleRollDestinyDie"
          />

          <!-- Bottom-Right Persistent Asset Management Drawer -->
          <AssetDrawer
            :game-state="activeGameState"
            :local-player-id="isMultiplayerPlaying ? mp.myEnginePlayerId.value : null"
            :highlighted-tile-index="highlightedTileIndex"
            @focus-tile="handleFocusAssetTile"
            @clear-highlight="handleClearAssetHighlight"
          />

          <!-- Overlay Berita Nasional: Event Putaran Semua Pemain -->
          <Teleport to="body">
            <Transition name="card-reveal-fade">
              <div
                v-if="activeGlobalEvent"
                class="global-event-backdrop"
                role="dialog"
                aria-modal="false"
                :aria-label="`Berita Nasional: ${activeGlobalEvent.title}`"
                @click.self="activeGlobalEvent = null"
              >
                <article class="global-event-card">
                  <div class="global-event-card__banner">
                    <span>BERITA NASIONAL · PUTARAN #{{ activeGlobalEvent.allPlayerLap }}</span>
                  </div>
                  <h3>{{ activeGlobalEvent.title }}</h3>
                  <p class="global-event-card__desc">{{ activeGlobalEvent.description }}</p>
                  <ul v-if="activeGlobalEvent.impacts.length > 0" class="global-event-impacts">
                    <li v-for="imp in activeGlobalEvent.impacts" :key="imp.playerId">
                      <span>{{ imp.playerName }}</span>
                      <strong>−Rp{{ imp.amount.toLocaleString("id-ID") }}</strong>
                    </li>
                  </ul>
                  <p v-else class="global-event-none">
                    Tidak ada pemain yang memiliki aset terdampak pada pulau ini.
                  </p>
                  <button
                    type="button"
                    class="buy-property-button"
                    @click="activeGlobalEvent = null"
                  >
                    Mengerti
                  </button>
                </article>
              </div>
            </Transition>
          </Teleport>
        </GameBoard>
      </div>
    </div>

    <footer v-if="!activeGameState">
      Aturan, urutan papan, kartu, dan harga properti masih dalam tahap
      verifikasi. Prototipe ini belum menerapkan seluruh aturan resmi.
    </footer>
  </main>
</template>

<style scoped>
.mode-select {
  max-width: 780px;
  margin: 36px auto;
  padding: 32px;
}

.mode-select h2 {
  margin: 6px 0 8px;
  font-size: clamp(26px, 4vw, 36px);
}

.mode-select-intro {
  max-width: 580px;
  margin-bottom: 24px;
  color: var(--color-text-soft);
  line-height: 1.6;
}

.mode-cards {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: 16px;
}

.mode-card {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 16px;
  padding: 22px;
  border: 1px solid var(--color-border);
  border-radius: 18px;
  background: var(--color-surface-soft);
}

.mode-card--lan {
  border-color: color-mix(in srgb, var(--color-green) 42%, var(--color-border));
  background:
    radial-gradient(circle at 92% 10%, rgb(25 122 86 / 10%), transparent 45%),
    var(--color-surface-soft);
}

.mode-card h3 {
  margin: 0 0 6px;
  font-size: 19px;
}

.mode-card p {
  margin: 0;
  color: var(--color-text-soft);
  font-size: 13px;
  line-height: 1.55;
}

.mode-back-bar {
  max-width: 720px;
  margin: 18px auto -28px;
  display: flex;
  justify-content: flex-end;
}

.mp-hud-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 14px;
}

.mp-hud-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.mp-hud-badge {
  padding: 3px 8px;
  border-radius: 999px;
  background: #e9f5ef;
  color: var(--color-green-dark);
  font-size: 11px;
  font-weight: 900;
  letter-spacing: 0.04em;
}

.mp-hud-conn {
  font-size: 11px;
  font-weight: 700;
  color: var(--color-red);
}

.mp-hud-conn--online {
  color: var(--color-green);
}

.mp-leave-button {
  padding: 6px 10px;
  font-size: 11px;
  background: var(--color-surface-soft);
  color: var(--color-text);
  border: 1px solid var(--color-border-strong);
}

.mp-turn-banner {
  margin: 0;
  padding: 9px 12px;
  border-radius: 12px;
  border: 1px solid var(--color-border);
  background: var(--color-surface);
  color: var(--color-text-soft);
  font-size: 12px;
  font-weight: 700;
  text-align: center;
}

.mp-turn-banner--active {
  border-color: color-mix(in srgb, var(--color-green) 45%, var(--color-border));
  background: #e9f5ef;
  color: var(--color-green-dark);
}

.mp-action-error {
  margin: 0;
  padding: 9px 12px;
  border-radius: 12px;
  border: 1px solid color-mix(in srgb, var(--color-red) 45%, white);
  background: #fdecec;
  color: #9b2620;
  font-size: 12px;
  font-weight: 700;
}

.mp-waiting-decision {
  margin: 0;
  padding: 8px 10px;
  border-radius: 10px;
  background: var(--color-surface-soft);
  color: var(--color-text-soft);
  font-size: 12px;
  font-weight: 700;
  text-align: center;
}
</style>
