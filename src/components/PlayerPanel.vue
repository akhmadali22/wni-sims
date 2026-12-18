<script setup lang="ts">
import { computed } from "vue";
import { properties, type PropertyDefinition } from "../data/properties";
import { calculatePropertyInvestmentCost } from "../engine/GameEngine";
import type { Player, PropertyState } from "../types/game";

const props = withDefaults(
  defineProps<{
    players: Player[];
    currentPlayerId: string;
    propertyStates?: Record<string, PropertyState>;
  }>(),
  {
    propertyStates: () => ({}),
  },
);

const propertyById = new Map<string, PropertyDefinition>(
  properties.map((p) => [p.id, p]),
);

function formatCompactRupiah(amount: number): string {
  return `Rp${amount.toLocaleString("id-ID")}`;
}

interface RankedPlayer {
  player: Player;
  assetValue: number;
  netWorth: number;
  rank: number;
}

const rankedPlayers = computed<RankedPlayer[]>(() => {
  const assetValueByPlayer = new Map<string, number>();
  for (const [propId, ps] of Object.entries(props.propertyStates)) {
    if (ps.owner.kind !== "player") continue;
    const def = propertyById.get(propId);
    if (!def) continue;
    const val = calculatePropertyInvestmentCost(def, ps.housingLevel);
    assetValueByPlayer.set(
      ps.owner.playerId,
      (assetValueByPlayer.get(ps.owner.playerId) ?? 0) + val,
    );
  }

  const enriched = props.players.map((player) => {
    const assetValue = assetValueByPlayer.get(player.id) ?? 0;
    const netWorth = player.status === "bankrupt" ? 0 : player.cash + assetValue;
    return { player, assetValue, netWorth };
  });

  enriched.sort((a, b) => {
    if (a.player.status === "bankrupt" && b.player.status !== "bankrupt") return 1;
    if (b.player.status === "bankrupt" && a.player.status !== "bankrupt") return -1;
    if (b.netWorth !== a.netWorth) return b.netWorth - a.netWorth;
    return b.player.cash - a.player.cash;
  });

  return enriched.map((entry, idx) => ({
    ...entry,
    rank: idx + 1,
  }));
});

function rankBadgeIcon(rank: number, status: Player["status"]): string {
  if (status === "bankrupt") return "✕";
  if (rank === 1) return "👑";
  if (rank === 2) return "🥈";
  if (rank === 3) return "🥉";
  return `#${rank}`;
}
</script>

<template>
  <section class="player-strip" aria-label="Daftar pemain, peringkat, dan kekayaan">
    <article
      v-for="{ player, netWorth, rank } in rankedPlayers"
      :key="player.id"
      class="player-pill"
      :class="{
        'player-pill--active': player.id === currentPlayerId,
        'player-pill--prison': player.status === 'jailed',
        'player-pill--bankrupt': player.status === 'bankrupt',
        'player-pill--leader': rank === 1 && player.status !== 'bankrupt',
      }"
      :style="{ '--player-accent': player.color }"
    >
      <span
        class="player-pill__rank"
        :class="`player-pill__rank--${rank}`"
        :title="`Peringkat #${rank}`"
      >
        {{ rankBadgeIcon(rank, player.status) }}
      </span>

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
          <span class="player-pill__cash" title="Saldo kas saat ini">
            {{ formatCompactRupiah(player.cash) }}
          </span>
          <span class="player-pill__pos">
            P{{ player.position + 1 }}
            <template v-if="player.status === 'jailed'"> · Lapas</template>
            <template v-else-if="player.status === 'bankrupt'"> · Bangkrut</template>
          </span>
        </div>

        <div class="player-pill__wealth" title="Total kekayaan (Kas + Nilai Aset)">
          Kekayaan: <strong>{{ formatCompactRupiah(netWorth) }}</strong>
        </div>
      </div>
    </article>
  </section>
</template>
