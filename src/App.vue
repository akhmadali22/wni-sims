<script setup lang="ts">
import { ref } from "vue";
import GameBoard from "./components/GameBoard.vue";
import PlayerPanel from "./components/PlayerPanel.vue";
import DiceRoller from "./components/DiceRoller.vue";
import GameLog from "./components/GameLog.vue";
import GameSetup from "./components/GameSetup.vue";
import MultiplayerLobby from "./components/MultiplayerLobby.vue";

import { useGame } from "./composables/useGame";
import { useMultiplayer } from "./composables/useMultiplayer";

type PlayMode = "select" | "single" | "multiplayer";

const playMode = ref<PlayMode>("select");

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
} = useGame();

const mp = useMultiplayer();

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
</script>

<template>
  <main class="app" :class="{ 'app--playing': Boolean(state && currentPlayer) }">
    <header v-if="!state" class="app-header">
      <div class="brand-block">
        <span class="brand-kicker">Permainan bertahan hidup ekonomi</span>
        <h1>WNI Simulator</h1>
        <p>Lima pulau, satu perjalanan penuh kejutan.</p>
      </div>
    </header>

    <!-- Pilihan Mode Awal: Single-Player vs Multiplayer LAN -->
    <section
      v-if="!state && playMode === 'select'"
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
    <template v-else-if="!state && playMode === 'single'">
      <div class="mode-back-bar">
        <button
          type="button"
          class="secondary-button"
          @click="backToModeSelect"
        >
          Kembali ke Pilihan Mode
        </button>
      </div>
      <GameSetup @start="startGame" />
    </template>

    <!-- Mode Multiplayer LAN: Create Room / Join Room / Lobby -->
    <MultiplayerLobby
      v-else-if="!state && playMode === 'multiplayer'"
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

    <!-- Layar Permainan Aktif (Single-Player) -->
    <div v-else-if="state && currentPlayer" class="layout">
      <div class="main-column">
        <GameBoard
          :players="state.players"
          :movement-animation="movementAnimation"
          :property-states="state.propertyStates"
        >
          <aside class="sidebar">
            <div
              class="turn-indicator sidebar-turn-indicator"
              :style="{ '--active-player-color': currentPlayer.color }"
            >
              <span class="turn-pawn" aria-hidden="true" />
              <span class="turn-copy">
                <small>Giliran {{ state.turnNumber }}</small>
                <strong>{{ currentPlayer.name }}</strong>
              </span>
            </div>

            <div class="action-stack">
              <DiceRoller
                :dice="state.dice"
                :disabled="
                  state.phase !== 'awaiting_roll' || isAnimatingMovement
                "
                :rolling="isAnimatingMovement"
                @roll="throwDice"
              />

              <section
                v-if="pendingPropertyOffer"
                class="panel property-offer-panel"
                aria-label="Opsi beli properti"
              >
                <div class="property-offer-header">
                  <span class="property-offer-kicker">Properti Tersedia</span>
                  <strong>{{ pendingPropertyOffer.property.name }}</strong>
                  <p>
                    Pulau {{ pendingPropertyOffer.property.island }} · Harga
                    <strong>
                      Rp{{ pendingPropertyOffer.property.price.toLocaleString("id-ID") }}
                    </strong>
                  </p>
                </div>

                <dl class="property-offer-specs">
                  <div>
                    <dt>Sewa Lahan Kosong</dt>
                    <dd>
                      Rp{{ pendingPropertyOffer.property.rent.empty.toLocaleString("id-ID") }}
                    </dd>
                  </div>
                  <div>
                    <dt>Sisa Kas</dt>
                    <dd>
                      Rp{{
                        (
                          pendingPropertyOffer.actor.cash -
                          pendingPropertyOffer.property.price
                        ).toLocaleString("id-ID")
                      }}
                    </dd>
                  </div>
                </dl>

                <div class="property-offer-actions">
                  <button
                    class="buy-property-button"
                    type="button"
                    @click="buyPendingProperty"
                  >
                    Beli Properti
                  </button>
                  <button
                    class="secondary-button skip-property-button"
                    type="button"
                    @click="skipPendingProperty"
                  >
                    Lewati
                  </button>
                </div>
              </section>

              <button
                v-if="state.phase === 'awaiting_end_turn'"
                class="end-turn-button"
                type="button"
                @click="finishTurn"
              >
                Akhiri Giliran
              </button>

              <button
                v-if="state.phase === 'awaiting_prison_turn'"
                class="end-turn-button"
                type="button"
                @click="finishPrisonTurn"
              >
                Akhiri Giliran Penjara
              </button>
            </div>

            <PlayerPanel
              :players="state.players"
              :current-player-id="currentPlayer.id"
            />

            <GameLog :logs="state.logs" />
          </aside>
        </GameBoard>
      </div>
    </div>

    <footer v-if="!state">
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
</style>
