import {
  onBeforeUnmount,
  onMounted,
  ref,
  shallowRef,
  watch,
  type Ref,
} from "vue";
import type { PawnMovementAnimation } from "../animation/pawnMovement";
import type { Player, PropertyState } from "../types/game";
import type { CameraStateSnapshot } from "../three/BoardCamera";
import type { HoveredTileTooltip } from "../three/BoardInteraction";
import { WniBoard3D } from "../three/WniBoard3D";
import { CAMERA_PRESETS, type CameraPresetKey } from "../three/boardConfig";

export interface UseGameBoard3DOptions {
  containerRef: Ref<HTMLElement | null>;
  players: () => readonly Player[];
  movementAnimation: () => PawnMovementAnimation | null;
  propertyStates: () => Record<string, PropertyState> | undefined;
  activePlayerId: () => string | null | undefined;
  dice?: () => [number, number] | null;
  selectedTileIndex?: () => number | null;
  onTileSelect: (tileIndex: number) => void;
  onRendererError?: (error: unknown) => void;
}

export function useGameBoard3D(options: UseGameBoard3DOptions) {
  const boardInstance = shallowRef<WniBoard3D | null>(null);
  const cameraState = ref<CameraStateSnapshot>({
    viewLabel: CAMERA_PRESETS.iso.label,
    isAutoRotate: false,
    hasSavedView: false,
  });
  const hoveredTooltip = ref<HoveredTileTooltip | null>(null);

  function syncNow(): void {
    boardInstance.value?.syncGameState({
      players: options.players(),
      movementAnimation: options.movementAnimation(),
      propertyStates: options.propertyStates(),
      activePlayerId: options.activePlayerId(),
      dice: options.dice?.() ?? null,
      selectedTileIndex: options.selectedTileIndex?.() ?? null,
    });
  }

  onMounted(() => {
    const el = options.containerRef.value;
    if (!el) return;

    let instance: WniBoard3D;
    try {
      instance = new WniBoard3D(el, {
        onCameraStateChange: (snapshot) => {
          cameraState.value = snapshot;
        },
        onHoverChange: (tooltip) => {
          hoveredTooltip.value = tooltip;
        },
        onTileSelect: (tileIndex) => {
          options.onTileSelect(tileIndex);
        },
      });
    } catch (error) {
      options.onRendererError?.(error);
      return;
    }

    boardInstance.value = instance;
    cameraState.value = instance.getCameraSnapshot();
    syncNow();
  });

  watch(
    [
      options.players,
      options.movementAnimation,
      options.propertyStates,
      options.activePlayerId,
      () => options.dice?.() ?? null,
      () => options.selectedTileIndex?.() ?? null,
    ],
    () => {
      syncNow();
    },
    { deep: true },
  );

  onBeforeUnmount(() => {
    boardInstance.value?.dispose();
    boardInstance.value = null;
    hoveredTooltip.value = null;
  });

  return {
    cameraState,
    hoveredTooltip,
    applyCameraPreset: (key: CameraPresetKey) =>
      boardInstance.value?.applyCameraPreset(key),
    focusIsland: (side: number) => boardInstance.value?.focusIsland(side),
    toggleAutoRotate: () => boardInstance.value?.toggleAutoRotate(),
    saveCameraView: () => boardInstance.value?.saveCameraView(),
    loadCameraView: () => boardInstance.value?.loadCameraView() ?? false,
    resetCameraView: () => boardInstance.value?.resetCameraView(),
    zoomBy: (factor: number) => boardInstance.value?.zoomBy(factor),
    setAmbientEnabled: (enabled: boolean) =>
      boardInstance.value?.setAmbientEnabled(enabled),
    setSeason: (season: "semi" | "panas" | "gugur" | "dingin") =>
      boardInstance.value?.setSeason(season),
  };
}
