<script setup lang="ts">
import * as THREE from "three";
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import {
  buildPawnCharacter,
  getPawnFigureById,
  PAWN_FIGURES,
} from "../three/PawnFigures";

const props = defineProps<{
  modelValue: string;
  baseColor: string;
  playerLabel?: string;
}>();

const emit = defineEmits<{
  "update:modelValue": [value: string];
}>();

const canvasRef = ref<HTMLCanvasElement | null>(null);
const selectedFigure = computed(() => getPawnFigureById(props.modelValue));
const currentIdx = computed(() =>
  Math.max(
    0,
    PAWN_FIGURES.findIndex((f) => f.id === props.modelValue),
  ),
);

let renderer: THREE.WebGLRenderer | null = null;
let scene: THREE.Scene | null = null;
let camera: THREE.PerspectiveCamera | null = null;
let currentGroup: THREE.Group | null = null;
let rafId = 0;

function disposeCurrentModel() {
  if (!currentGroup || !scene) return;
  scene.remove(currentGroup);
  currentGroup.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry?.dispose();
      if (Array.isArray(obj.material)) {
        obj.material.forEach((m) => m.dispose());
      } else {
        obj.material?.dispose();
      }
    }
  });
  currentGroup = null;
}

function rebuildPreviewModel() {
  if (!scene) return;
  disposeCurrentModel();
  const built = buildPawnCharacter(props.modelValue, props.baseColor, 0.85);
  built.group.position.set(0, -1.0, 0);
  scene.add(built.group);
  currentGroup = built.group;
}

function animate() {
  rafId = requestAnimationFrame(animate);
  if (currentGroup) {
    currentGroup.rotation.y += 0.015;
  }
  if (renderer && scene && camera) {
    renderer.render(scene, camera);
  }
}

onMounted(() => {
  const cv = canvasRef.value;
  if (!cv) return;
  try {
    renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(96, 112, false);

    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(34, 96 / 112, 0.1, 30);
    camera.position.set(0, 0.25, 4.3);
    camera.lookAt(0, 0.1, 0);

    scene.add(new THREE.HemisphereLight(0xffffff, 0x8b959e, 1.0));
    const dir = new THREE.DirectionalLight(0xffffff, 0.95);
    dir.position.set(2, 4, 3);
    scene.add(dir);

    rebuildPreviewModel();
    rafId = requestAnimationFrame(animate);
  } catch {
    // Abaikan jika WebGL tidak tersedia di lingkungan uji headless
  }
});

watch(
  () => [props.modelValue, props.baseColor],
  () => {
    rebuildPreviewModel();
  },
);

onUnmounted(() => {
  cancelAnimationFrame(rafId);
  disposeCurrentModel();
  renderer?.dispose();
  renderer = null;
  scene = null;
  camera = null;
});

function prevFigure() {
  const nextIdx = (currentIdx.value + PAWN_FIGURES.length - 1) % PAWN_FIGURES.length;
  emit("update:modelValue", PAWN_FIGURES[nextIdx].id);
}

function nextFigure() {
  const nextIdx = (currentIdx.value + 1) % PAWN_FIGURES.length;
  emit("update:modelValue", PAWN_FIGURES[nextIdx].id);
}
</script>

<template>
  <div class="pawn-picker" :aria-label="`Pilih figur ${playerLabel ?? 'pion'}`">
    <div class="pawn-picker__stage" :style="{ '--pawn-base': baseColor }">
      <canvas ref="canvasRef" width="96" height="112" class="pawn-picker__canvas" />
      <span class="pawn-picker__base-dot" :style="{ backgroundColor: baseColor }" />
    </div>

    <div class="pawn-picker__controls">
      <div class="pawn-picker__nav">
        <button
          type="button"
          class="pawn-nav-btn"
          aria-label="Figur sebelumnya"
          @click="prevFigure"
        >
          ◀
        </button>
        <div class="pawn-picker__name">
          <small>Figur #{{ Number(selectedFigure.id) + 1 }} / {{ PAWN_FIGURES.length }}</small>
          <strong>{{ selectedFigure.displayName }}</strong>
        </div>
        <button
          type="button"
          class="pawn-nav-btn"
          aria-label="Figur berikutnya"
          @click="nextFigure"
        >
          ▶
        </button>
      </div>

      <div class="pawn-picker__chips" role="listbox" aria-label="Daftar 24 figur">
        <button
          v-for="fig in PAWN_FIGURES"
          :key="fig.id"
          type="button"
          role="option"
          :aria-selected="fig.id === modelValue"
          class="pawn-chip"
          :class="{ 'pawn-chip--active': fig.id === modelValue }"
          @click="emit('update:modelValue', fig.id)"
        >
          {{ fig.nameLines[0] }}
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.pawn-picker {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  border-radius: 12px;
  border: 1px solid rgba(25, 58, 43, 0.14);
  background: #f7faf8;
  width: 100%;
}

.pawn-picker__stage {
  position: relative;
  width: 72px;
  height: 84px;
  border-radius: 10px;
  background: radial-gradient(circle at 50% 45%, #ffffff, #e4ece7);
  border: 1px solid rgba(25, 58, 43, 0.12);
  display: grid;
  place-items: center;
  flex-shrink: 0;
  overflow: hidden;
}

.pawn-picker__canvas {
  width: 72px;
  height: 84px;
  display: block;
}

.pawn-picker__base-dot {
  position: absolute;
  bottom: 4px;
  right: 4px;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  border: 1.5px solid #ffffff;
  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.2);
}

.pawn-picker__controls {
  flex: 1;
  min-width: 0;
  display: grid;
  gap: 6px;
}

.pawn-picker__nav {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

.pawn-nav-btn {
  width: 28px;
  height: 28px;
  padding: 0;
  border-radius: 8px;
  border: 1px solid rgba(22, 48, 36, 0.2);
  background: #ffffff;
  color: #163024;
  font-size: 11px;
  cursor: pointer;
  flex-shrink: 0;
}

.pawn-picker__name {
  min-width: 0;
  text-align: center;
  display: grid;
}

.pawn-picker__name small {
  font-size: 10px;
  color: #537060;
}

.pawn-picker__name strong {
  font-size: 12px;
  color: #163024;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.pawn-picker__chips {
  display: flex;
  gap: 4px;
  overflow-x: auto;
  padding-bottom: 2px;
  scrollbar-width: thin;
}

.pawn-chip {
  padding: 3px 8px;
  border-radius: 999px;
  border: 1px solid rgba(22, 48, 36, 0.16);
  background: #ffffff;
  color: #204232;
  font-size: 10.5px;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
}

.pawn-chip--active {
  background: #167956;
  color: #ffffff;
  border-color: #167956;
}
</style>
