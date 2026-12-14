import * as THREE from "three";
import type { PawnMovementAnimation } from "../animation/pawnMovement";
import type { Player, PropertyState } from "../types/game";
import {
  BoardCameraController,
  type CameraStateSnapshot,
} from "./BoardCamera";
import { buildBoardGeometry } from "./BoardGeometry";
import {
  BoardInteractionController,
  type HoveredTileTooltip,
} from "./BoardInteraction";
import { DisposableRegistry } from "./BoardMaterials";
import { BoardObjectsManager } from "./BoardObjects";
import type { CameraPresetKey } from "./boardConfig";

export interface WniBoard3DCallbacks {
  onCameraStateChange?: (snapshot: CameraStateSnapshot) => void;
  onHoverChange?: (tooltip: HoveredTileTooltip | null) => void;
  onTileSelect?: (tileIndex: number) => void;
}

export class WniBoard3D {
  private readonly container: HTMLElement;
  private readonly registry = new DisposableRegistry();
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly cameraController: BoardCameraController;
  private readonly interactionController: BoardInteractionController;
  private readonly objectsManager: BoardObjectsManager;
  private readonly resizeObserver: ResizeObserver;

  private animationFrameId: number | null = null;
  private lastTimestampMs = 0;
  private disposed = false;
  private needsRender = true;
  private lastCameraSnapshotKey = "";
  private lastObjectsSyncKey = "";
  private lastSelectedTileIndex: number | null | undefined = undefined;

  constructor(container: HTMLElement, callbacks: WniBoard3DCallbacks = {}) {
    this.container = container;

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(
      Math.min(typeof window !== "undefined" ? window.devicePixelRatio : 1, 2),
    );
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.domElement.style.display = "block";
    this.renderer.domElement.style.width = "100%";
    this.renderer.domElement.style.height = "100%";
    this.renderer.domElement.style.cursor = "grab";
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();

    // Pencahayaan sesuai prototype wni-simulator-3d_v1_0_0.html
    const hemiLight = new THREE.HemisphereLight(0xffffff, 0x7a8f84, 0.95);
    this.scene.add(hemiLight);

    const dirLight = new THREE.DirectionalLight(0xffffff, 0.75);
    dirLight.position.set(8, 18, 12);
    this.scene.add(dirLight);

    // Geometri papan pentagon, 45 petak, label pulau, dan kartu tengah
    const builtBoard = buildBoardGeometry(this.registry);
    this.scene.add(builtBoard.root);

    // Landmark 3D, indikator properti, dan pion pemain
    this.objectsManager = new BoardObjectsManager(
      builtBoard.placementsByIndex,
      this.registry,
    );
    this.scene.add(this.objectsManager.getGroup());

    // Kamera & interaksi
    this.cameraController = new BoardCameraController(
      this.renderer.domElement,
      {
        onStateChange: (snapshot) => {
          const nextKey = `${snapshot.viewLabel}|${snapshot.isAutoRotate}|${snapshot.hasSavedView}`;
          if (nextKey !== this.lastCameraSnapshotKey) {
            this.lastCameraSnapshotKey = nextKey;
            callbacks.onCameraStateChange?.(snapshot);
          }
          this.markNeedsRender();
        },
        onPointerPressStart: () => {
          this.markNeedsRender();
          callbacks.onHoverChange?.(null);
        },
      },
    );

    this.interactionController = new BoardInteractionController({
      domElement: this.renderer.domElement,
      camera: this.cameraController.camera,
      tileMeshes: builtBoard.tileMeshes,
      onHoverChange: (tooltip) => {
        this.markNeedsRender();
        callbacks.onHoverChange?.(tooltip);
      },
      onTileClick: (tileIndex) => {
        this.markNeedsRender();
        callbacks.onTileSelect?.(tileIndex);
      },
    });

    this.resizeObserver = new ResizeObserver(() => {
      this.handleResize();
      this.markNeedsRender();
    });
    this.resizeObserver.observe(this.container);
    this.handleResize();

    this.lastTimestampMs = performance.now();
    this.needsRender = true;
    this.startLoop();
  }

  markNeedsRender(): void {
    if (!this.disposed) {
      this.needsRender = true;
    }
  }

  getCameraSnapshot(): CameraStateSnapshot {
    return this.cameraController.getSnapshot();
  }

  applyCameraPreset(key: CameraPresetKey): void {
    this.cameraController.applyPreset(key);
    this.markNeedsRender();
  }

  focusIsland(side: number): void {
    this.cameraController.focusIsland(side);
    this.markNeedsRender();
  }

  toggleAutoRotate(): void {
    this.cameraController.toggleAutoRotate();
    this.markNeedsRender();
  }

  saveCameraView(): void {
    this.cameraController.saveView();
    this.markNeedsRender();
  }

  loadCameraView(): boolean {
    const loaded = this.cameraController.loadView();
    this.markNeedsRender();
    return loaded;
  }

  resetCameraView(): void {
    this.cameraController.resetView();
    this.markNeedsRender();
  }

  zoomBy(factor: number): void {
    this.cameraController.zoomBy(factor);
    this.markNeedsRender();
  }

  syncGameState(params: {
    players: readonly Player[];
    movementAnimation: PawnMovementAnimation | null;
    propertyStates?: Record<string, PropertyState>;
    activePlayerId?: string | null;
    selectedTileIndex?: number | null;
  }): void {
    const playersKey = params.players
      .map((p) => `${p.id}:${p.position}:${p.color}`)
      .join(",");
    const animKey = params.movementAnimation
      ? `${params.movementAnimation.playerId}:${params.movementAnimation.currentTile}:${params.movementAnimation.currentStep}:${params.movementAnimation.isFinalHop ? 1 : 0}`
      : "none";
    const propsKey = params.propertyStates
      ? Object.entries(params.propertyStates)
          .map(
            ([k, v]) =>
              `${k}:${v.owner.kind}:${v.owner.kind === "player" ? v.owner.playerId : ""}:${v.housingLevel}`,
          )
          .sort()
          .join("|")
      : "";
    const objectsKey = `${playersKey}##${animKey}##${propsKey}##${params.activePlayerId ?? ""}`;

    if (objectsKey !== this.lastObjectsSyncKey) {
      this.lastObjectsSyncKey = objectsKey;
      this.objectsManager.syncProperties(params.propertyStates, params.players);
      this.objectsManager.syncPawns(
        params.players,
        params.movementAnimation,
        params.activePlayerId,
      );
      this.needsRender = true;
    }

    const nextSelected = params.selectedTileIndex ?? null;
    if (nextSelected !== this.lastSelectedTileIndex) {
      this.lastSelectedTileIndex = nextSelected;
      this.interactionController.setSelectedTileIndex(nextSelected);
      this.needsRender = true;
    }

    this.interactionController.syncGameContext(
      params.players,
      params.propertyStates,
      nextSelected,
    );
  }

  setSelectedTile(tileIndex: number | null): void {
    if (tileIndex !== this.lastSelectedTileIndex) {
      this.lastSelectedTileIndex = tileIndex;
      this.interactionController.setSelectedTileIndex(tileIndex);
      this.needsRender = true;
    }
  }

  private handleResize(): void {
    if (this.disposed) return;
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    if (width <= 0 || height <= 0) return;

    this.renderer.setSize(width, height, false);
    this.cameraController.setAspect(width, height);
    this.needsRender = true;
  }

  private startLoop(): void {
    const tick = (nowMs: number) => {
      if (this.disposed) return;
      this.animationFrameId = requestAnimationFrame(tick);

      const deltaSeconds = Math.max(0.001, (nowMs - this.lastTimestampMs) / 1000);
      this.lastTimestampMs = nowMs;

      // Render hanya saat kamera bergerak/bertransisi, pion beranimasi, atau ada perubahan state/interaksi
      const cameraMoving = this.cameraController.update(deltaSeconds);
      const objectsAnimating = this.objectsManager.update(deltaSeconds);

      if (this.needsRender || cameraMoving || objectsAnimating) {
        this.renderer.render(this.scene, this.cameraController.camera);
        this.needsRender = false;
      }
    };

    this.animationFrameId = requestAnimationFrame(tick);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    if (this.animationFrameId !== null) {
      cancelAnimationFrame(this.animationFrameId);
      this.animationFrameId = null;
    }

    this.resizeObserver.disconnect();
    this.interactionController.dispose();
    this.cameraController.dispose();
    this.registry.disposeAll();
    this.renderer.dispose();

    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
