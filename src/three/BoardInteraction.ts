import * as THREE from "three";
import { board } from "../data/board";
import { getTileDetails } from "../data/tileDetails";
import type { Player, PropertyState } from "../types/game";

export interface HoveredTileTooltip {
  tileIndex: number;
  title: string;
  subtitle: string;
  clientX: number;
  clientY: number;
}

type TileMesh = THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial[]>;

export class BoardInteractionController {
  private readonly domElement: HTMLElement;
  private readonly camera: THREE.Camera;
  private readonly tileMeshes: readonly TileMesh[];
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();

  private players: readonly Player[] = [];
  private propertyStates: Record<string, PropertyState> = {};

  private hoveredMesh: TileMesh | null = null;
  private selectedMesh: TileMesh | null = null;
  private downPosition: { x: number; y: number } | null = null;
  private didDrag = false;

  private readonly onHoverChange: (tooltip: HoveredTileTooltip | null) => void;
  private readonly onTileClick: (tileIndex: number) => void;

  constructor(options: {
    domElement: HTMLElement;
    camera: THREE.Camera;
    tileMeshes: readonly TileMesh[];
    onHoverChange: (tooltip: HoveredTileTooltip | null) => void;
    onTileClick: (tileIndex: number) => void;
  }) {
    this.domElement = options.domElement;
    this.camera = options.camera;
    this.tileMeshes = options.tileMeshes;
    this.onHoverChange = options.onHoverChange;
    this.onTileClick = options.onTileClick;

    this.domElement.addEventListener("pointerdown", this.handlePointerDown);
    this.domElement.addEventListener("pointermove", this.handlePointerMove);
    this.domElement.addEventListener("pointerup", this.handlePointerUp);
    this.domElement.addEventListener("pointerleave", this.handlePointerLeave);
  }

  syncGameContext(
    players: readonly Player[],
    propertyStates: Record<string, PropertyState> | undefined,
    selectedTileIndex?: number | null,
  ): void {
    this.players = players;
    this.propertyStates = propertyStates ?? {};
    this.setSelectedTileIndex(selectedTileIndex ?? null);
  }

  setSelectedTileIndex(tileIndex: number | null): void {
    const nextMesh =
      tileIndex === null
        ? null
        : (this.tileMeshes.find(
            (mesh) => mesh.userData.tileIndex === tileIndex,
          ) ?? null);

    if (this.selectedMesh === nextMesh) {
      return;
    }

    const prevSelected = this.selectedMesh;
    this.selectedMesh = nextMesh;
    this.applyMeshHighlight(prevSelected);
    this.applyMeshHighlight(this.selectedMesh);
  }

  private raycastTile(clientX: number, clientY: number): TileMesh | null {
    const rect = this.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    this.pointerNdc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);

    const hits = this.raycaster.intersectObjects(
      [...this.tileMeshes],
      false,
    );
    const first = hits[0];
    if (!first) return null;
    return first.object as TileMesh;
  }

  private applyMeshHighlight(mesh: TileMesh | null): void {
    if (!mesh) return;
    const isHovered = this.hoveredMesh === mesh;
    const isSelected = this.selectedMesh === mesh;

    // Bedakan secara jelas antara state terpilih (emissive hangat keemasan/hijau terang)
    // dan state hover (emissive hijau giok) agar keduanya tidak saling menimpa.
    let emissiveHex = 0x000000;
    let intensity = 0;
    if (isSelected && isHovered) {
      emissiveHex = 0x2ea873;
      intensity = 0.42;
    } else if (isSelected) {
      emissiveHex = 0xd98a1c;
      intensity = 0.34;
    } else if (isHovered) {
      emissiveHex = 0x1d6b4a;
      intensity = 0.24;
    }

    for (const material of mesh.material) {
      material.emissive.setHex(emissiveHex);
      material.emissiveIntensity = intensity;
    }
  }

  private clearHover(): void {
    if (this.hoveredMesh) {
      const prevHovered = this.hoveredMesh;
      this.hoveredMesh = null;
      this.applyMeshHighlight(prevHovered);
    }
    this.onHoverChange(null);
  }

  handleHoverMove(event: PointerEvent): void {
    if (event.buttons !== 0) {
      this.clearHover();
      return;
    }

    const hitMesh = this.raycastTile(event.clientX, event.clientY);
    if (!hitMesh) {
      this.clearHover();
      return;
    }

    const tileIndex = hitMesh.userData.tileIndex;
    if (typeof tileIndex !== "number" || !board[tileIndex]) {
      this.clearHover();
      return;
    }

    if (this.hoveredMesh !== hitMesh) {
      const prevHovered = this.hoveredMesh;
      this.hoveredMesh = hitMesh;
      this.applyMeshHighlight(prevHovered);
      this.applyMeshHighlight(this.hoveredMesh);
    }

    if (this.domElement.style.cursor !== "grabbing") {
      this.domElement.style.cursor = "pointer";
    }

    const details = getTileDetails(
      tileIndex,
      this.players,
      this.propertyStates,
    );
    const tile = board[tileIndex];
    const subtitleParts = [
      tile.island ? `Pulau ${tile.island}` : null,
      details?.property ? details.property.ownerLabel : details?.typeLabel,
    ].filter(Boolean);

    this.onHoverChange({
      tileIndex,
      title: `${tileIndex + 1}. ${tile.name}`,
      subtitle: subtitleParts.join(" · "),
      clientX: event.clientX,
      clientY: event.clientY,
    });
  }

  private handlePointerDown = (event: PointerEvent): void => {
    if (event.button !== 0) return;
    this.downPosition = { x: event.clientX, y: event.clientY };
    this.didDrag = false;
  };

  private handlePointerMove = (event: PointerEvent): void => {
    if (this.downPosition) {
      const moved = Math.hypot(
        event.clientX - this.downPosition.x,
        event.clientY - this.downPosition.y,
      );
      if (moved > 5) {
        this.didDrag = true;
      }
      return;
    }
    this.handleHoverMove(event);
  };

  private handlePointerUp = (event: PointerEvent): void => {
    const wasClick =
      event.button === 0 && this.downPosition !== null && !this.didDrag;
    this.downPosition = null;
    this.didDrag = false;

    if (!wasClick) return;
    const hitMesh = this.raycastTile(event.clientX, event.clientY);
    const tileIndex = hitMesh?.userData.tileIndex;
    if (typeof tileIndex === "number" && board[tileIndex]) {
      this.onTileClick(tileIndex);
    }
  };

  private handlePointerLeave = (): void => {
    this.downPosition = null;
    this.didDrag = false;
    this.clearHover();
  };

  dispose(): void {
    this.clearHover();
    this.setSelectedTileIndex(null);
    this.domElement.removeEventListener("pointerdown", this.handlePointerDown);
    this.domElement.removeEventListener("pointermove", this.handlePointerMove);
    this.domElement.removeEventListener("pointerup", this.handlePointerUp);
    this.domElement.removeEventListener(
      "pointerleave",
      this.handlePointerLeave,
    );
  }
}
