<script setup lang="ts">
import GameBoard from "./components/GameBoard.vue";
import PlayerPanel from "./components/PlayerPanel.vue";
import DiceRoller from "./components/DiceRoller.vue";
import GameLog from "./components/GameLog.vue";
import GameSetup from "./components/GameSetup.vue";

import { useGame } from "./composables/useGame";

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
</script>

<template>
  <main class="app">
    <header class="app-header">
      <div class="brand-block">
        <span class="brand-kicker">Permainan bertahan hidup ekonomi</span>
        <h1>WNI Simulator</h1>
        <p>Lima pulau, satu perjalanan penuh kejutan.</p>
      </div>

      <div
        v-if="state && currentPlayer"
        class="turn-indicator"
        :style="{ '--active-player-color': currentPlayer.color }"
      >
        <span class="turn-pawn" aria-hidden="true" />
        <span class="turn-copy">
          <small>Giliran {{ state.turnNumber }}</small>
          <strong>{{ currentPlayer.name }}</strong>
        </span>
      </div>
    </header>

    <GameSetup v-if="!state" @start="startGame" />

    <div v-else-if="currentPlayer" class="layout">
      <div class="main-column">
        <GameBoard
          :players="state.players"
          :movement-animation="movementAnimation"
          :property-states="state.propertyStates"
        />
      </div>

      <aside class="sidebar">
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
    </div>

    <footer>
      Aturan, urutan papan, kartu, dan harga properti masih dalam tahap
      verifikasi. Prototipe ini belum menerapkan seluruh aturan resmi.
    </footer>
  </main>
</template>
