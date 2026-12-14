import * as THREE from "three";
import { DEFAULT_HOP_DURATION_MS, DICE_TOSS_DURATION_MS, type PawnMovementAnimation } from "../animation/pawnMovement";
import { getPropertyDefinitionForTile } from "../engine/GameEngine";
import type { Player, PropertyState } from "../types/game";
import {
  BOARD_DIMENSIONS,
  ISLAND_PALETTE_BY_NAME,
  SIDE_TILE_WIDTH,
} from "./boardConfig";
import type { TilePlacement } from "./BoardGeometry";
import {
  createDieMaterialSet,
  type DisposableRegistry,
} from "./BoardMaterials";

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
    mesh.castShadow = true;
    mesh.receiveShadow = true;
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
  ownerBadge: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  ownerFlag: THREE.Mesh<THREE.BoxGeometry, THREE.MeshStandardMaterial>;
  ownerFlagPole: THREE.Mesh<THREE.CylinderGeometry, THREE.MeshStandardMaterial>;
  houseSubsidy1: THREE.Group;
  houseSubsidy2: THREE.Group;
  houseOkb: THREE.Group;
}

interface PawnVisualHandle {
  playerId: string;
  group: THREE.Group;
  bodyMaterial: THREE.MeshStandardMaterial;
  activeRing: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  currentPos: THREE.Vector3;
  hopOrigin: THREE.Vector3;
  hopDurationSeconds: number;
  targetPos: THREE.Vector3;
  lastTileIndex: number;
  hopProgress: number;
  isHopping: boolean;
  settleProgress: number;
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

  private readonly pawnBaseGeo: THREE.CylinderGeometry;
  private readonly pawnBodyGeo: THREE.CylinderGeometry;
  private readonly pawnCollarGeo: THREE.TorusGeometry;
  private readonly pawnHeadGeo: THREE.SphereGeometry;
  private readonly pawnRingGeo: THREE.RingGeometry;
  private readonly diceMeshes: [THREE.Mesh, THREE.Mesh] | null = null;
  private diceKey = "";
  private diceElapsed = 1;
  private diceTargets: THREE.Euler[] = [];
  private readonly reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  // Efek kosmetik anime ringan (asap dadu, riak pendaratan, debu loncat)
  private readonly burstParticles: {
    mesh: THREE.Mesh<THREE.IcosahedronGeometry, THREE.MeshBasicMaterial>;
    origin: THREE.Vector3;
    vel: THREE.Vector3;
    age: number;
    duration: number;
  }[] = [];
  private readonly rippleRings: {
    mesh: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
    age: number;
    duration: number;
  }[] = [];

  // Ekosistem ambien ringan (perahu, burung, riak air, awan)
  private ambientEnabled = true;
  private ambientTime = 0;
  private readonly ambientBoats: {
    group: THREE.Group;
    radius: number;
    speed: number;
    phase: number;
  }[] = [];
  private ambientLakeBoat: THREE.Group | null = null;
  private readonly ambientClouds: {
    group: THREE.Group;
    radius: number;
    height: number;
    speed: number;
    phase: number;
  }[] = [];
  private readonly ambientBirds: {
    group: THREE.Group;
    wingL: THREE.Mesh;
    wingR: THREE.Mesh;
    radius: number;
    height: number;
    speed: number;
    phase: number;
  }[] = [];
  private readonly ambientRipples: {
    mesh: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
    phase: number;
  }[] = [];

  constructor(
    placementsByIndex: Map<number, TilePlacement>,
    registry: DisposableRegistry,
  ) {
    this.registry = registry;
    this.placementsByIndex = placementsByIndex;
    this.root = new THREE.Group();
    this.root.name = "WniBoardObjects";

    this.pawnBaseGeo = this.registry.trackGeometry(
      new THREE.CylinderGeometry(0.22, 0.25, 0.06, 16),
    );
    this.pawnBodyGeo = this.registry.trackGeometry(
      new THREE.CylinderGeometry(0.12, 0.2, 0.3, 16),
    );
    this.pawnCollarGeo = this.registry.trackGeometry(
      new THREE.TorusGeometry(0.13, 0.025, 8, 16),
    );
    this.pawnHeadGeo = this.registry.trackGeometry(
      new THREE.SphereGeometry(0.16, 16, 12),
    );
    this.pawnRingGeo = this.registry.trackGeometry(
      new THREE.RingGeometry(0.27, 0.38, 28),
    );

    const dieGeo = this.registry.trackGeometry(
      new THREE.BoxGeometry(0.68, 0.68, 0.68),
    );
    const dieMats = createDieMaterialSet(this.registry);
    const die1 = new THREE.Mesh(dieGeo, dieMats);
    die1.position.set(-0.52, 0.42, 1.55);
    die1.receiveShadow = true;
    die1.visible = false;

    const die2 = new THREE.Mesh(dieGeo, dieMats);
    die2.position.set(0.52, 0.42, 1.55);
    die2.receiveShadow = true;
    die2.visible = false;

    this.root.add(die1, die2);
    this.diceMeshes = [die1, die2];

    this.buildLandmarksAndPropertyIndicators();
    this.buildCosmeticEffects();
    this.buildAmbientEcosystem();
  }

  getGroup(): THREE.Group {
    return this.root;
  }

  private buildLandmarksAndPropertyIndicators(): void {
    const ownerBadgeGeo = new THREE.CapsuleGeometry(0.075, 0.84, 4, 8);
    ownerBadgeGeo.rotateZ(Math.PI / 2);
    ownerBadgeGeo.scale(1, 0.65, 1.4);
    this.registry.trackGeometry(ownerBadgeGeo);
    const ownerFlagPoleGeo = this.registry.trackGeometry(
      new THREE.CylinderGeometry(0.02, 0.025, 0.48, 8),
    );
    const ownerFlagGeo = this.registry.trackGeometry(
      new THREE.BoxGeometry(0.26, 0.16, 0.04),
    );
    const subsidyWallGeo = this.registry.trackGeometry(
      new THREE.BoxGeometry(0.22, 0.16, 0.22),
    );
    const subsidyRoofGeo = this.registry.trackGeometry(
      new THREE.ConeGeometry(0.19, 0.14, 4),
    );
    const okbWallGeo = this.registry.trackGeometry(
      new THREE.BoxGeometry(0.34, 0.26, 0.26),
    );
    const okbRoofGeo = this.registry.trackGeometry(
      new THREE.ConeGeometry(0.28, 0.2, 4),
    );

    const poleMat = this.registry.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0xd9e2dc,
        roughness: 0.35,
        metalness: 0.4,
      }),
    );
    const wallMat = this.registry.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0xfbf8f0,
        roughness: 0.55,
      }),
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

      // 1. Landmark 3D diposisikan di sisi luar petak agar tidak menghalangi pion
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
      landmarkGroup.position.addScaledVector(outwardNormal, 0.78);
      landmarkGroup.rotation.y = rotationY;
      const bounds = new THREE.Box3().setFromObject(landmarkGroup);
      const size = bounds.getSize(new THREE.Vector3());
      landmarkGroup.scale.setScalar(
        Math.min(0.66, 0.42 / Math.max(size.x, size.z, 0.01)),
      );
      this.root.add(landmarkGroup);

      // 2. Indikator kepemilikan & tingkat bangunan properti
      const propertyDef = getPropertyDefinitionForTile(tileIndex);
      if (!propertyDef) {
        continue;
      }

      const ownerBadgeMat = this.registry.trackMaterial(
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          roughness: 0.42,
        }),
      );
      const ownerBadge = new THREE.Mesh(ownerBadgeGeo, ownerBadgeMat);
      ownerBadge.position.copy(center).setY(BOARD_DIMENSIONS.tileHeight + 0.05);
      ownerBadge.position.addScaledVector(outwardNormal, 0.5);
      ownerBadge.rotation.y = rotationY;
      ownerBadge.castShadow = true;
      ownerBadge.receiveShadow = true;
      ownerBadge.visible = false;
      this.root.add(ownerBadge);

      const tangent = new THREE.Vector3(
        outwardNormal.z,
        0,
        -outwardNormal.x,
      );

      const ownerFlagPole = new THREE.Mesh(ownerFlagPoleGeo, poleMat);
      ownerFlagPole.position
        .copy(center)
        .setY(BOARD_DIMENSIONS.tileHeight + 0.24)
        .addScaledVector(outwardNormal, 0.5)
        .addScaledVector(tangent, 0.44);
      ownerFlagPole.castShadow = true;
      ownerFlagPole.visible = false;
      this.root.add(ownerFlagPole);

      const ownerFlag = new THREE.Mesh(ownerFlagGeo, ownerBadgeMat);
      ownerFlag.position
        .copy(center)
        .setY(BOARD_DIMENSIONS.tileHeight + 0.4)
        .addScaledVector(outwardNormal, 0.5)
        .addScaledVector(tangent, 0.31);
      ownerFlag.rotation.y = rotationY;
      ownerFlag.castShadow = true;
      ownerFlag.visible = false;
      this.root.add(ownerFlag);

      const subsidyMat = this.registry.trackMaterial(
        new THREE.MeshStandardMaterial({
          color: 0x1d7a4f,
          roughness: 0.5,
        }),
      );
      const okbMat = this.registry.trackMaterial(
        new THREE.MeshStandardMaterial({
          color: 0xe6a822,
          roughness: 0.32,
          metalness: 0.25,
        }),
      );

      const createSubsidyHouse = () => {
        const g = new THREE.Group();
        const walls = new THREE.Mesh(subsidyWallGeo, wallMat);
        walls.position.y = 0.08;
        walls.castShadow = true;
        walls.receiveShadow = true;
        const roof = new THREE.Mesh(subsidyRoofGeo, subsidyMat);
        roof.position.y = 0.22;
        roof.rotation.y = Math.PI / 4;
        roof.castShadow = true;
        g.add(walls, roof);
        return g;
      };

      const houseSubsidy1 = createSubsidyHouse();
      houseSubsidy1.position
        .copy(center)
        .setY(BOARD_DIMENSIONS.tileHeight)
        .addScaledVector(outwardNormal, 0.46)
        .addScaledVector(tangent, -0.24);
      houseSubsidy1.rotation.y = rotationY;
      houseSubsidy1.visible = false;
      this.root.add(houseSubsidy1);

      const houseSubsidy2 = createSubsidyHouse();
      houseSubsidy2.position
        .copy(center)
        .setY(BOARD_DIMENSIONS.tileHeight)
        .addScaledVector(outwardNormal, 0.46)
        .addScaledVector(tangent, 0.04);
      houseSubsidy2.rotation.y = rotationY;
      houseSubsidy2.visible = false;
      this.root.add(houseSubsidy2);

      const houseOkb = new THREE.Group();
      const okbWalls = new THREE.Mesh(okbWallGeo, wallMat);
      okbWalls.position.y = 0.13;
      okbWalls.castShadow = true;
      okbWalls.receiveShadow = true;
      const okbRoof = new THREE.Mesh(okbRoofGeo, okbMat);
      okbRoof.position.y = 0.34;
      okbRoof.rotation.y = Math.PI / 4;
      okbRoof.castShadow = true;
      houseOkb.add(okbWalls, okbRoof);
      houseOkb.position
        .copy(center)
        .setY(BOARD_DIMENSIONS.tileHeight)
        .addScaledVector(outwardNormal, 0.46)
        .addScaledVector(tangent, -0.08);
      houseOkb.rotation.y = rotationY;
      houseOkb.visible = false;
      this.root.add(houseOkb);

      this.propertyHandles.push({
        tileIndex,
        propertyId: propertyDef.id,
        ownerBadge,
        ownerFlag,
        ownerFlagPole,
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
        handle.ownerFlag.visible = false;
        handle.ownerFlagPole.visible = false;
        handle.houseSubsidy1.visible = false;
        handle.houseSubsidy2.visible = false;
        handle.houseOkb.visible = false;
        continue;
      }

      handle.ownerBadge.visible = true;
      handle.ownerFlag.visible = true;
      handle.ownerFlagPole.visible = true;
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
        handle.group.traverse((object) => {
          if (object instanceof THREE.Mesh && object.material instanceof THREE.Material) {
            this.registry.releaseMaterial(object.material);
          }
        });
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
            roughness: 0.36,
            metalness: 0.08,
          }),
        );
        const accentMaterial = this.registry.trackMaterial(
          new THREE.MeshStandardMaterial({
            color: 0xffffff,
            roughness: 0.35,
            metalness: 0.15,
          }),
        );
        const basePedestal = new THREE.Mesh(this.pawnBaseGeo, accentMaterial);
        basePedestal.position.y = 0.03;
        basePedestal.receiveShadow = true;

        const body = new THREE.Mesh(this.pawnBodyGeo, bodyMaterial);
        body.position.y = 0.2;
        body.receiveShadow = true;

        const collar = new THREE.Mesh(this.pawnCollarGeo, accentMaterial);
        collar.rotation.x = Math.PI / 2;
        collar.position.y = 0.34;

        const head = new THREE.Mesh(this.pawnHeadGeo, bodyMaterial);
        head.position.y = 0.48;
        head.receiveShadow = true;

        const ringMaterial = this.registry.trackMaterial(
          new THREE.MeshBasicMaterial({
            color: 0xf6c851,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.95,
          }),
        );
        const activeRing = new THREE.Mesh(this.pawnRingGeo, ringMaterial);
        activeRing.rotation.x = -Math.PI / 2;
        activeRing.position.y = 0.018;
        activeRing.visible = false;

        const group = new THREE.Group();
        group.name = `Pawn-${player.id}`;
        group.add(basePedestal, body, collar, head, activeRing);
        group.position.copy(targetWorld);
        this.root.add(group);

        handle = {
          playerId: player.id,
          group,
          bodyMaterial,
          activeRing,
          currentPos: targetWorld.clone(),
          hopOrigin: targetWorld.clone(),
          hopDurationSeconds: DEFAULT_HOP_DURATION_MS / 1000,
          targetPos: targetWorld.clone(),
          lastTileIndex: targetTileIndex,
          hopProgress: 1,
          isHopping: false,
          settleProgress: 1,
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
        handle.hopOrigin.copy(handle.currentPos);
        handle.hopDurationSeconds = (movementAnimation?.playerId === player.id
          ? movementAnimation.hopDurationMs
          : DEFAULT_HOP_DURATION_MS) / 1000;
        handle.hopProgress = 0;
        handle.isHopping = handle.hopDurationSeconds > 0;
        handle.settleProgress = 0;
      }
    });
  }

  /**
   * Menyinkronkan orientasi 2 dadu 3D di tengah papan agar mencerminkan nilai dadu dari GameState.
   * Urutan sisi BoxGeometry: +X=3, -X=4, +Y=1, -Y=6, +Z=2, -Z=5.
   */
  syncDice(dice: [number, number] | null | undefined, animate = false): void {
    if (!this.diceMeshes) return;
    const key = dice?.join(",") ?? "";
    if (key === this.diceKey) return;
    this.diceKey = key;
    if (!dice) {
      this.diceElapsed = 1;
      this.diceMeshes[0].visible = false;
      this.diceMeshes[1].visible = false;
      return;
    }

    const rotationByValue: Record<number, [number, number, number]> = {
      1: [0, 0.18, 0],
      2: [-Math.PI / 2, 0.12, 0],
      3: [0, -0.15, Math.PI / 2],
      4: [0, 0.15, -Math.PI / 2],
      5: [Math.PI / 2, -0.12, 0],
      6: [Math.PI, 0.2, 0],
    };

    this.diceElapsed = animate && !this.reducedMotion.matches ? 0 : 1;
    this.diceTargets = dice.map((value, idx) => {
      const [rx, ry, rz] = rotationByValue[value] ?? [0, 0, 0];
      return new THREE.Euler(rx, ry + idx * 0.22, rz, "YXZ");
    });
    if (animate && !this.reducedMotion.matches) {
      this.triggerDustBurst(
        new THREE.Vector3(0, 0.36, 1.05),
        0xffffff,
        6,
        0.95,
        0.38,
      );
    }
    this.updateDice(0);
  }

  private updateDice(deltaSeconds: number): boolean {
    if (!this.diceKey) return false;
    this.diceElapsed = this.reducedMotion.matches
      ? 1
      : Math.min(1, this.diceElapsed + deltaSeconds * 1000 / DICE_TOSS_DURATION_MS);
    const t = this.diceElapsed;
    const flight = Math.max(0, Math.min(1, (t - 0.12) / 0.64));
    const bounce = Math.max(0, (t - 0.76) / 0.24);
    const arc = 1.35 * Math.sin(flight * Math.PI);
    const rebound = 0.24 * Math.sin(bounce * Math.PI) * (1 - bounce);
    const roll = Math.PI * 4 * (1 - (1 - flight) ** 2);
    this.diceTargets.forEach((target, idx) => {
      const mesh = this.diceMeshes?.[idx];
      if (!mesh) return;
      const side = idx === 0 ? -1 : 1;
      mesh.position.set(
        side * (0.39 + flight * 0.17),
        0.49 + arc + rebound,
        0.25 + 1.05 * flight + 0.08 * bounce,
      );
      mesh.rotation.set(target.x + roll, target.y + side * roll, target.z + roll, "YXZ");
      mesh.visible = true;
    });
    return t < 1;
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
    const slotIdx = coOccupantIndex >= 0 ? coOccupantIndex : fallbackIndex;
    const offset =
      PAWN_3D_SLOT_OFFSETS[slotIdx % PAWN_3D_SLOT_OFFSETS.length];

    const outward = placement.outwardNormal;
    const right = new THREE.Vector3(outward.z, 0, -outward.x);

    if (placement.tile.type === "property") {
      const width = SIDE_TILE_WIDTH - BOARD_DIMENSIONS.tileGap;
      const columns = Math.min(coOccupantCount, 2);
      const x =
        columns <= 1
          ? 0
          : slotIdx === 4
            ? 0
            : (slotIdx % 2 ? 1 : -1) * width * 0.23;
      base.addScaledVector(right, x);
      // Zona pion di tengah petak (-0.04 s.d. -0.30), bebas dari label bawah & bangunan/landmark
      base.addScaledVector(outward, -(0.04 + Math.floor(slotIdx / 2) * 0.24));
    } else if (coOccupantCount > 1) {
      base.addScaledVector(right, offset.right);
      base.addScaledVector(outward, offset.outward);
    }
    return base;
  }

  private buildCosmeticEffects(): void {
    const puffGeo = this.registry.trackGeometry(
      new THREE.IcosahedronGeometry(0.11, 0),
    );
    for (let i = 0; i < 10; i++) {
      const mat = this.registry.trackMaterial(
        new THREE.MeshBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0,
        }),
      );
      const mesh = new THREE.Mesh(puffGeo, mat);
      mesh.visible = false;
      this.root.add(mesh);
      this.burstParticles.push({
        mesh,
        origin: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        age: 1,
        duration: 0.35,
      });
    }

    const ringGeo = this.registry.trackGeometry(
      new THREE.RingGeometry(0.14, 0.24, 20),
    );
    for (let i = 0; i < 2; i++) {
      const mat = this.registry.trackMaterial(
        new THREE.MeshBasicMaterial({
          color: 0xf6c851,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0,
        }),
      );
      const mesh = new THREE.Mesh(ringGeo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.visible = false;
      this.root.add(mesh);
      this.rippleRings.push({
        mesh,
        age: 1,
        duration: 0.36,
      });
    }
  }

  private triggerDustBurst(
    origin: THREE.Vector3,
    colorHex: number,
    count: number,
    speed: number,
    duration: number,
  ): void {
    if (this.reducedMotion.matches) return;
    let spawned = 0;
    for (const p of this.burstParticles) {
      if (p.age < p.duration) continue;
      const angle = (spawned / count) * Math.PI * 2 + spawned * 0.4;
      p.origin.copy(origin);
      p.vel.set(
        Math.cos(angle) * speed,
        0.55 + (spawned % 2) * 0.35,
        Math.sin(angle) * speed,
      );
      p.age = 0;
      p.duration = duration;
      p.mesh.material.color.setHex(colorHex);
      p.mesh.position.copy(origin);
      p.mesh.scale.setScalar(0.8);
      p.mesh.visible = true;
      spawned++;
      if (spawned >= count) break;
    }
  }

  private triggerLandingRipple(origin: THREE.Vector3, colorHex: number): void {
    if (this.reducedMotion.matches) return;
    for (const ring of this.rippleRings) {
      if (ring.age < ring.duration) continue;
      ring.age = 0;
      ring.duration = 0.34;
      ring.mesh.material.color.setHex(colorHex);
      ring.mesh.position.set(origin.x, origin.y + 0.025, origin.z);
      ring.mesh.scale.setScalar(0.6);
      ring.mesh.visible = true;
      break;
    }
  }

  private buildAmbientEcosystem(): void {
    // 2 perahu kecil Nusantara berlayar lambat di laut luar
    const hullGeo = this.registry.trackGeometry(
      new THREE.BoxGeometry(0.55, 0.14, 0.22),
    );
    const sailGeo = this.registry.trackGeometry(
      new THREE.ConeGeometry(0.2, 0.45, 3),
    );
    const hullMat = this.registry.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0x8b5a2b, roughness: 0.7 }),
    );
    const sailMat = this.registry.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0xfef8ec, roughness: 0.6 }),
    );

    const boatSpecs = [
      { radius: 16.4, speed: 0.055, phase: 0.4 },
      { radius: 20.6, speed: -0.04, phase: 3.1 },
    ];
    for (const spec of boatSpecs) {
      const group = new THREE.Group();
      const hull = new THREE.Mesh(hullGeo, hullMat);
      hull.castShadow = true;
      const sail = new THREE.Mesh(sailGeo, sailMat);
      sail.position.y = 0.28;
      sail.castShadow = true;
      group.add(hull, sail);
      this.root.add(group);
      this.ambientBoats.push({ group, ...spec });
    }

    // 2 burung pengantar kecil melintas tinggi di atas kepulauan
    const wingGeo = this.registry.trackGeometry(
      new THREE.BoxGeometry(0.24, 0.03, 0.09),
    );
    const birdMat = this.registry.trackMaterial(
      new THREE.MeshBasicMaterial({ color: 0xffffff }),
    );
    const birdSpecs = [
      { radius: 14.5, height: 3.8, speed: 0.16, phase: 1.1 },
      { radius: 18.2, height: 4.5, speed: -0.12, phase: 4.2 },
    ];
    for (const spec of birdSpecs) {
      const group = new THREE.Group();
      const wingL = new THREE.Mesh(wingGeo, birdMat);
      wingL.position.x = -0.12;
      const wingR = new THREE.Mesh(wingGeo, birdMat);
      wingR.position.x = 0.12;
      group.add(wingL, wingR);
      this.root.add(group);
      this.ambientBirds.push({ group, wingL, wingR, ...spec });
    }

    // 2 riak air halus di lagun luar
    const waterRingGeo = this.registry.trackGeometry(
      new THREE.RingGeometry(0.22, 0.3, 18),
    );
    const waterSpecs = [
      { x: 13.8, z: -4.2, phase: 0 },
      { x: -12.6, z: 7.4, phase: 1.8 },
    ];
    for (const spec of waterSpecs) {
      const mat = this.registry.trackMaterial(
        new THREE.MeshBasicMaterial({
          color: 0xdcf7f9,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.35,
        }),
      );
      const mesh = new THREE.Mesh(waterRingGeo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(spec.x, -0.54, spec.z);
      this.root.add(mesh);
      this.ambientRipples.push({ mesh, phase: spec.phase });
    }

    // 1 perahu kecil di danau tengah pulau
    const lakeBoat = new THREE.Group();
    const lbHull = new THREE.Mesh(hullGeo, hullMat);
    lbHull.scale.setScalar(0.58);
    lbHull.castShadow = true;
    const lbSail = new THREE.Mesh(sailGeo, sailMat);
    lbSail.scale.setScalar(0.52);
    lbSail.position.y = 0.16;
    lakeBoat.add(lbHull, lbSail);
    lakeBoat.position.set(-2.85, 0.145, -0.55);
    this.root.add(lakeBoat);
    this.ambientLakeBoat = lakeBoat;

    // 3 awan low-poly tipis melayang tinggi di atas kepulauan (tidak menghalangi petak)
    const cloudGeo = this.registry.trackGeometry(
      new THREE.DodecahedronGeometry(0.65, 1),
    );
    const cloudMat = this.registry.trackMaterial(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.45,
      }),
    );
    const cloudSpecs = [
      { radius: 13.5, height: 5.9, speed: 0.022, phase: 0.5 },
      { radius: 16.5, height: 6.4, speed: 0.016, phase: 2.6 },
      { radius: 15.0, height: 6.1, speed: 0.019, phase: 4.7 },
    ];
    for (const spec of cloudSpecs) {
      const cGroup = new THREE.Group();
      const p1 = new THREE.Mesh(cloudGeo, cloudMat);
      p1.scale.set(1.4, 0.45, 0.9);
      const p2 = new THREE.Mesh(cloudGeo, cloudMat);
      p2.position.set(0.65, -0.05, 0.15);
      p2.scale.set(0.95, 0.38, 0.75);
      cGroup.add(p1, p2);
      this.root.add(cGroup);
      this.ambientClouds.push({ group: cGroup, ...spec });
    }

    this.updateAmbient(0, true);
  }

  setAmbientEnabled(enabled: boolean): void {
    this.ambientEnabled = enabled;
  }

  isAmbientActive(): boolean {
    return this.ambientEnabled && !this.reducedMotion.matches;
  }

  /**
   * Memperbarui elemen ekosistem ambien (perahu, burung, riak air, awan).
   */
  updateAmbient(deltaSeconds: number, forceInit = false): boolean {
    if (!forceInit && (!this.ambientEnabled || this.reducedMotion.matches)) {
      return false;
    }
    this.ambientTime += deltaSeconds;

    for (const boat of this.ambientBoats) {
      const angle = boat.phase + this.ambientTime * boat.speed;
      const x = Math.cos(angle) * boat.radius;
      const z = Math.sin(angle) * boat.radius;
      boat.group.position.set(
        x,
        -0.55 + Math.sin(this.ambientTime * 1.6 + boat.phase) * 0.025,
        z,
      );
      boat.group.rotation.y =
        -angle + (boat.speed >= 0 ? Math.PI / 2 : -Math.PI / 2);
    }

    if (this.ambientLakeBoat) {
      const lakeAngle = this.ambientTime * 0.25;
      this.ambientLakeBoat.position.set(
        -2.82 + Math.cos(lakeAngle) * 0.32,
        0.14 + Math.sin(this.ambientTime * 1.9) * 0.012,
        -0.55 + Math.sin(lakeAngle) * 0.22,
      );
      this.ambientLakeBoat.rotation.y = -lakeAngle + Math.PI / 2;
    }

    for (const cloud of this.ambientClouds) {
      const angle = cloud.phase + this.ambientTime * cloud.speed;
      cloud.group.position.set(
        Math.cos(angle) * cloud.radius,
        cloud.height,
        Math.sin(angle) * cloud.radius,
      );
      cloud.group.rotation.y = -angle;
    }

    for (const bird of this.ambientBirds) {
      const angle = bird.phase + this.ambientTime * bird.speed;
      bird.group.position.set(
        Math.cos(angle) * bird.radius,
        bird.height + Math.sin(this.ambientTime * 1.4 + bird.phase) * 0.2,
        Math.sin(angle) * bird.radius,
      );
      bird.group.rotation.y =
        -angle + (bird.speed >= 0 ? Math.PI / 2 : -Math.PI / 2);
      const flap = Math.sin(this.ambientTime * 6.5 + bird.phase) * 0.38;
      bird.wingL.rotation.z = flap;
      bird.wingR.rotation.z = -flap;
    }

    for (const ripple of this.ambientRipples) {
      const cycle = ((this.ambientTime * 0.45 + ripple.phase) % 1 + 1) % 1;
      ripple.mesh.scale.setScalar(0.6 + cycle * 1.6);
      ripple.mesh.material.opacity = (1 - cycle) * 0.42;
    }

    return !forceInit;
  }

  private updateEffects(deltaSeconds: number): boolean {
    let active = false;
    for (const p of this.burstParticles) {
      if (p.age >= p.duration) continue;
      p.age = Math.min(p.duration, p.age + deltaSeconds);
      const t = p.age / p.duration;
      p.mesh.position.set(
        p.origin.x + p.vel.x * p.age,
        p.origin.y + p.vel.y * p.age * (1 - 0.5 * t),
        p.origin.z + p.vel.z * p.age,
      );
      p.mesh.scale.setScalar(0.8 + t * 0.7);
      p.mesh.material.opacity = (1 - t) * 0.75;
      if (t >= 1) {
        p.mesh.visible = false;
      } else {
        active = true;
      }
    }

    for (const ring of this.rippleRings) {
      if (ring.age >= ring.duration) continue;
      ring.age = Math.min(ring.duration, ring.age + deltaSeconds);
      const t = ring.age / ring.duration;
      ring.mesh.scale.setScalar(0.6 + t * 1.5);
      ring.mesh.material.opacity = (1 - t) * 0.8;
      if (t >= 1) {
        ring.mesh.visible = false;
      } else {
        active = true;
      }
    }
    return active;
  }

  /**
   * Dipanggil setiap frame untuk menginterpolasi posisi pion secara halus
   * termasuk lengkungan vertikal saat pion melompat antarpetak.
   * Mengembalikan `true` jika masih ada interpolasi atau lompatan yang aktif.
   */
  update(deltaSeconds: number): boolean {
    const lerpFactor = 1 - Math.exp(-16 * Math.min(deltaSeconds, 0.1));
    const settleSpeed = Math.min(deltaSeconds / 0.12, 1);
    let anyActive = this.diceElapsed < 1 && this.updateDice(deltaSeconds);
    if (this.updateEffects(deltaSeconds)) {
      anyActive = true;
    }

    for (const handle of this.pawnHandles.values()) {
      if (this.reducedMotion.matches) {
        handle.currentPos.copy(handle.targetPos);
        handle.isHopping = false;
        handle.settleProgress = 1;
      }
      const dx = handle.targetPos.x - handle.currentPos.x;
      const dz = handle.targetPos.z - handle.currentPos.z;
      const distSq = dx * dx + dz * dz;

      if (!handle.isHopping && distSq > 1e-6) {
        handle.currentPos.x += dx * lerpFactor;
        handle.currentPos.z += dz * lerpFactor;
        anyActive = true;
      } else if (!handle.isHopping) {
        handle.currentPos.x = handle.targetPos.x;
        handle.currentPos.z = handle.targetPos.z;
      }

      let hopLift = 0;
      let scaleY = 1;
      let scaleXZ = 1;

      if (handle.isHopping) {
        handle.hopProgress = Math.min(1, handle.hopProgress + deltaSeconds / handle.hopDurationSeconds);
        const takeoff = Math.max(0, (handle.hopProgress - 0.1) / 0.9);
        const travel = takeoff * takeoff * (3 - 2 * takeoff);
        handle.currentPos.lerpVectors(handle.hopOrigin, handle.targetPos, travel);
        const arc = Math.sin(takeoff * Math.PI);
        hopLift = arc * 0.44;
        scaleY = 1 + arc * 0.08;
        scaleXZ = 1 - arc * 0.04;
        anyActive = true;
        if (handle.hopProgress >= 1) {
          handle.isHopping = false;
          handle.settleProgress = 0;
          this.triggerLandingRipple(handle.targetPos, 0xf6c851);
          this.triggerDustBurst(
            new THREE.Vector3(
              handle.targetPos.x,
              BOARD_DIMENSIONS.tileHeight + 0.06,
              handle.targetPos.z,
            ),
            0xfef8ec,
            4,
            0.55,
            0.28,
          );
        }
      } else if (handle.settleProgress < 1) {
        handle.settleProgress = Math.min(1, handle.settleProgress + settleSpeed);
        const squash = Math.sin(handle.settleProgress * Math.PI) * 0.1;
        scaleY = 1 - squash;
        scaleXZ = 1 + squash * 0.5;
        anyActive = true;
      }

      const scale = this.placementsByIndex.get(handle.lastTileIndex)?.tile.type === "property" ? 0.43 : 0.72;
      handle.group.scale.set(scale * scaleXZ, scale * scaleY, scale * scaleXZ);
      handle.group.position.set(
        handle.currentPos.x,
        BOARD_DIMENSIONS.tileHeight + hopLift,
        handle.currentPos.z,
      );
    }

    return anyActive;
  }
}
