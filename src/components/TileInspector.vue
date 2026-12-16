<script setup lang="ts">
import { computed, onMounted, onUnmounted } from "vue";
import type { TileDetails } from "../data/tileDetails";

const props = defineProps<{
  details: TileDetails | null;
}>();

const emit = defineEmits<{
  close: [];
}>();

function formatRupiah(amount: number): string {
  return `Rp${amount.toLocaleString("id-ID")}`;
}

const accentColor = computed(() => {
  if (!props.details) return "#197a56";
  const islandColors: Record<string, string> = {
    Sumatra: "#c49a20",
    Kalimantan: "#287a4b",
    Sulawesi: "#d97732",
    Papua: "#3478b8",
    Jawa: "#cf4949",
  };
  if (props.details.tile.island && islandColors[props.details.tile.island]) {
    return islandColors[props.details.tile.island];
  }
  return "#197a56";
});

function handleKeydown(event: KeyboardEvent) {
  if (event.key === "Escape" && props.details) {
    emit("close");
  }
}

onMounted(() => {
  window.addEventListener("keydown", handleKeydown);
});

onUnmounted(() => {
  window.removeEventListener("keydown", handleKeydown);
});
</script>

<template>
  <Teleport to="body">
    <Transition name="tile-popup">
      <aside
        v-if="details"
        class="tile-side-drawer"
        aria-label="Panel detail petak"
      >
        <section
          class="tile-inspector"
          :style="{ '--tile-accent': accentColor }"
          role="complementary"
          :aria-label="`Informasi ${details.tile.name}`"
        >
          <div class="tile-inspector__header">
            <div class="tile-inspector__title-group">
              <div class="tile-inspector__badges">
                <span class="tile-badge tile-badge--index">
                  Petak #{{ details.displayNumber }} (idx {{ details.tile.index }})
                </span>
                <span class="tile-badge tile-badge--type">
                  {{ details.typeLabel }}
                </span>
                <span
                  v-if="details.property?.isConvertedTol"
                  class="tile-badge tile-badge--provisional"
                  title="Properti ini dikonversi menjadi petak Tol"
                >
                  Konversi Tol
                </span>
                <span
                  v-if="!details.tile.verified"
                  class="tile-badge tile-badge--provisional"
                  title="Valuasi referensi belum diverifikasi independen"
                >
                  Provisional
                </span>
              </div>

              <h3>
                <span v-if="details.tile.symbol" class="tile-inspector__symbol">
                  {{ details.tile.symbol }}
                </span>
                {{ details.tile.name }}
              </h3>

              <p v-if="details.subtitle" class="tile-inspector__subtitle">
                {{ details.subtitle }}
              </p>
            </div>

            <button
              type="button"
              class="tile-inspector__close"
              aria-label="Tutup detail petak"
              title="Tutup (Esc)"
              @click="emit('close')"
            >
              ✕
            </button>
          </div>

          <p class="tile-inspector__description">
            {{ details.description }}
          </p>

          <!-- Detail Properti jika petak adalah kota -->
          <div v-if="details.property" class="tile-inspector__property">
            <div class="property-status-row">
              <div class="stat-box">
                <span class="stat-label">Status Kepemilikan</span>
                <strong class="stat-value owner-value">
                  <span
                    v-if="details.property.ownerColor"
                    class="owner-dot"
                    :style="{ backgroundColor: details.property.ownerColor }"
                  />
                  {{ details.property.ownerLabel }}
                </strong>
              </div>

              <div class="stat-box">
                <span class="stat-label">Status Bangunan</span>
                <strong class="stat-value">
                  {{ details.property.housingLevelLabel }}
                </strong>
              </div>
            </div>

            <div class="property-price-grid">
              <div class="price-card price-card--highlight">
                <span>Harga Tanah (V4)</span>
                <strong>{{ formatRupiah(details.property.definition.price) }}</strong>
              </div>
              <div class="price-card">
                <span>Tarif Sewa Aktif</span>
                <strong>{{ formatRupiah(details.property.currentRent) }}</strong>
              </div>
              <div class="price-card">
                <span>Biaya Subsidi / Rumah</span>
                <strong>{{ formatRupiah(details.property.definition.buildingCost.subsidy) }}</strong>
              </div>
              <div class="price-card">
                <span>Upgrade ke OKB</span>
                <strong>{{ formatRupiah(details.property.definition.buildingCost.okb) }}</strong>
              </div>
            </div>

            <div class="rent-tiers-box">
              <span class="stat-label">4 Level Tarif Sewa</span>
              <dl class="rent-list">
                <div>
                  <dt>Tanah Kosong</dt>
                  <dd>{{ formatRupiah(details.property.definition.rent.empty) }}</dd>
                </div>
                <div>
                  <dt>1 Rumah Subsidi</dt>
                  <dd>{{ formatRupiah(details.property.definition.rent.subsidy1) }}</dd>
                </div>
                <div>
                  <dt>2 Rumah Subsidi</dt>
                  <dd>{{ formatRupiah(details.property.definition.rent.subsidy2) }}</dd>
                </div>
                <div>
                  <dt>Rumah OKB</dt>
                  <dd>{{ formatRupiah(details.property.definition.rent.okb) }}</dd>
                </div>
              </dl>
            </div>

            <details class="rent-breakdown">
              <summary>Data Referensi &amp; Legacy</summary>
              <dl class="rent-list">
                <div>
                  <dt>Valuasi Referensi</dt>
                  <dd>{{ formatRupiah(details.property.definition.referenceValuation) }}</dd>
                </div>
                <div>
                  <dt>Status Verifikasi</dt>
                  <dd>{{ details.tile.verified ? "Terverifikasi" : "Referensi Pemilik" }}</dd>
                </div>
                <div>
                  <dt>Harga Lama (Legacy)</dt>
                  <dd>{{ formatRupiah(details.property.definition.legacyPrice) }}</dd>
                </div>
              </dl>
            </details>
          </div>

          <!-- Pemain yang sedang berada di petak ini -->
          <div class="tile-inspector__occupants">
            <span class="stat-label">Pemain di Petak Ini</span>
            <div v-if="details.occupants.length > 0" class="occupant-chips">
              <span
                v-for="player in details.occupants"
                :key="player.id"
                class="occupant-chip"
              >
                <span
                  class="owner-dot"
                  :style="{ backgroundColor: player.color }"
                />
                {{ player.name }}
              </span>
            </div>
            <p v-else class="occupant-empty">Tidak ada pemain di petak ini.</p>
          </div>
        </section>
      </aside>
    </Transition>
  </Teleport>
</template>

<style scoped>
.tile-side-drawer {
  position: fixed;
  top: 68px;
  left: 14px;
  bottom: 84px;
  z-index: 33;
  width: min(320px, calc(100vw - 28px));
  display: flex;
  flex-direction: column;
  pointer-events: none;
}

.tile-inspector {
  pointer-events: auto;
  width: 100%;
  max-height: 100%;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 16px 18px;
  border: 1px solid var(--color-border-strong);
  border-top: 5px solid var(--tile-accent);
  border-radius: 18px;
  background: rgb(255 255 255 / 95%);
  backdrop-filter: blur(12px);
  box-shadow: 0 16px 38px rgb(8 36 25 / 18%);
}

.tile-inspector__header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.tile-inspector__badges {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 6px;
}

.tile-badge {
  padding: 3px 9px;
  border-radius: 999px;
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.tile-badge--index {
  background: var(--tile-accent);
  color: #ffffff;
}

.tile-badge--type {
  background: #e9f5ef;
  color: #176b50;
}

.tile-badge--provisional {
  background: #fff5db;
  color: #8a5a13;
}

.tile-inspector__header h3 {
  margin: 0;
  font-size: 20px;
  font-weight: 900;
  color: var(--color-text);
  display: flex;
  align-items: center;
  gap: 8px;
}

.tile-inspector__symbol {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 30px;
  height: 30px;
  padding: 0 6px;
  border-radius: 9px;
  background: #eef5f0;
  color: var(--tile-accent);
  font-size: 16px;
}

.tile-inspector__subtitle {
  margin: 4px 0 0;
  color: var(--color-text-soft);
  font-size: 12.5px;
  font-weight: 600;
}

.tile-inspector__close {
  flex-shrink: 0;
  min-width: 34px;
  min-height: 34px;
  padding: 4px 10px;
  border: 1px solid var(--color-border);
  border-radius: 10px;
  background: #ffffff;
  color: var(--color-text-soft);
  box-shadow: none;
  font-size: 13px;
  font-weight: 800;
}

.tile-inspector__close:hover:not(:disabled) {
  background: #f2f7f3;
  color: var(--color-text);
  box-shadow: none;
}

.tile-inspector__description {
  margin: 12px 0 0;
  color: var(--color-text);
  font-size: 13px;
  line-height: 1.55;
}

.tile-inspector__property {
  margin-top: 14px;
  padding-top: 14px;
  border-top: 1px solid var(--color-border);
  display: grid;
  gap: 12px;
}

.property-status-row {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.stat-box {
  padding: 10px 12px;
  border: 1px solid var(--color-border);
  border-radius: 12px;
  background: #ffffff;
}

.stat-label {
  display: block;
  font-size: 10.5px;
  font-weight: 800;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--color-text-soft);
  margin-bottom: 4px;
}

.stat-value {
  font-size: 13.5px;
  font-weight: 800;
  color: var(--color-text);
}

.owner-value {
  display: inline-flex;
  align-items: center;
  gap: 7px;
}

.owner-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  border: 1.5px solid #ffffff;
  box-shadow: 0 0 0 1px rgb(0 0 0 / 18%);
  flex-shrink: 0;
}

.property-price-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.price-card {
  padding: 10px 12px;
  border: 1px solid var(--color-border);
  border-radius: 11px;
  background: #ffffff;
  display: grid;
  gap: 3px;
}

.price-card--highlight {
  background: #eff7f2;
  border-color: #b7d7c5;
}

.price-card span {
  font-size: 11px;
  color: var(--color-text-soft);
}

.price-card strong {
  font-size: 13.5px;
  font-weight: 800;
  color: var(--color-text);
}

.rent-tiers-box,
.rent-breakdown {
  border: 1px solid var(--color-border);
  border-radius: 11px;
  background: #ffffff;
  padding: 9px 12px;
}

.rent-tiers-box {
  display: grid;
  gap: 6px;
}

.rent-breakdown summary {
  cursor: pointer;
  font-size: 12px;
  font-weight: 700;
  color: #176b50;
  user-select: none;
}

.rent-list {
  margin: 10px 0 2px;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px 16px;
}

.rent-list div {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  font-size: 12px;
  padding: 4px 0;
  border-bottom: 1px dashed var(--color-border);
}

.rent-list dt {
  color: var(--color-text-soft);
}

.rent-list dd {
  margin: 0;
  font-weight: 700;
  color: var(--color-text);
}

.tile-inspector__occupants {
  margin-top: 14px;
  padding-top: 12px;
  border-top: 1px solid var(--color-border);
}

.occupant-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 6px;
}

.occupant-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  border-radius: 999px;
  border: 1px solid var(--color-border);
  background: #ffffff;
  font-size: 12px;
  font-weight: 700;
}

.occupant-empty {
  margin: 4px 0 0;
  font-size: 12px;
  color: var(--color-text-soft);
}

.tile-popup-enter-active,
.tile-popup-leave-active {
  transition: opacity 180ms ease;
}

.tile-popup-enter-active .tile-inspector,
.tile-popup-leave-active .tile-inspector {
  transition: transform 180ms ease, opacity 180ms ease;
}

.tile-popup-enter-from,
.tile-popup-leave-to {
  opacity: 0;
}

.tile-popup-enter-from .tile-inspector,
.tile-popup-leave-to .tile-inspector {
  opacity: 0;
  transform: translateX(-16px);
}

@media (max-height: 540px) and (orientation: landscape) {
  .tile-side-drawer {
    top: 52px;
    left: 10px;
    bottom: 66px;
    width: min(286px, calc(100vw - 20px));
  }
}

@media (max-width: 600px) {
  .property-price-grid,
  .property-status-row,
  .rent-list {
    grid-template-columns: 1fr;
  }
}
</style>
