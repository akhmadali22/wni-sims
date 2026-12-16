<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { board, ISLANDS } from "../data/board";
import { destinyCards } from "../data/destiny-cards";
import { properties, type PropertyDefinition } from "../data/properties";
import {
  calculateAssetLiquidationValue,
  calculatePropertyInvestmentCost,
} from "../engine/GameEngine";
import type { GameState, Player, PlayerId, PropertyState } from "../types/game";

const props = defineProps<{
  gameState: GameState;
  localPlayerId: PlayerId | null;
  highlightedTileIndex: number | null;
}>();

const emit = defineEmits<{
  focusTile: [tileIndex: number];
  clearHighlight: [];
}>();

const isOpen = ref(false);
const selectedPlayerId = ref<PlayerId | null>(null);

const activeTurnPlayer = computed(
  () => props.gameState.players[props.gameState.currentPlayerIndex] ?? null,
);

// Default pilihan ke pemain lokal (multiplayer) atau pemain giliran aktif
watch(
  () => [props.localPlayerId, activeTurnPlayer.value?.id, props.gameState.players.length],
  () => {
    const valid = props.gameState.players.some(
      (p) => p.id === selectedPlayerId.value,
    );
    if (!valid) {
      selectedPlayerId.value =
        props.localPlayerId ?? activeTurnPlayer.value?.id ?? props.gameState.players[0]?.id ?? null;
    }
  },
  { immediate: true },
);

const inspectedPlayer = computed<Player | null>(() => {
  return (
    props.gameState.players.find((p) => p.id === selectedPlayerId.value) ??
    props.gameState.players[0] ??
    null
  );
});

const isReadOnlyInspection = computed(() => {
  if (!inspectedPlayer.value) return true;
  if (props.localPlayerId) {
    return inspectedPlayer.value.id !== props.localPlayerId;
  }
  return inspectedPlayer.value.id !== activeTurnPlayer.value?.id;
});

const propertyDefById = new Map<string, PropertyDefinition>(
  properties.map((p) => [p.id, p]),
);
const tileByPropertyName = new Map<string, number>(
  board
    .filter((t) => t.type === "property")
    .map((t) => [t.name.toLowerCase(), t.index]),
);

const HOUSING_STATUS_LABELS = [
  "Tanah Kosong",
  "1 Rumah Subsidi",
  "2 Rumah Subsidi",
  "Rumah OKB",
];

function getActiveRent(def: PropertyDefinition, propState: PropertyState): number {
  if (propState.isConvertedTol) return 500_000;
  if (propState.housingLevel >= 3) return def.rent.okb;
  if (propState.housingLevel === 2) return def.rent.subsidy2;
  if (propState.housingLevel === 1) return def.rent.subsidy1;
  return def.rent.empty;
}

interface PortfolioItem {
  id: string;
  def: PropertyDefinition;
  state: PropertyState;
  tileIndex: number;
  housingLabel: string;
  currentRent: number;
  investmentCost: number;
  liquidationValue: number;
}

const ISLAND_ORDER = ISLANDS.map((i) => i.name);

const portfolioByIsland = computed(() => {
  const player = inspectedPlayer.value;
  if (!player) return [];

  const items: PortfolioItem[] = [];
  for (const [propId, propState] of Object.entries(props.gameState.propertyStates)) {
    // Abaikan aset milik negara atau pemain lain
    if (propState.owner.kind !== "player" || propState.owner.playerId !== player.id) {
      continue;
    }
    const def = propertyDefById.get(propId);
    if (!def) continue;
    const tileIndex = tileByPropertyName.get(def.name.toLowerCase()) ?? -1;
    if (tileIndex < 0) continue;

    const investmentCost = calculatePropertyInvestmentCost(def, propState.housingLevel);
    const liquidationValue =
      propState.housingLevel > 0
        ? calculateAssetLiquidationValue(def, propState, "house")
        : calculateAssetLiquidationValue(def, propState, "property");

    items.push({
      id: propId,
      def,
      state: propState,
      tileIndex,
      housingLabel:
        HOUSING_STATUS_LABELS[
          Math.min(propState.housingLevel, HOUSING_STATUS_LABELS.length - 1)
        ],
      currentRent: getActiveRent(def, propState),
      investmentCost,
      liquidationValue,
    });
  }

  // Urutkan berdasarkan indeks papan baru (Papua -> Sulawesi -> Kalimantan -> Sumatra -> Jawa)
  items.sort((a, b) => a.tileIndex - b.tileIndex);

  const grouped: { island: string; items: PortfolioItem[] }[] = [];
  for (const island of ISLAND_ORDER) {
    const islandItems = items.filter((item) => item.def.island === island);
    if (islandItems.length > 0) {
      grouped.push({ island, items: islandItems });
    }
  }
  return grouped;
});

const totalLandCount = computed(() =>
  portfolioByIsland.value.reduce((sum, g) => sum + g.items.length, 0),
);

const totalBuildingCount = computed(() =>
  portfolioByIsland.value.reduce(
    (sum, g) =>
      sum +
      g.items.reduce(
        (s, item) => s + (item.state.housingLevel === 3 ? 3 : item.state.housingLevel),
        0,
      ),
    0,
  ),
);

const destinyCardById = new Map(destinyCards.map((c) => [c.id, c]));

const inspectedInventoryCards = computed(() => {
  const player = inspectedPlayer.value;
  if (!player) return [];
  return player.inventory.map((id) => {
    const card = destinyCardById.get(id);
    return {
      id,
      title: card?.title ?? `Kartu #${id}`,
      description: card?.description ?? "Kartu item tersimpan.",
    };
  });
});

function formatRupiah(amount: number): string {
  return `Rp${amount.toLocaleString("id-ID")}`;
}

function toggleDrawer() {
  isOpen.value = !isOpen.value;
  if (!isOpen.value) {
    emit("clearHighlight");
  }
}

function selectPlayer(id: PlayerId) {
  selectedPlayerId.value = id;
  emit("clearHighlight");
}

function handleFocusProperty(tileIndex: number) {
  emit("focusTile", tileIndex);
}
</script>

<template>
  <div class="asset-widget">
    <button
      type="button"
      class="asset-fab"
      :class="{ 'asset-fab--open': isOpen }"
      aria-label="Buka manajemen aset pemain"
      :aria-expanded="isOpen"
      @click="toggleDrawer"
    >
      <span class="asset-fab__icon" aria-hidden="true">💼</span>
      <span>Aset</span>
      <span v-if="totalLandCount > 0" class="asset-fab__badge">
        {{ totalLandCount }}
      </span>
    </button>

    <Transition name="asset-drawer">
      <aside
        v-if="isOpen && inspectedPlayer"
        class="asset-drawer"
        aria-label="Manajemen Aset Pemain"
      >
        <header class="asset-drawer__header">
          <div>
            <h3>Manajemen Aset</h3>
            <p class="asset-drawer__subtitle">
              {{ isReadOnlyInspection ? "Mode lihat (read-only)" : "Portofolio Anda" }}
            </p>
          </div>
          <button
            type="button"
            class="asset-drawer__close"
            aria-label="Tutup panel aset"
            @click="toggleDrawer"
          >
            ✕
          </button>
        </header>

        <!-- Pemilih Pemain -->
        <div class="asset-player-tabs" role="tablist" aria-label="Pilih pemain">
          <button
            v-for="p in gameState.players"
            :key="p.id"
            type="button"
            role="tab"
            :aria-selected="p.id === inspectedPlayer.id"
            class="asset-player-tab"
            :class="{
              'asset-player-tab--active': p.id === inspectedPlayer.id,
              'asset-player-tab--bankrupt': p.status === 'bankrupt',
            }"
            @click="selectPlayer(p.id)"
          >
            <span class="player-dot" :style="{ backgroundColor: p.color }" />
            <span>{{ p.name }}</span>
            <span v-if="p.id === localPlayerId" class="tag-mini">Anda</span>
            <span v-else-if="p.id === activeTurnPlayer?.id" class="tag-mini tag-mini--turn">
              Giliran
            </span>
          </button>
        </div>

        <!-- Ringkasan Saldo & Aset -->
        <div class="asset-summary-grid">
          <div class="asset-stat">
            <span>Saldo Kas</span>
            <strong>{{ formatRupiah(inspectedPlayer.cash) }}</strong>
          </div>
          <div class="asset-stat">
            <span>Tanah</span>
            <strong>{{ totalLandCount }} kota</strong>
          </div>
          <div class="asset-stat">
            <span>Bangunan</span>
            <strong>{{ totalBuildingCount }} unit</strong>
          </div>
        </div>

        <!-- Inventaris Kartu Perlindungan / Item -->
        <section v-if="inspectedInventoryCards.length > 0" class="asset-inventory">
          <h4>Kartu Tersimpan ({{ inspectedInventoryCards.length }})</h4>
          <ul class="inventory-chips">
            <li
              v-for="(card, idx) in inspectedInventoryCards"
              :key="`${card.id}-${idx}`"
              class="inventory-chip"
              :title="card.description"
            >
              <strong>{{ card.title }}</strong>
              <span class="inventory-chip__desc"> — {{ card.description }}</span>
            </li>
          </ul>
        </section>

        <!-- Daftar Portofolio per Pulau -->
        <div class="asset-portfolio-scroll">
          <div v-if="portfolioByIsland.length === 0" class="asset-empty">
            <p>{{ inspectedPlayer.name }} belum memiliki sertifikat properti.</p>
          </div>

          <section
            v-for="group in portfolioByIsland"
            :key="group.island"
            class="asset-island-group"
          >
            <h4 class="asset-island-title">{{ group.island }}</h4>
            <article
              v-for="item in group.items"
              :key="item.id"
              class="asset-card"
              :class="{ 'asset-card--highlighted': highlightedTileIndex === item.tileIndex }"
            >
              <div class="asset-card__top">
                <div>
                  <strong>{{ item.def.name }}</strong>
                  <span class="asset-card__meta">
                    Petak #{{ item.tileIndex + 1 }} · {{ item.housingLabel }}
                  </span>
                </div>
                <button
                  type="button"
                  class="asset-focus-btn"
                  @click="handleFocusProperty(item.tileIndex)"
                >
                  Fokus
                </button>
              </div>

              <dl class="asset-card__metrics">
                <div>
                  <dt>Sewa Aktif</dt>
                  <dd>{{ formatRupiah(item.currentRent) }}</dd>
                </div>
                <div>
                  <dt>Total Modal</dt>
                  <dd>{{ formatRupiah(item.investmentCost) }}</dd>
                </div>
                <div>
                  <dt>Likuidasi 50%</dt>
                  <dd>{{ formatRupiah(item.liquidationValue) }}</dd>
                </div>
              </dl>
            </article>
          </section>
        </div>
      </aside>
    </Transition>
  </div>
</template>

<style scoped>
.asset-widget {
  position: fixed;
  right: 16px;
  bottom: 16px;
  z-index: 36;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 10px;
  pointer-events: none;
}

.asset-fab {
  pointer-events: auto;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 10px 16px;
  border-radius: 999px;
  border: 1px solid rgba(17, 79, 58, 0.25);
  background: linear-gradient(135deg, #167956, #0f5a40);
  color: #ffffff;
  font-weight: 700;
  font-size: 13.5px;
  box-shadow: 0 8px 22px rgba(15, 52, 38, 0.28);
  cursor: pointer;
  transition: transform 0.16s ease, box-shadow 0.16s ease;
}

.asset-fab:hover {
  transform: translateY(-1px);
  box-shadow: 0 10px 26px rgba(15, 52, 38, 0.34);
}

.asset-fab__badge {
  background: rgba(255, 255, 255, 0.22);
  padding: 1px 7px;
  border-radius: 999px;
  font-size: 11.5px;
}

.asset-drawer {
  pointer-events: auto;
  width: min(360px, calc(100vw - 28px));
  max-height: min(72vh, 560px);
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px 16px;
  border-radius: 16px;
  border: 1px solid rgba(25, 58, 43, 0.18);
  background: rgba(251, 253, 251, 0.96);
  backdrop-filter: blur(12px);
  box-shadow: 0 16px 38px rgba(13, 35, 25, 0.22);
  color: #163024;
}

.asset-drawer__header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 8px;
}

.asset-drawer__header h3 {
  margin: 0;
  font-size: 15px;
  font-weight: 800;
}

.asset-drawer__subtitle {
  margin: 2px 0 0;
  font-size: 11.5px;
  color: #4b6959;
}

.asset-drawer__close {
  border: none;
  background: rgba(22, 48, 36, 0.08);
  color: #163024;
  width: 28px;
  height: 28px;
  border-radius: 8px;
  cursor: pointer;
  font-weight: 700;
}

.asset-player-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.asset-player-tab {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 9px;
  border-radius: 999px;
  border: 1px solid rgba(22, 48, 36, 0.14);
  background: #ffffff;
  color: #163024;
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
}

.asset-player-tab--active {
  border-color: #167956;
  background: #eaf6f0;
}

.asset-player-tab--bankrupt {
  opacity: 0.55;
  text-decoration: line-through;
}

.player-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex-shrink: 0;
}

.tag-mini {
  font-size: 10px;
  padding: 1px 5px;
  border-radius: 6px;
  background: #167956;
  color: #fff;
}

.tag-mini--turn {
  background: #d97732;
}

.asset-summary-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px;
}

.asset-stat {
  background: #f2f7f4;
  border: 1px solid rgba(22, 48, 36, 0.1);
  border-radius: 10px;
  padding: 7px 9px;
  display: grid;
  gap: 2px;
}

.asset-stat span {
  font-size: 10.5px;
  color: #506c5c;
}

.asset-stat strong {
  font-size: 12.5px;
  font-weight: 800;
}

.asset-inventory h4,
.asset-island-title {
  margin: 0 0 6px;
  font-size: 11.5px;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: #4b6959;
}

.inventory-chips {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.inventory-chip {
  font-size: 11px;
  padding: 4px 8px;
  border-radius: 8px;
  background: #fff7e8;
  border: 1px solid #ecc97f;
  color: #6b4c09;
}

.asset-portfolio-scroll {
  overflow-y: auto;
  overscroll-behavior: contain;
  display: grid;
  gap: 10px;
  padding-right: 2px;
}

.asset-empty {
  padding: 18px 12px;
  text-align: center;
  border-radius: 10px;
  background: #f4f7f5;
  color: #557061;
  font-size: 12.5px;
}

.asset-island-group {
  display: grid;
  gap: 6px;
}

.asset-card {
  padding: 9px 10px;
  border-radius: 10px;
  border: 1px solid rgba(22, 48, 36, 0.12);
  background: #ffffff;
  display: grid;
  gap: 6px;
}

.asset-card--highlighted {
  border-color: #167956;
  box-shadow: 0 0 0 2px rgba(22, 121, 86, 0.2);
}

.asset-card__top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}

.asset-card__meta {
  display: block;
  font-size: 11px;
  color: #537060;
}

.asset-focus-btn {
  padding: 4px 9px;
  border-radius: 7px;
  border: 1px solid rgba(22, 121, 86, 0.3);
  background: #eef7f2;
  color: #126144;
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
}

.asset-card__metrics {
  margin: 0;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 4px;
  font-size: 11px;
}

.asset-card__metrics dt {
  color: #5b7768;
}

.asset-card__metrics dd {
  margin: 0;
  font-weight: 700;
}

.asset-drawer-enter-active,
.asset-drawer-leave-active {
  transition: opacity 0.16s ease, transform 0.16s ease;
}

.asset-drawer-enter-from,
.asset-drawer-leave-to {
  opacity: 0;
  transform: translateY(8px);
}
</style>
