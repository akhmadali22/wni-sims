<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import GameBoard from "./components/GameBoard.vue";
import PlayerPanel from "./components/PlayerPanel.vue";
import DiceRoller from "./components/DiceRoller.vue";
import GameLog from "./components/GameLog.vue";
import GameSetup from "./components/GameSetup.vue";
import MultiplayerLobby from "./components/MultiplayerLobby.vue";

import { useGame } from "./composables/useGame";
import { useMultiplayer } from "./composables/useMultiplayer";
import { MAX_PLAYERS, MIN_PLAYERS } from "./config/game";
import { board } from "./data/board";
import { createPawnMovementAnimation, DICE_TOSS_DURATION_MS } from "./animation/pawnMovement";
import { collectNewBoardEvents, type BoardEventNotice } from "./utils/boardEvents";

type PlayMode = "select" | "single" | "multiplayer";

const playMode = ref<PlayMode>("select");
const isLogOpen = ref(false);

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
const financialFeedback = ref<{ id: string; text: string; positive: boolean }[]>([]);
let feedbackTimer: ReturnType<typeof setTimeout> | undefined;
const seenTransactions = new Set<string>();
const boardEvents = ref<BoardEventNotice[]>([]);
let boardEventTimer: ReturnType<typeof setTimeout> | undefined;
const seenEventLogs = new Set<string>();
function clearFeedback() {
  clearTimeout(feedbackTimer);
  financialFeedback.value = [];
  clearTimeout(boardEventTimer);
  boardEvents.value = [];
}

watch([activeGameState, presentationBusy], ([next, busy], [previous]) => {
  if (!next || !previous || next.revision < previous.revision) {
    clearFeedback();
    seenTransactions.clear();
    next?.transactions.forEach(({ id }) => seenTransactions.add(id));
    seenEventLogs.clear();
    if (next?.logs) {
      collectNewBoardEvents(next.logs, seenEventLogs, true);
    }
    return;
  }
  if (busy) return;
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
  clearTimeout(feedbackTimer);
  financialFeedback.value = [...financialFeedback.value, ...entries].slice(-4);
  feedbackTimer = setTimeout(clearFeedback, 2500);
}, { flush: "post" });

watch(isPlayingNow, (playing) => {
  if (!playing) tryUnlockOrientation();
});

onUnmounted(() => {
  tryUnlockOrientation();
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
  if (isMultiplayerPlaying.value) {
    void mp.throwMultiplayerDice();
    return;
  }
  void throwDice();
}

function handleBuyProperty() {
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
      <GameSetup @start="(names) => { startGame(names); void tryLockLandscapeOnMobile(); }" />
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
          :players="activeGameState.players"
          :movement-animation="
            isMultiplayerPlaying ? mp.movementAnimation.value : movementAnimation
          "
          :property-states="activeGameState.propertyStates"
          :active-player-id="activeTurnPlayer.id"
          :dice="activeGameState.dice"
          :phone="isPhone"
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
            />
          </template>

          <!-- Top-right action: Riwayat / Log toggle -->
          <template #top-actions>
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

                <button
                  v-if="
                    activeGameState.phase === 'awaiting_prison_turn' &&
                    (!isMultiplayerPlaying || mp.isMyTurn.value)
                  "
                  class="end-turn-button"
                  type="button"
                  :disabled="
                    isMultiplayerPlaying && mp.isGameActionPending.value
                  "
                  @click="handleFinishPrisonTurn"
                >
                  Akhiri Giliran Penjara
                </button>
              </div>
            </div>
          </template>

          <!-- Notifikasi Event Ringkas di Atas Papan -->
          <div
            v-if="boardEvents.length"
            class="board-event-banner"
            role="status"
            aria-live="polite"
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

          <!-- Collapsible Activity Log Drawer -->
          <aside
            v-if="isLogOpen"
            class="log-drawer"
            aria-label="Riwayat perjalanan permainan"
          >
            <GameLog :logs="activeGameState.logs" />
          </aside>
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
