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
const activeSubTab = ref<"portfolio" | "cashflow">("portfolio");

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

const REASON_LABELS: Record<string, string> = {
  start_salary: "Gaji Melewati Start",
  buy_property: "Beli Properti",
  property_rent: "Sewa Properti",
  build_subsidy: "Bangun Rumah Subsidi",
  build_house: "Bangun Rumah Subsidi",
  upgrade_okb: "Upgrade Rumah OKB",
  asset_liquidation: "Likuidasi Aset (50%)",
  liquidation: "Likuidasi Aset (50%)",
  prison_bail: "Tebusan Lapas",
  annual_tax: "Pajak Tahunan",
  pungli_parking: "Parkiran Pungli",
  toll_usage: "Tarif Gerbang Tol",
  tol_fee: "Tarif Gerbang Tol",
  traffic_fine: "Denda Tilang",
  court_compensation: "Kompensasi Pengadilan",
  court_fine: "Denda Pengadilan",
  court_cash_seizure: "Penyitaan Kas Pengadilan",
  court_seizure: "Penyitaan Kas Pengadilan",
  disaster_card: "Dampak Kartu Musibah",
  destiny_gain: "Berkah Kartu Takdir",
  destiny_transfer: "Transfer Kartu Takdir",
  destiny_card: "Efek Kartu Takdir",
  global_event: "Event Global Nasional",
  bankruptcy_settlement: "Penyelesaian Kebangkrutan",
};

function formatReasonLabel(reason: string): string {
  if (reason.startsWith("global_event:")) {
    return "Event Global Nasional";
  }
  return REASON_LABELS[reason] ?? reason;
}

const playerById = computed(
  () => new Map(props.gameState.players.map((p) => [p.id, p])),
);

const totalAssetValue = computed(() =>
  portfolioByIsland.value.reduce(
    (sum, group) =>
      sum + group.items.reduce((s, item) => s + item.investmentCost, 0),
    0,
  ),
);

const totalWealth = computed(
  () => (inspectedPlayer.value?.cash ?? 0) + totalAssetValue.value,
);

const playerCashFlow = computed(() => {
  const player = inspectedPlayer.value;
  if (!player) return [];
  const entries = props.gameState.transactions
    .filter((tx) => tx.payerId === player.id || tx.payeeId === player.id)
    .map((tx) => {
      const isIncoming = tx.payeeId === player.id;
      const otherId = isIncoming ? tx.payerId : tx.payeeId;
      const otherName =
        otherId === "state"
          ? "Negara"
          : (playerById.value.get(otherId)?.name ?? otherId);
      return {
        id: tx.id,
        turn: tx.turn,
        amount: tx.amount,
        isIncoming,
        label: formatReasonLabel(tx.reason),
        counterparty: isIncoming ? `Dari ${otherName}` : `Ke ${otherName}`,
      };
    });
  return entries.reverse();
});

const cashFlowTotals = computed(() => {
  let inflow = 0;
  let outflow = 0;
  for (const item of playerCashFlow.value) {
    if (item.isIncoming) inflow += item.amount;
    else outflow += item.amount;
  }
  return { inflow, outflow, net: inflow - outflow };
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
            <span>Total Kekayaan</span>
            <strong>{{ formatRupiah(totalWealth) }}</strong>
          </div>
          <div class="asset-stat">
            <span>Tanah · Bangunan</span>
            <strong>{{ totalLandCount }} kota · {{ totalBuildingCount }}</strong>
          </div>
        </div>

        <!-- Sub-tab: Portofolio vs Mutasi Kas -->
        <div class="asset-subtabs" role="tablist" aria-label="Tampilan detail pemain">
          <button
            type="button"
            role="tab"
            :aria-selected="activeSubTab === 'portfolio'"
            class="asset-subtab"
            :class="{ 'is-active': activeSubTab === 'portfolio' }"
            @click="activeSubTab = 'portfolio'"
          >
            Portofolio ({{ totalLandCount }})
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="activeSubTab === 'cashflow'"
            class="asset-subtab"
            :class="{ 'is-active': activeSubTab === 'cashflow' }"
            @click="activeSubTab = 'cashflow'"
          >
            Mutasi Kas ({{ playerCashFlow.length }})
          </button>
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
        <div v-if="activeSubTab === 'portfolio'" class="asset-portfolio-scroll">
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

        <!-- Mutasi Kas / Cash Flow per Pemain -->
        <div v-else class="asset-portfolio-scroll">
          <div class="cashflow-summary">
            <div class="cashflow-pill cashflow-pill--in">
              <span>Masuk</span>
              <strong>+{{ formatRupiah(cashFlowTotals.inflow) }}</strong>
            </div>
            <div class="cashflow-pill cashflow-pill--out">
              <span>Keluar</span>
              <strong>-{{ formatRupiah(cashFlowTotals.outflow) }}</strong>
            </div>
            <div class="cashflow-pill">
              <span>Bersih</span>
              <strong>{{ cashFlowTotals.net >= 0 ? "+" : "-" }}{{ formatRupiah(Math.abs(cashFlowTotals.net)) }}</strong>
            </div>
          </div>

          <div v-if="playerCashFlow.length === 0" class="asset-empty">
            <p>Belum ada mutasi transaksi untuk {{ inspectedPlayer.name }}.</p>
          </div>

          <ul v-else class="cashflow-list">
            <li
              v-for="tx in playerCashFlow"
              :key="tx.id"
              class="cashflow-item"
              :class="tx.isIncoming ? 'cashflow-item--in' : 'cashflow-item--out'"
            >
              <div class="cashflow-item__left">
                <strong>{{ tx.label }}</strong>
                <small>Giliran {{ tx.turn }} · {{ tx.counterparty }}</small>
              </div>
              <span class="cashflow-item__amount">
                {{ tx.isIncoming ? "+" : "-" }}{{ formatRupiah(tx.amount) }}
              </span>
            </li>
          </ul>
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

.asset-subtabs {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
}

.asset-subtab {
  padding: 6px 10px;
  border-radius: 9px;
  border: 1px solid #cde2d6;
  background: #f4faf6;
  color: #29513f;
  font-size: 11.5px;
  font-weight: 800;
  cursor: pointer;
}

.asset-subtab.is-active {
  background: #167956;
  border-color: #167956;
  color: #ffffff;
}

.cashflow-summary {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px;
  margin-bottom: 10px;
}

.cashflow-pill {
  padding: 6px 8px;
  border-radius: 9px;
  border: 1px solid #d5e6dc;
  background: #f7fbf9;
  display: grid;
  gap: 2px;
}

.cashflow-pill span {
  font-size: 10px;
  color: #537060;
  font-weight: 700;
}

.cashflow-pill strong {
  font-size: 11px;
  font-weight: 900;
}

.cashflow-pill--in strong {
  color: #156c44;
}

.cashflow-pill--out strong {
  color: #b53528;
}

.cashflow-list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: grid;
  gap: 6px;
}

.cashflow-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 10px;
  border-radius: 10px;
  border: 1px solid #dcebe2;
  background: #ffffff;
}

.cashflow-item__left {
  min-width: 0;
  display: grid;
  gap: 2px;
}

.cashflow-item__left strong {
  font-size: 12px;
  color: #162a22;
}

.cashflow-item__left small {
  font-size: 10.5px;
  color: #5b7768;
}

.cashflow-item__amount {
  flex: 0 0 auto;
  font-size: 12px;
  font-weight: 900;
  white-space: nowrap;
}

.cashflow-item--in .cashflow-item__amount {
  color: #156c44;
}

.cashflow-item--out .cashflow-item__amount {
  color: #b53528;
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
