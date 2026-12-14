<script setup lang="ts">
import type { Player } from "../types/game";

defineProps<{
  players: Player[];
  currentPlayerId: string;
}>();
</script>

<template>
  <section class="player-strip" aria-label="Daftar pemain dan saldo">
    <article
      v-for="player in players"
      :key="player.id"
      class="player-pill"
      :class="{
        'player-pill--active': player.id === currentPlayerId,
        'player-pill--prison': player.status === 'jailed',
      }"
      :style="{ '--player-accent': player.color }"
    >
      <span class="player-pill__avatar" aria-hidden="true">
        {{ player.name.slice(0, 1).toUpperCase() }}
      </span>

      <div class="player-pill__info">
        <div class="player-pill__top">
          <strong class="player-pill__name">{{ player.name }}</strong>
          <span
            v-if="player.id === currentPlayerId"
            class="player-pill__turn-badge"
          >
            Giliran
          </span>
        </div>

        <div class="player-pill__bottom">
          <span class="player-pill__cash">
            Rp{{ player.cash.toLocaleString("id-ID") }}
          </span>
          <span class="player-pill__pos">
            Petak {{ player.position + 1 }}
            <template v-if="player.status !== 'active'">
              · {{ player.status }}
            </template>
          </span>
        </div>
      </div>
    </article>
  </section>
</template>
