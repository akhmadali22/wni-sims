<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { board, ISLANDS } from "../data/board";
import { getTileDetails } from "../data/tileDetails";
import type { Player, PropertyState } from "../types/game";
import type { PawnMovementAnimation } from "../animation/pawnMovement";
import { useGameBoard3D } from "../composables/useGameBoard3D";
import type { SeasonType } from "../three/BoardObjects";
import type { CameraPresetKey } from "../three/boardConfig";
import TileInspector from "./TileInspector.vue";

const props = defineProps<{
  players: Player[];
  movementAnimation: PawnMovementAnimation | null;
  propertyStates?: Record<string, PropertyState>;
  activePlayerId?: string | null;
  dice?: [number, number] | null;
  phone?: boolean;
  focusTileRequest?: { tileIndex: number; seq: number } | null;
  highlightedTileIndex?: number | null;
}>();
const emit = defineEmits<{
  landscape: [];
  "renderer-error": [error: unknown];
}>();

const viewportRef = ref<HTMLElement | null>(null);
const selectedTileIndex = ref<number | null>(null);
const isCameraMenuOpen = ref(false);
const dismissPortraitHint = ref(false);
const isAmbientEnabled = ref(true);
const SEASONS: readonly { id: SeasonType; icon: string; label: string }[] = [
  { id: "semi", icon: "🌸", label: "Semi" },
  { id: "panas", icon: "☀️", label: "Kemarau" },
  { id: "gugur", icon: "🍂", label: "Gugur" },
  { id: "dingin", icon: "❄️", label: "Salju" },
];
const seasonIndex = ref(0);
const currentSeason = computed(() => SEASONS[seasonIndex.value] ?? SEASONS[0]);
let seasonTimer: ReturnType<typeof setInterval> | null = null;

function cycleSeason(): void {
  seasonIndex.value = (seasonIndex.value + 1) % SEASONS.length;
  setSeason(currentSeason.value.id);
}

onMounted(() => {
  seasonTimer = setInterval(() => {
    if (isAmbientEnabled.value && !document.hidden) {
      cycleSeason();
    }
  }, 24000);
});

onBeforeUnmount(() => {
  if (seasonTimer) {
    clearInterval(seasonTimer);
    seasonTimer = null;
  }
});

const selectedTileDetails = computed(() =>
  selectedTileIndex.value === null
    ? null
    : getTileDetails(
        selectedTileIndex.value,
        props.players,
        props.propertyStates,
      ),
);

function selectTile(index: number): void {
  selectedTileIndex.value =
    selectedTileIndex.value === index ? null : index;
}

function toggleAmbient(): void {
  isAmbientEnabled.value = !isAmbientEnabled.value;
  setAmbientEnabled(isAmbientEnabled.value);
}

function toggleActiveTileDetails(): void {
  if (selectedTileIndex.value !== null) {
    selectedTileIndex.value = null;
    return;
  }
  const active =
    props.players.find((p) => p.id === props.activePlayerId) ?? props.players[0];
  selectedTileIndex.value = active ? active.position : 0;
}

const {
  cameraState,
  hoveredTooltip,
  applyCameraPreset,
  focusIsland,
  toggleAutoRotate,
  saveCameraView,
  loadCameraView,
  resetCameraView,
  zoomBy,
  setAmbientEnabled,
  setSeason,
} = useGameBoard3D({
  containerRef: viewportRef,
  players: () => props.players,
  movementAnimation: () => props.movementAnimation,
  propertyStates: () => props.propertyStates,
  activePlayerId: () => props.activePlayerId,
  dice: () => props.dice ?? null,
  selectedTileIndex: () => selectedTileIndex.value ?? props.highlightedTileIndex ?? null,
  onTileSelect: selectTile,
  onRendererError: (error) => emit("renderer-error", error),
});

watch(
  () => props.focusTileRequest?.seq,
  () => {
    const req = props.focusTileRequest;
    if (!req) return;
    selectedTileIndex.value = req.tileIndex;
    const tile = board[req.tileIndex];
    if (tile?.island) {
      const side = ISLANDS.find((i) => i.name === tile.island)?.side;
      if (side !== undefined) {
        focusIsland(side);
      }
    }
  },
);

const CAMERA_PRESET_BUTTONS: readonly {
  key: CameraPresetKey;
  label: string;
}[] = [
  { key: "top", label: "Atas" },
  { key: "side", label: "Samping" },
  { key: "iso", label: "Isometrik" },
  { key: "low", label: "Dramatis" },
];

const ISLAND_FOCUS_ORDER = [2, 3, 4, 0, 1] as const;
const orderedIslands = computed(() =>
  ISLAND_FOCUS_ORDER.map((side) =>
    ISLANDS.find((island) => island.side === side),
  ).filter((item): item is (typeof ISLANDS)[number] => Boolean(item)),
);
</script>

<template>
  <section class="board-wrapper">
    <!-- Kanvas WebGL 3D penuh layar tanpa distorsi rasio -->
    <div
      ref="viewportRef"
      class="pentagon-board-3d"
      role="region"
      aria-label="Papan permainan 3D pentagon lima pulau Indonesia"
    />

    <!-- Bilah HUD Atas (Board-Centric) -->
    <header class="hud-topbar" aria-label="Bilah informasi permainan">
      <div class="hud-topbar-main">
        <slot name="top-hud" />
      </div>

      <div class="hud-camera-bar" aria-label="Kontrol cepat kamera 3D">
        <button
          type="button"
          class="hud-icon-btn"
          title="Perkecil papan"
          aria-label="Perkecil papan"
          @click="zoomBy(1.12)"
        >
          −
        </button>
        <button
          type="button"
          class="hud-icon-btn"
          title="Perbesar papan"
          aria-label="Perbesar papan"
          @click="zoomBy(0.88)"
        >
          +
        </button>
        <button
          type="button"
          class="hud-pill-btn"
          :class="{ 'is-active': isCameraMenuOpen }"
          :aria-expanded="isCameraMenuOpen"
          aria-label="Buka pengaturan kamera 3D"
          @click="isCameraMenuOpen = !isCameraMenuOpen"
        >
          <span>Kamera</span>
          <small>{{ cameraState.viewLabel }}</small>
        </button>
        <button
          type="button"
          class="hud-pill-btn"
          aria-label="Ganti musim cuaca 4 musim"
          title="Klik untuk mengganti musim"
          @click="cycleSeason"
        >
          <span>{{ currentSeason.icon }} {{ currentSeason.label }}</span>
        </button>
        <button
          type="button"
          class="hud-pill-btn"
          :class="{ 'is-active': selectedTileIndex !== null }"
          :aria-expanded="selectedTileIndex !== null"
          aria-label="Buka panel detail petak"
          @click="toggleActiveTileDetails"
        >
          <span>Detail</span>
        </button>
        <slot name="top-actions" />
      </div>
    <!-- Popover Pengaturan Kamera 3D (collapsible agar papan tetap dominan) -->
    <div
      v-if="isCameraMenuOpen"
      class="board-controls-popover"
      aria-label="Kontrol tampilan papan 3D"
    >
      <div class="board-controls-top">
        <div class="board-controls-brand">
          <strong>Kamera 3D</strong>
          <span class="tile-count">{{ board.length }} petak</span>
        </div>
        <button
          type="button"
          class="popover-close-btn"
          aria-label="Tutup pengaturan kamera"
          @click="isCameraMenuOpen = false"
        >
          ✕
        </button>
      </div>

      <div class="board-controls-row">
        <span class="row-label">Tampilan</span>
        <button
          v-for="preset in CAMERA_PRESET_BUTTONS"
          :key="preset.key"
          type="button"
          :class="{ 'is-active': cameraState.viewLabel === preset.label }"
          @click="applyCameraPreset(preset.key)"
        >
          {{ preset.label }}
        </button>
        <button
          type="button"
          :class="{ 'is-active': cameraState.isAutoRotate }"
          @click="toggleAutoRotate"
        >
          Putar otomatis
        </button>
      </div>

      <div class="board-controls-row">
        <span class="row-label">Fokus</span>
        <button
          v-for="island in orderedIslands"
          :key="island.name"
          type="button"
          :class="{
            'is-active': cameraState.viewLabel === `Fokus ${island.name}`,
          }"
          @click="focusIsland(island.side)"
        >
          {{ island.name }}
        </button>
      </div>

      <div class="board-controls-row">
        <span class="row-label">Kustom</span>
        <button type="button" @click="saveCameraView">Simpan view</button>
        <button
          type="button"
          :disabled="!cameraState.hasSavedView"
          @click="loadCameraView"
        >
          Panggil view
        </button>
        <button type="button" @click="resetCameraView">Reset</button>
        <button
          type="button"
          :class="{ 'is-active': isAmbientEnabled }"
          :aria-pressed="isAmbientEnabled"
          @click="toggleAmbient"
        >
          Ambien {{ isAmbientEnabled ? "Aktif" : "Mati" }}
        </button>
      </div>

      <span class="board-help">
        Klik petak: detail · Seret: putar · Shift/klik kanan/2 jari: geser ·
        Scroll/cubit: zoom
      </span>
    </div>
    </header>

    <!-- Tooltip Hover Petak -->
    <div
      v-if="hoveredTooltip"
      class="tile-tooltip"
      :style="{
        left: `${hoveredTooltip.clientX + 14}px`,
        top: `${hoveredTooltip.clientY + 14}px`,
      }"
    >
      <strong>{{ hoveredTooltip.title }}</strong>
      <small v-if="hoveredTooltip.subtitle">{{ hoveredTooltip.subtitle }}</small>
    </div>

    <!-- Panel informasi petak saat diklik -->
    <TileInspector
      :details="selectedTileDetails"
      @close="selectedTileIndex = null"
    />

    <!-- Legenda Pulau Ringkas (Pojok Kiri Bawah) -->
    <div class="board-legends" aria-label="Legenda pulau">
      <div class="island-legend">
        <div
          v-for="island in ISLANDS"
          :key="island.name"
          class="legend-item"
        >
          <span
            class="legend-color"
            :style="{ backgroundColor: island.color }"
          />
          <span>{{ island.name }}</span>
        </div>
      </div>
    </div>

    <!-- Dock Aksi Mengambang di Bawah Tengah -->
    <div class="hud-bottom-dock">
      <slot name="bottom-dock" />
    </div>

    <!-- Anjuran Mode Landscape saat dibuka di HP posisi Portrait -->
    <div
      v-if="phone && !dismissPortraitHint"
      class="portrait-rotate-overlay"
      role="dialog"
      aria-label="Anjuran mode landscape"
    >
      <div class="portrait-rotate-card">
        <span class="portrait-rotate-icon" aria-hidden="true">📱↻</span>
        <strong>Putar HP ke Posisi Landscape</strong>
        <p>
          WNI Simulator 3D dirancang untuk mode mendatar (landscape) agar papan
          pentagon, kartu pemain, dan tombol aksi tampil lega dan nyaman.
        </p>
        <div class="portrait-rotate-actions">
          <button
            type="button"
            class="portrait-landscape-btn"
          @click="emit('landscape')"
          >
            Aktifkan Mode Landscape
          </button>
          <button
            type="button"
            class="portrait-dismiss-btn"
            @click="dismissPortraitHint = true"
          >
            Tetap Lanjut di Portrait
          </button>
        </div>
      </div>
    </div>

    <slot />
  </section>
</template>

<style scoped>
.board-wrapper {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
}

.pentagon-board-3d {
  position: fixed;
  inset: 0;
  z-index: 1;
  width: 100%;
  height: 100%;
  touch-action: none;
  user-select: none;
  background:
    radial-gradient(circle at 50% 50%, #9ad9e6 0%, #55aec4 48%, #2b7b96 100%);
}

.hud-topbar {
  position: fixed;
  top: max(8px, env(safe-area-inset-top));
  left: max(8px, env(safe-area-inset-left));
  right: max(8px, env(safe-area-inset-right));
  z-index: 30;
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px 10px;
  pointer-events: none;
}

.hud-topbar-main,
.hud-camera-bar {
  pointer-events: auto;
  display: flex;
  align-items: center;
  gap: 6px;
}

.hud-topbar-main {
  min-width: 0;
  flex: 1 1 620px;
  flex-wrap: wrap;
}

.hud-camera-bar {
  flex: 0 1 auto;
  flex-wrap: wrap;
  justify-content: flex-end;
  margin-left: auto;
  max-width: 100%;
  padding: 5px 8px;
  border: 1px solid rgb(186 218 206 / 90%);
  border-radius: 14px;
  background: rgb(255 255 255 / 90%);
  backdrop-filter: blur(12px);
  box-shadow: 0 8px 22px rgb(10 42 36 / 12%);
}

.hud-icon-btn,
.hud-pill-btn {
  min-height: 30px;
  padding: 4px 10px;
  border: 1px solid #c2dcd0;
  border-radius: 10px;
  background: #ffffff;
  color: #16372a;
  box-shadow: none;
  font: inherit;
  font-size: 12px;
  font-weight: 800;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.hud-icon-btn {
  min-width: 30px;
  justify-content: center;
  padding: 4px 8px;
  font-size: 15px;
}

.hud-pill-btn small {
  padding: 2px 6px;
  border-radius: 999px;
  background: #e9f5ef;
  color: #176b50;
  font-size: 10.5px;
  font-weight: 800;
}

.hud-icon-btn:hover,
.hud-pill-btn:hover,
.hud-pill-btn.is-active {
  border-color: #1d6b4a;
  background: #eef7f2;
  box-shadow: none;
}

.hud-pill-btn.is-active {
  background: #1d6b4a;
  color: #ffffff;
}

.hud-pill-btn.is-active small {
  background: rgb(255 255 255 / 22%);
  color: #ffffff;
}

.board-controls-popover {
  position: absolute;
  top: calc(100% + 6px);
  right: 0;
  z-index: 35;
  pointer-events: auto;
  max-height: 55dvh;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: min(440px, calc(100vw - 28px));
  padding: 12px 14px;
  border: 1px solid rgb(179 207 191 / 92%);
  border-radius: 16px;
  background: rgb(255 255 255 / 95%);
  backdrop-filter: blur(12px);
  box-shadow: 0 14px 34px rgb(10 42 36 / 18%);
}

.board-controls-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.board-controls-brand {
  display: flex;
  align-items: center;
  gap: 8px;
}

.board-controls-brand strong {
  color: var(--color-green-deep);
  font-size: 14px;
  font-weight: 900;
  letter-spacing: -0.02em;
}

.popover-close-btn {
  min-width: 26px;
  min-height: 26px;
  padding: 0;
  border: 1px solid #cbded1;
  border-radius: 8px;
  background: #f5faf7;
  color: #17382b;
  box-shadow: none;
  font-size: 12px;
  font-weight: 800;
  cursor: pointer;
}

.tile-count {
  padding: 3px 9px;
  border-radius: 999px;
  background: #e9f5ef;
  color: #176b50;
  font-size: 11px;
  font-weight: 800;
}

.board-controls-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
}

.row-label {
  min-width: 54px;
  color: #5b6d62;
  font-size: 11px;
  font-weight: 700;
}

.board-controls-popover .board-controls-row button {
  min-width: 30px;
  min-height: 28px;
  padding: 4px 9px;
  border: 1px solid #b3cfbf;
  border-radius: 9px;
  background: #ffffff;
  color: #17382b;
  box-shadow: none;
  font: inherit;
  font-size: 11.5px;
  font-weight: 700;
  cursor: pointer;
}

.board-controls-popover .board-controls-row button:hover:not(:disabled) {
  border-color: #1d6b4a;
  background: #eef7f2;
  box-shadow: none;
}

.board-controls-popover .board-controls-row button.is-active {
  background: #1d6b4a;
  border-color: #1d6b4a;
  color: #ffffff;
}

.board-help {
  color: #5b6d62;
  font-size: 11px;
  font-weight: 600;
}

.tile-tooltip {
  position: fixed;
  z-index: 45;
  pointer-events: none;
  display: grid;
  gap: 2px;
  padding: 6px 10px;
  border: 1px solid #b3cfbf;
  border-radius: 10px;
  background: rgb(255 255 255 / 95%);
  backdrop-filter: blur(8px);
  box-shadow: 0 8px 20px rgb(12 46 32 / 14%);
  color: #17382b;
  font-size: 12px;
  white-space: nowrap;
}

.tile-tooltip small {
  color: #5b6d62;
  font-size: 11px;
  font-weight: 600;
}

.board-legends {
  position: fixed;
  left: 14px;
  bottom: 14px;
  z-index: 20;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
  padding: 7px 12px;
  border: 1px solid rgb(220 232 224 / 92%);
  border-radius: 12px;
  background: rgb(255 255 255 / 88%);
  backdrop-filter: blur(10px);
  box-shadow: 0 8px 22px rgb(12 46 32 / 10%);
  pointer-events: none;
}

.island-legend {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 12px;
}

.legend-item {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 11px;
  font-weight: 700;
}

.legend-color {
  width: 10px;
  height: 10px;
  flex: 0 0 auto;
  border-radius: 3px;
}

.hud-bottom-dock {
  position: fixed;
  left: 50%;
  bottom: 14px;
  transform: translateX(-50%);
  z-index: 30;
  max-width: calc(100vw - 28px);
  pointer-events: none;
}

.hud-bottom-dock > * {
  pointer-events: auto;
}

.board-wrapper .hud-bottom-dock {
  bottom: max(10px, env(safe-area-inset-bottom));
}

.portrait-rotate-overlay {
  display: none;
}

@media (max-width: 900px) and (orientation: portrait) {
  .portrait-rotate-overlay {
    position: fixed;
    inset: 0;
    z-index: 60;
    display: grid;
    place-items: center;
    padding: 24px;
    background: rgb(11 38 30 / 76%);
    backdrop-filter: blur(8px);
  }

  .portrait-rotate-card {
    display: grid;
    justify-items: center;
    gap: 10px;
    max-width: 320px;
    padding: 24px 20px;
    border: 1px solid rgb(186 218 206 / 90%);
    border-radius: 20px;
    background: #ffffff;
    box-shadow: 0 20px 44px rgb(8 30 24 / 30%);
    text-align: center;
  }

  .portrait-rotate-icon {
    font-size: 34px;
    line-height: 1;
  }

  .portrait-rotate-card strong {
    color: var(--color-green-deep);
    font-size: 16px;
    font-weight: 900;
  }

  .portrait-rotate-card p {
    margin: 0;
    color: #4f6459;
    font-size: 12.5px;
    line-height: 1.5;
  }

  .portrait-rotate-actions {
    display: grid;
    width: 100%;
    gap: 8px;
    margin-top: 4px;
  }

  .portrait-landscape-btn {
    width: 100%;
    padding: 10px 14px;
    border-radius: 12px;
    font-size: 13px;
    font-weight: 800;
  }

  .portrait-dismiss-btn {
    width: 100%;
    padding: 8px 14px;
    border: 1px solid #b3cfbf;
    border-radius: 10px;
    background: #f5faf7;
    color: #17382b;
    box-shadow: none;
    font-size: 12px;
    font-weight: 800;
  }
}

@media (max-width: 1100px), (max-height: 540px) and (orientation: landscape) {
  .board-legends {
    display: none;
  }
}

@media (max-height: 540px) and (orientation: landscape) {
  .hud-topbar {
    top: 8px;
    left: 10px;
    right: 10px;
    gap: 6px;
  }

  .hud-camera-bar {
    padding: 4px 6px;
    gap: 5px;
  }

  .hud-pill-btn small {
    display: none;
  }

  .hud-bottom-dock {
    bottom: 8px;
  }

}

@media (max-width: 760px) {
  .hud-topbar {
    flex-wrap: wrap;
    top: 8px;
    left: 8px;
    right: 8px;
    gap: 6px;
  }

  .hud-camera-bar {
    margin-left: auto;
  }

  .hud-pill-btn small {
    display: none;
  }

  .hud-bottom-dock {
    bottom: 10px;
    width: calc(100vw - 16px);
  }
}
</style>
