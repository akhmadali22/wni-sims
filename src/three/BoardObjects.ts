import * as THREE from "three";
import type { PawnMovementAnimation } from "../animation/pawnMovement";
import { getPropertyDefinitionForTile } from "../engine/GameEngine";
import type { Player, PropertyState } from "../types/game";
import {
  BOARD_DIMENSIONS,
  ISLAND_PALETTE_BY_NAME,
} from "./boardConfig";
import type { TilePlacement } from "./BoardGeometry";
import type { DisposableRegistry } from "./BoardMaterials";

type LandmarkVariant = 0 | 1 | 2 | 3 | 4;

/**
 * Memilih siluet arsitektur 3D dari prototype berdasarkan nama landmark petak
 * sehingga bentuk visualnya konsisten dengan identitas kota.
 */
function resolveLandmarkVariant(
  landmark: string | undefined,
  tileIndex: number,
  side: number,
): LandmarkVariant {
  if (!landmark) {
    return (((tileIndex * 7 + Math.max(0, side)) % 5) as LandmarkVariant);
  }
  const normalized = landmark.toLowerCase();
  if (normalized.includes("masjid")) {
    return 2; // Kubah masjid
  }
  if (
    normalized.includes("jembatan") ||
    normalized.includes("gapura") ||
    normalized.includes("lawang")
  ) {
    return 3; // Gerbang / bentang jembatan
  }
  if (
    normalized.includes("istana") ||
    normalized.includes("gedung") ||
    normalized.includes("rumah") ||
    normalized.includes("kuala")
  ) {
    return 1; // Bangunan beratap limas / istana
  }
  if (
    normalized.includes("monas") ||
    normalized.includes("monumen nasional") ||
    normalized.includes("menara") ||
    normalized.includes("soekarno") ||
    normalized.includes("merah putih") ||
    normalized.includes("injil") ||
    normalized.includes("yesus")
  ) {
    return 0; // Menara / tugu runcing
  }
  return 4; // Monumen puncak bulat / patung
}

/**
 * Membangun 5 varian landmark 3D sesuai prototype `wni-simulator-3d_v1_0_0.html`.
 */
function createLandmarkMesh(
  variant: LandmarkVariant,
  colorHex: number,
  registry: DisposableRegistry,
): THREE.Group {
  const group = new THREE.Group();
  const material = registry.trackMaterial(
    new THREE.MeshStandardMaterial({
      color: colorHex,
      roughness: 0.5,
    }),
  );

  const addPart = (
    geometry: THREE.BufferGeometry,
    y: number,
  ): THREE.Mesh => {
    registry.trackGeometry(geometry);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.y = y;
    group.add(mesh);
    return mesh;
  };

  if (variant === 0) {
    addPart(new THREE.CylinderGeometry(0.18, 0.28, 0.5, 10), 0.25);
    addPart(new THREE.ConeGeometry(0.2, 0.5, 10), 0.75);
  } else if (variant === 1) {
    addPart(new THREE.BoxGeometry(0.5, 0.45, 0.5), 0.22);
    const roof = addPart(new THREE.ConeGeometry(0.42, 0.35, 4), 0.62);
    roof.rotation.y = Math.PI / 4;
  } else if (variant === 2) {
    addPart(new THREE.CylinderGeometry(0.28, 0.3, 0.4, 12), 0.2);
    addPart(
      new THREE.SphereGeometry(0.28, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2),
      0.4,
    );
  } else if (variant === 3) {
    const leftPillar = addPart(
      new THREE.BoxGeometry(0.12, 0.55, 0.12),
      0.27,
    );
    leftPillar.position.x = -0.24;
    const rightPillar = addPart(
      new THREE.BoxGeometry(0.12, 0.55, 0.12),
      0.27,
    );
    rightPillar.position.x = 0.24;
    addPart(new THREE.BoxGeometry(0.6, 0.14, 0.16), 0.6);
  } else {
    addPart(new THREE.CylinderGeometry(0.08, 0.14, 0.8, 8), 0.4);
    addPart(new THREE.SphereGeometry(0.16, 10, 8), 0.88);
  }

  return group;
}

interface PropertyVisualHandle {
  tileIndex: number;
  propertyId: string;
  ownerBadge: THREE.Mesh<THREE.BoxGeometry, THREE.MeshStandardMaterial>;
  houseSubsidy1: THREE.Mesh<THREE.BoxGeometry, THREE.MeshStandardMaterial>;
  houseSubsidy2: THREE.Mesh<THREE.BoxGeometry, THREE.MeshStandardMaterial>;
  houseOkb: THREE.Mesh<THREE.BoxGeometry, THREE.MeshStandardMaterial>;
}

interface PawnVisualHandle {
  playerId: string;
  group: THREE.Group;
  bodyMaterial: THREE.MeshStandardMaterial;
  activeRing: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  currentPos: THREE.Vector3;
  targetPos: THREE.Vector3;
  lastTileIndex: number;
  hopProgress: number;
  isHopping: boolean;
}

const PAWN_3D_SLOT_OFFSETS: readonly { right: number; outward: number }[] = [
  { right: 0, outward: 0 },
  { right: -0.34, outward: -0.28 },
  { right: 0.34, outward: -0.28 },
  { right: -0.34, outward: 0.28 },
  { right: 0.34, outward: 0.28 },
];

export class BoardObjectsManager {
  private readonly registry: DisposableRegistry;
  private readonly placementsByIndex: Map<number, TilePlacement>;
  private readonly root: THREE.Group;
  private readonly propertyHandles: PropertyVisualHandle[] = [];
  private readonly pawnHandles = new Map<string, PawnVisualHandle>();

  private readonly pawnBodyGeo: THREE.CylinderGeometry;
  private readonly pawnHeadGeo: THREE.SphereGeometry;
  private readonly pawnRingGeo: THREE.RingGeometry;

  constructor(
    placementsByIndex: Map<number, TilePlacement>,
    registry: DisposableRegistry,
  ) {
    this.registry = registry;
    this.placementsByIndex = placementsByIndex;
    this.root = new THREE.Group();
    this.root.name = "WniBoardObjects";

    this.pawnBodyGeo = this.registry.trackGeometry(
      new THREE.CylinderGeometry(0.14, 0.2, 0.3, 14),
    );
    this.pawnHeadGeo = this.registry.trackGeometry(
      new THREE.SphereGeometry(0.16, 14, 10),
    );
    this.pawnRingGeo = this.registry.trackGeometry(
      new THREE.RingGeometry(0.24, 0.32, 24),
    );

    this.buildLandmarksAndPropertyIndicators();
  }

  getGroup(): THREE.Group {
    return this.root;
  }

  private buildLandmarksAndPropertyIndicators(): void {
    const ownerBadgeGeo = this.registry.trackGeometry(
      new THREE.BoxGeometry(0.95, 0.08, 0.22),
    );
    const subsidyHouseGeo = this.registry.trackGeometry(
      new THREE.BoxGeometry(0.22, 0.18, 0.22),
    );
    const okbHouseGeo = this.registry.trackGeometry(
      new THREE.BoxGeometry(0.36, 0.28, 0.28),
    );

    for (const [tileIndex, placement] of this.placementsByIndex.entries()) {
      const { tile, center, outwardNormal, rotationY } = placement;
      if (tile.type !== "property") {
        continue;
      }

      const islandPalette = tile.island
        ? ISLAND_PALETTE_BY_NAME.get(tile.island as never)
        : undefined;
      const baseHex = islandPalette?.primary ?? "#2e8b57";
      const tintedColor = new THREE.Color(baseHex)
        .lerp(new THREE.Color(0xffffff), 0.15)
        .getHex();

      // 1. Landmark 3D di atas petak kota sesuai prototype
      const variant = resolveLandmarkVariant(
        tile.landmark,
        tile.index,
        tile.side,
      );
      const landmarkGroup = createLandmarkMesh(
        variant,
        tintedColor,
        this.registry,
      );
      landmarkGroup.position.copy(center);
      landmarkGroup.position.addScaledVector(outwardNormal, -0.08);
      landmarkGroup.rotation.y = rotationY;
      landmarkGroup.scale.setScalar(0.9);
      this.root.add(landmarkGroup);

      // 2. Indikator kepemilikan & tingkat bangunan properti
      const propertyDef = getPropertyDefinitionForTile(tileIndex);
      if (!propertyDef) {
        continue;
      }

      const ownerBadgeMat = this.registry.trackMaterial(
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          roughness: 0.45,
        }),
      );
      const ownerBadge = new THREE.Mesh(ownerBadgeGeo, ownerBadgeMat);
      ownerBadge.position.copy(center).setY(BOARD_DIMENSIONS.tileHeight + 0.04);
      ownerBadge.position.addScaledVector(outwardNormal, 0.84);
      ownerBadge.rotation.y = rotationY;
      ownerBadge.visible = false;
      this.root.add(ownerBadge);

      const subsidyMat = this.registry.trackMaterial(
        new THREE.MeshStandardMaterial({
          color: 0x1d7a4f,
          roughness: 0.5,
        }),
      );
      const okbMat = this.registry.trackMaterial(
        new THREE.MeshStandardMaterial({
          color: 0xe6a822,
          roughness: 0.35,
          metalness: 0.2,
        }),
      );

      const tangent = new THREE.Vector3(
        outwardNormal.z,
        0,
        -outwardNormal.x,
      );

      const houseSubsidy1 = new THREE.Mesh(subsidyHouseGeo, subsidyMat);
      houseSubsidy1.position
        .copy(center)
        .setY(BOARD_DIMENSIONS.tileHeight + 0.09)
        .addScaledVector(outwardNormal, 0.55)
        .addScaledVector(tangent, -0.2);
      houseSubsidy1.rotation.y = rotationY;
      houseSubsidy1.visible = false;
      this.root.add(houseSubsidy1);

      const houseSubsidy2 = new THREE.Mesh(subsidyHouseGeo, subsidyMat);
      houseSubsidy2.position
        .copy(center)
        .setY(BOARD_DIMENSIONS.tileHeight + 0.09)
        .addScaledVector(outwardNormal, 0.55)
        .addScaledVector(tangent, 0.2);
      houseSubsidy2.rotation.y = rotationY;
      houseSubsidy2.visible = false;
      this.root.add(houseSubsidy2);

      const houseOkb = new THREE.Mesh(okbHouseGeo, okbMat);
      houseOkb.position
        .copy(center)
        .setY(BOARD_DIMENSIONS.tileHeight + 0.14)
        .addScaledVector(outwardNormal, 0.55);
      houseOkb.rotation.y = rotationY;
      houseOkb.visible = false;
      this.root.add(houseOkb);

      this.propertyHandles.push({
        tileIndex,
        propertyId: propertyDef.id,
        ownerBadge,
        houseSubsidy1,
        houseSubsidy2,
        houseOkb,
      });
    }
  }

  /**
   * Memperbarui status kepemilikan properti & level rumah di papan 3D
   * langsung dari `GameState.propertyStates`.
   */
  syncProperties(
    propertyStates: Record<string, PropertyState> | undefined,
    players: readonly Player[],
  ): void {
    const playerColorById = new Map(
      players.map((player) => [player.id, player.color]),
    );

    for (const handle of this.propertyHandles) {
      const state = propertyStates?.[handle.propertyId];
      if (!state || state.owner.kind === "unowned") {
        handle.ownerBadge.visible = false;
        handle.houseSubsidy1.visible = false;
        handle.houseSubsidy2.visible = false;
        handle.houseOkb.visible = false;
        continue;
      }

      handle.ownerBadge.visible = true;
      if (state.owner.kind === "player") {
        const ownerColor =
          playerColorById.get(state.owner.playerId) ?? "#1d6b4a";
        handle.ownerBadge.material.color.set(ownerColor);
      } else {
        handle.ownerBadge.material.color.set("#354c3e");
      }

      const level = state.housingLevel;
      handle.houseSubsidy1.visible = level >= 1 && level < 3;
      handle.houseSubsidy2.visible = level === 2;
      handle.houseOkb.visible = level >= 3;
    }
  }

  /**
   * Menyinkronkan posisi seluruh pion pemain dan status animasi lompatan
   * dengan sumber kebenaran dari game engine & composable animasi.
   */
  syncPawns(
    players: readonly Player[],
    movementAnimation: PawnMovementAnimation | null,
    activePlayerId?: string | null,
  ): void {
    const activeIds = new Set(players.map((player) => player.id));

    // Hapus pion pemain yang sudah tidak ada
    for (const [id, handle] of this.pawnHandles.entries()) {
      if (!activeIds.has(id)) {
        this.root.remove(handle.group);
        this.pawnHandles.delete(id);
      }
    }

    const visualTileByPlayerId = new Map<string, number>();
    const playersByTile = new Map<number, Player[]>();

    for (const player of players) {
      const tileIndex =
        movementAnimation?.playerId === player.id
          ? movementAnimation.currentTile
          : player.position;
      visualTileByPlayerId.set(player.id, tileIndex);

      const occupants = playersByTile.get(tileIndex) ?? [];
      occupants.push(player);
      playersByTile.set(tileIndex, occupants);
    }

    players.forEach((player, playerIndex) => {
      const targetTileIndex =
        visualTileByPlayerId.get(player.id) ?? player.position;
      const occupants = playersByTile.get(targetTileIndex) ?? [player];
      const occupantIndex = occupants.findIndex((p) => p.id === player.id);

      const targetWorld = this.computePawnWorldPosition(
        targetTileIndex,
        occupants.length,
        occupantIndex,
        playerIndex,
      );

      let handle = this.pawnHandles.get(player.id);
      if (!handle) {
        const bodyMaterial = this.registry.trackMaterial(
          new THREE.MeshStandardMaterial({
            color: player.color,
            roughness: 0.42,
          }),
        );
        const body = new THREE.Mesh(this.pawnBodyGeo, bodyMaterial);
        body.position.y = 0.15;

        const head = new THREE.Mesh(this.pawnHeadGeo, bodyMaterial);
        head.position.y = 0.42;

        const ringMaterial = this.registry.trackMaterial(
          new THREE.MeshBasicMaterial({
            color: 0xffffff,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.9,
          }),
        );
        const activeRing = new THREE.Mesh(this.pawnRingGeo, ringMaterial);
        activeRing.rotation.x = -Math.PI / 2;
        activeRing.position.y = 0.015;
        activeRing.visible = false;

        const group = new THREE.Group();
        group.name = `Pawn-${player.id}`;
        group.add(body, head, activeRing);
        group.position.copy(targetWorld);
        this.root.add(group);

        handle = {
          playerId: player.id,
          group,
          bodyMaterial,
          activeRing,
          currentPos: targetWorld.clone(),
          targetPos: targetWorld.clone(),
          lastTileIndex: targetTileIndex,
          hopProgress: 1,
          isHopping: false,
        };
        this.pawnHandles.set(player.id, handle);
      }

      handle.bodyMaterial.color.set(player.color);
      handle.activeRing.visible = Boolean(
        activePlayerId && player.id === activePlayerId,
      );

      const tileChanged = handle.lastTileIndex !== targetTileIndex;
      handle.targetPos.copy(targetWorld);

      if (tileChanged) {
        handle.lastTileIndex = targetTileIndex;
        handle.hopProgress = 0;
        handle.isHopping = true;
      }
    });
  }

  private computePawnWorldPosition(
    tileIndex: number,
    coOccupantCount: number,
    coOccupantIndex: number,
    fallbackIndex: number,
  ): THREE.Vector3 {
    const placement =
      this.placementsByIndex.get(tileIndex) ??
      this.placementsByIndex.get(0);

    if (!placement) {
      return new THREE.Vector3(0, BOARD_DIMENSIONS.tileHeight, 0);
    }

    const base = placement.center.clone();
    if (coOccupantCount <= 1) {
      return base;
    }

    const slotIdx =
      coOccupantIndex >= 0 ? coOccupantIndex + 1 : fallbackIndex + 1;
    const offset =
      PAWN_3D_SLOT_OFFSETS[slotIdx % PAWN_3D_SLOT_OFFSETS.length];

    const outward = placement.outwardNormal;
    const right = new THREE.Vector3(outward.z, 0, -outward.x);

    base.addScaledVector(right, offset.right);
    base.addScaledVector(outward, offset.outward);
    return base;
  }

  /**
   * Dipanggil setiap frame untuk menginterpolasi posisi pion secara halus
   * termasuk lengkungan vertikal saat pion melompat antarpeta.
   * Mengembalikan `true` jika masih ada interpolasi atau lompatan yang aktif.
   */
  update(deltaSeconds: number): boolean {
    const lerpFactor = 1 - Math.exp(-16 * Math.min(deltaSeconds, 0.1));
    const hopStepSpeed = Math.min(deltaSeconds / 0.17, 1);
    let anyActive = false;

    for (const handle of this.pawnHandles.values()) {
      const dx = handle.targetPos.x - handle.currentPos.x;
      const dz = handle.targetPos.z - handle.currentPos.z;
      const distSq = dx * dx + dz * dz;

      if (distSq > 1e-6) {
        handle.currentPos.x += dx * lerpFactor;
        handle.currentPos.z += dz * lerpFactor;
        anyActive = true;
      } else {
        handle.currentPos.x = handle.targetPos.x;
        handle.currentPos.z = handle.targetPos.z;
      }

      let hopLift = 0;
      if (handle.isHopping) {
        handle.hopProgress = Math.min(1, handle.hopProgress + hopStepSpeed);
        hopLift = Math.sin(handle.hopProgress * Math.PI) * 0.42;
        anyActive = true;
        if (handle.hopProgress >= 1) {
          handle.isHopping = false;
        }
      }

      handle.group.position.set(
        handle.currentPos.x,
        BOARD_DIMENSIONS.tileHeight + hopLift,
        handle.currentPos.z,
      );
    }

    return anyActive;
  }
}
