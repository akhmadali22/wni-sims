<script setup lang="ts">
import { computed, ref } from "vue";
import { board, ISLANDS } from "../data/board";
import { getTileDetails } from "../data/tileDetails";
import type { Player, PropertyState } from "../types/game";
import type { PawnMovementAnimation } from "../animation/pawnMovement";
import { useGameBoard3D } from "../composables/useGameBoard3D";
import type { CameraPresetKey } from "../three/boardConfig";
import TileInspector from "./TileInspector.vue";

const props = defineProps<{
  players: Player[];
  movementAnimation: PawnMovementAnimation | null;
  propertyStates?: Record<string, PropertyState>;
  activePlayerId?: string | null;
}>();

const viewportRef = ref<HTMLElement | null>(null);
const selectedTileIndex = ref<number | null>(null);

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
} = useGameBoard3D({
  containerRef: viewportRef,
  players: () => props.players,
  movementAnimation: () => props.movementAnimation,
  propertyStates: () => props.propertyStates,
  activePlayerId: () => props.activePlayerId,
  selectedTileIndex: () => selectedTileIndex.value,
  onTileSelect: selectTile,
});

const CAMERA_PRESET_BUTTONS: readonly {
  key: CameraPresetKey;
  label: string;
}[] = [
  { key: "top", label: "Atas" },
  { key: "side", label: "Samping" },
  { key: "iso", label: "Isometrik" },
  { key: "low", label: "Dramatis" },
];

const ISLAND_FOCUS_ORDER = [2, 1, 3, 4, 0] as const;
const orderedIslands = computed(() =>
  ISLAND_FOCUS_ORDER.map((side) =>
    ISLANDS.find((island) => island.side === side),
  ).filter((item): item is (typeof ISLANDS)[number] => Boolean(item)),
);
</script>

<template>
  <section class="board-wrapper">
    <!-- Bilah kontrol kamera 3D (kiri atas) -->
    <div class="board-controls" aria-label="Kontrol tampilan papan 3D">
      <div class="board-controls-top">
        <div class="board-controls-brand">
          <strong>WNI Simulator 3D</strong>
          <span class="tile-count">{{ board.length }} petak</span>
        </div>

        <span class="view-badge" aria-live="polite">
          Tampilan: <strong>{{ cameraState.viewLabel }}</strong>
        </span>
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
          title="Perkecil papan"
          aria-label="Perkecil papan"
          @click="zoomBy(1.12)"
        >
          −
        </button>
        <button
          type="button"
          title="Perbesar papan"
          aria-label="Perbesar papan"
          @click="zoomBy(0.88)"
        >
          +
        </button>
      </div>

      <span class="board-help">
        Klik petak: detail · Seret: putar · Shift/klik kanan/2 jari: geser ·
        Scroll/cubit: zoom
      </span>
    </div>

    <!-- Kanvas WebGL 3D -->
    <div
      ref="viewportRef"
      class="pentagon-board-3d"
      role="region"
      aria-label="Papan permainan 3D pentagon lima pulau Indonesia"
    />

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

    <!-- Legenda pulau dan pemain di pojok kiri bawah -->
    <div class="board-legends" aria-label="Legenda pulau dan pemain">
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

      <div class="player-legend">
        <div
          v-for="player in players"
          :key="player.id"
          class="legend-item"
        >
          <span
            class="legend-color player-color"
            :style="{ backgroundColor: player.color }"
          />
          <span>{{ player.name }}</span>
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
  width: 100vw;
  height: 100vh;
  padding-right: 356px;
  touch-action: none;
  user-select: none;
  background:
    radial-gradient(circle at 42% 44%, #f4faf6 0%, #dcebe2 55%, #cfe2d7 100%);
}

.board-controls {
  position: fixed;
  top: 16px;
  left: 16px;
  right: 372px;
  z-index: 25;
  display: flex;
  flex-direction: column;
  gap: 7px;
  max-width: 720px;
  padding: 10px 14px;
  border: 1px solid rgb(179 207 191 / 92%);
  border-radius: 16px;
  background: rgb(255 255 255 / 88%);
  backdrop-filter: blur(10px);
  box-shadow: 0 10px 26px rgb(12 46 32 / 10%);
}

.board-controls-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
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

.tile-count {
  padding: 3px 9px;
  border-radius: 999px;
  background: #e9f5ef;
  color: #176b50;
  font-size: 11px;
  font-weight: 800;
}

.view-badge {
  padding: 4px 10px;
  border: 1px solid #cbded1;
  border-radius: 999px;
  background: #f5faf7;
  color: #4b6155;
  font-size: 11.5px;
}

.view-badge strong {
  color: #176b50;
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

.board-controls button {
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

.board-controls button:hover:not(:disabled) {
  border-color: #1d6b4a;
  background: #eef7f2;
  box-shadow: none;
}

.board-controls button.is-active {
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
  z-index: 40;
  pointer-events: none;
  display: grid;
  gap: 2px;
  padding: 6px 10px;
  border: 1px solid #b3cfbf;
  border-radius: 10px;
  background: rgb(255 255 255 / 94%);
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
  left: 16px;
  bottom: 16px;
  z-index: 20;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 16px;
  max-width: calc(100vw - 388px);
  padding: 9px 14px;
  border: 1px solid rgb(220 232 224 / 92%);
  border-radius: 14px;
  background: rgb(255 255 255 / 88%);
  backdrop-filter: blur(10px);
  box-shadow: 0 8px 22px rgb(12 46 32 / 8%);
  pointer-events: none;
}

.island-legend,
.player-legend {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 14px;
}

.player-legend {
  padding-left: 14px;
  border-left: 1px solid #d5e2da;
}

.legend-item {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11.5px;
  font-weight: 700;
}

.legend-color {
  width: 11px;
  height: 11px;
  flex: 0 0 auto;
  border-radius: 3px;
}

.player-color {
  border: 2px solid white;
  border-radius: 50%;
  box-shadow: 0 0 0 1px #ccd4ce;
}

@media (max-width: 960px) {
  .board-controls {
    right: 16px;
    max-width: none;
  }

  .pentagon-board-3d {
    padding-right: 0;
    padding-bottom: 40vh;
  }

  .board-legends {
    display: none;
  }
}

@media (max-width: 600px) {
  .board-help,
  .row-label {
    display: none;
  }

  .board-controls {
    padding: 8px 10px;
    gap: 5px;
  }
}
</style>
