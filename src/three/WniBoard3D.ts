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
import { BoardObjectsManager, type SeasonType } from "./BoardObjects";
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
  private ambientTimerId: number | null = null;
  private lastTimestampMs = 0;
  private disposed = false;
  private needsRender = true;
  private lastCameraSnapshotKey = "";
  private lastObjectsSyncKey = "";
  private lastPropertyShadowKey = "";
  private lastSelectedTileIndex: number | null | undefined = undefined;
  private renderCount = 0;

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
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.domElement.style.display = "block";
    this.renderer.domElement.style.width = "100%";
    this.renderer.domElement.style.height = "100%";
    this.renderer.domElement.style.cursor = "grab";
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x9fd8e3, 0.0085);

    // Pencahayaan hangat kepulauan dengan bayangan lembut (PCFSoftShadowMap)
    const hemiLight = new THREE.HemisphereLight(0xf6fcff, 0x3b6e6c, 0.74);
    this.scene.add(hemiLight);

    const dirLight = new THREE.DirectionalLight(0xfff8eb, 1.05);
    dirLight.position.set(11, 22, 13);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.set(1024, 1024);
    dirLight.shadow.camera.near = 4;
    dirLight.shadow.camera.far = 48;
    dirLight.shadow.camera.left = -15;
    dirLight.shadow.camera.right = 15;
    dirLight.shadow.camera.top = 15;
    dirLight.shadow.camera.bottom = -15;
    dirLight.shadow.bias = -0.0004;
    dirLight.shadow.normalBias = 0.025;
    this.scene.add(dirLight);

    const fillLight = new THREE.DirectionalLight(0xcbe8f0, 0.34);
    fillLight.position.set(-12, 10, -10);
    this.scene.add(fillLight);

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

    this.markNeedsRender();
  }

  markNeedsRender(): void {
    if (!this.disposed) {
      this.needsRender = true;
      if (this.animationFrameId === null) {
        this.lastTimestampMs = performance.now();
        this.animationFrameId = requestAnimationFrame(this.tick);
      }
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
    dice?: [number, number] | null;
  }): void {
    const playersKey = params.players
      .map((p) => `${p.id}:${p.position}:${p.color}:${p.avatarId ?? ""}`)
      .join(",");
    const animKey = params.movementAnimation
      ? `${params.movementAnimation.playerId}:${params.movementAnimation.currentTile}:${params.movementAnimation.currentStep}:${params.movementAnimation.isFinalHop ? 1 : 0}`
      : "none";
    const propsKey = params.propertyStates
      ? Object.entries(params.propertyStates)
          .map(
            ([k, v]) =>
              `${k}:${v.owner.kind}:${v.owner.kind === "player" ? v.owner.playerId : ""}:${v.housingLevel}:${v.isConvertedTol ? 1 : 0}`,
          )
          .sort()
          .join("|")
      : "";
    const diceKey = params.dice ? `${params.dice[0]}-${params.dice[1]}` : "none";
    const objectsKey = `${playersKey}##${animKey}##${propsKey}##${params.activePlayerId ?? ""}##${diceKey}`;

    if (objectsKey !== this.lastObjectsSyncKey) {
      this.lastObjectsSyncKey = objectsKey;
      if (propsKey !== this.lastPropertyShadowKey) {
        this.lastPropertyShadowKey = propsKey;
        this.renderer.shadowMap.needsUpdate = true;
      }
      this.objectsManager.syncProperties(params.propertyStates, params.players);
      this.objectsManager.syncPawns(
        params.players,
        params.movementAnimation,
        params.activePlayerId,
      );
      this.objectsManager.syncDice(
        params.dice,
        params.movementAnimation?.currentStep === 0,
      );
      this.markNeedsRender();
    }

    const nextSelected = params.selectedTileIndex ?? null;
    if (nextSelected !== this.lastSelectedTileIndex) {
      this.lastSelectedTileIndex = nextSelected;
      this.interactionController.setSelectedTileIndex(nextSelected);
      this.markNeedsRender();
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
      this.markNeedsRender();
    }
  }

  private handleResize(): void {
    if (this.disposed) return;
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    if (width <= 0 || height <= 0) return;

    this.renderer.setSize(width, height, false);
    this.cameraController.setAspect(width, height);
    this.markNeedsRender();
  }

  private tick = (nowMs: number): void => {
      if (this.disposed) return;
      this.animationFrameId = null;

      const deltaSeconds = Math.max(0.001, (nowMs - this.lastTimestampMs) / 1000);
      this.lastTimestampMs = nowMs;

      // Render hanya saat kamera bergerak/bertransisi, pion beranimasi, atau ada perubahan state/interaksi
      const cameraMoving = this.cameraController.update(deltaSeconds);
      const objectsAnimating = this.objectsManager.update(deltaSeconds);
      const ambientMoved = this.objectsManager.updateAmbient(deltaSeconds);

      if (this.needsRender || cameraMoving || objectsAnimating || ambientMoved) {
        this.renderer.render(this.scene, this.cameraController.camera);
        this.renderCount += 1;
        this.needsRender = false;
      }
      if ((cameraMoving || objectsAnimating || this.needsRender) && this.animationFrameId === null) {
        if (this.ambientTimerId !== null) {
          window.clearTimeout(this.ambientTimerId);
          this.ambientTimerId = null;
        }
        this.animationFrameId = requestAnimationFrame(this.tick);
      } else if (
        this.ambientTimerId === null &&
        this.objectsManager.isAmbientActive() &&
        typeof document !== "undefined" &&
        !document.hidden
      ) {
        // Throttled ambient pulse (~11 FPS) saat idle agar ekosistem tetap hidup namun hemat GPU
        this.ambientTimerId = window.setTimeout(() => {
          this.ambientTimerId = null;
          if (!this.disposed && !document.hidden) {
            this.markNeedsRender();
          }
        }, 90);
      }
  };

  setSeason(season: SeasonType): void {
    this.objectsManager.setSeason(season);
    const skyColors: Record<SeasonType, number> = {
      semi: 0xdff6fa,
      panas: 0xd6f3ff,
      gugur: 0xf4e8dc,
      dingin: 0xdbeafe,
    };
    const skyHex = skyColors[season];
    this.scene.background = new THREE.Color(skyHex);
    if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.color.setHex(skyHex);
    }
    this.markNeedsRender();
  }

  setAmbientEnabled(enabled: boolean): void {
    this.objectsManager.setAmbientEnabled(enabled);
    if (!enabled && this.ambientTimerId !== null) {
      window.clearTimeout(this.ambientTimerId);
      this.ambientTimerId = null;
    } else if (enabled) {
      this.markNeedsRender();
    }
  }

  getRenderStats() {
    return {
      renderCount: this.renderCount,
      calls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      geometries: this.renderer.info.memory.geometries,
      textures: this.renderer.info.memory.textures,
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    if (this.animationFrameId !== null) {
      cancelAnimationFrame(this.animationFrameId);
      this.animationFrameId = null;
    }

    if (this.ambientTimerId !== null) {
      window.clearTimeout(this.ambientTimerId);
      this.ambientTimerId = null;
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
