import * as THREE from "three";
import { DEFAULT_HOP_DURATION_MS, DICE_TOSS_DURATION_MS, type PawnMovementAnimation } from "../animation/pawnMovement";
import { getPropertyDefinitionForTile } from "../engine/GameEngine";
import type { Player, PropertyState } from "../types/game";
import {
  BOARD_DIMENSIONS,
  SIDE_TILE_WIDTH,
} from "./boardConfig";
import type { TilePlacement } from "./BoardGeometry";
import {
  createDieMaterialSet,
  type DisposableRegistry,
} from "./BoardMaterials";
import { buildPawnCharacter } from "./PawnFigures";
import { buildCityLandmarkMesh } from "./LandmarkFigures";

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

export type SeasonType = "semi" | "panas" | "gugur" | "dingin";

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
  lastStatus: Player["status"];
  hopProgress: number;
  isHopping: boolean;
  settleProgress: number;
  specialTravel: {
    kind: "toll" | "police";
    curve: THREE.CatmullRomCurve3;
    elapsed: number;
    duration: number;
  } | null;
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
  private ambientPlane: {
    group: THREE.Group;
    propeller: THREE.Mesh;
    radius: number;
    height: number;
    speed: number;
  } | null = null;
  private season: SeasonType = "semi";
  private readonly weatherParticles: {
    mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
    x: number;
    y: number;
    z: number;
    fallSpeed: number;
    swayPhase: number;
  }[] = [];
  private tollRoadGroup: THREE.Group | null = null;
  private tollRoadTimer = 0;
  private policeCarGroup: THREE.Group | null = null;
  private policeBeaconRed: THREE.Mesh<THREE.BoxGeometry, THREE.MeshBasicMaterial> | null = null;
  private policeBeaconBlue: THREE.Mesh<THREE.BoxGeometry, THREE.MeshBasicMaterial> | null = null;
  private policeEscortCurve: THREE.CatmullRomCurve3 | null = null;
  private policeEscortElapsed = 0;
  private policeEscortDuration = 1.25;

  constructor(
    placementsByIndex: Map<number, TilePlacement>,
    registry: DisposableRegistry,
  ) {
    this.registry = registry;
    this.placementsByIndex = placementsByIndex;
    this.root = new THREE.Group();
    this.root.name = "WniBoardObjects";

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

      // 1. Landmark 3D khas kota diposisikan di sisi luar petak agar tidak menghalangi pion
      const landmarkGroup = buildCityLandmarkMesh(
        tile.name,
        this.registry,
        0.56,
      );
      if (landmarkGroup) {
        landmarkGroup.position.copy(center);
        landmarkGroup.position.addScaledVector(outwardNormal, 0.78);
        landmarkGroup.rotation.y = rotationY;
        this.root.add(landmarkGroup);
      }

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
      if (state.isConvertedTol) {
        handle.ownerBadge.material.color.set("#2e6ca4");
      } else if (state.owner.kind === "player") {
        const ownerColor =
          playerColorById.get(state.owner.playerId) ?? "#1d6b4a";
        handle.ownerBadge.material.color.set(ownerColor);
      } else {
        handle.ownerBadge.material.color.set("#1e3a5f");
      }

      const level = state.isConvertedTol ? 0 : state.housingLevel;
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
        const built = buildPawnCharacter(player.avatarId, player.color, 0.28);
        const bodyMaterial = this.registry.trackMaterial(built.baseMaterial);
        built.group.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            if (obj.geometry) this.registry.trackGeometry(obj.geometry);
            if (obj.material instanceof THREE.Material && obj.material !== bodyMaterial) {
              this.registry.trackMaterial(obj.material);
            }
          }
        });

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
        group.add(built.group, activeRing);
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
          lastStatus: player.status,
          hopProgress: 1,
          isHopping: false,
          settleProgress: 1,
          specialTravel: null,
        };
        this.pawnHandles.set(player.id, handle);
      }

      handle.bodyMaterial.color.set(player.color);
      handle.activeRing.visible = Boolean(
        activePlayerId && player.id === activePlayerId,
      );

      const prevTileIndex = handle.lastTileIndex;
      const prevStatus = handle.lastStatus;
      const tileChanged = prevTileIndex !== targetTileIndex;
      handle.lastStatus = player.status;
      handle.targetPos.copy(targetWorld);

      if (tileChanged) {
        const originPos = handle.currentPos.clone();
        handle.lastTileIndex = targetTileIndex;
        handle.hopOrigin.copy(originPos);

        const isAnimatedStep = movementAnimation?.playerId === player.id;
        const justJailed =
          !isAnimatedStep &&
          player.status === "jailed" &&
          prevStatus !== "jailed" &&
          targetTileIndex === 9;
        const sentToCourt =
          !isAnimatedStep &&
          !justJailed &&
          targetTileIndex === 27 &&
          prevTileIndex !== 27;
        const tileDelta = Math.abs(targetTileIndex - prevTileIndex);
        const isTollJump = !isAnimatedStep && !justJailed && !sentToCourt && tileDelta > 1;

        if ((justJailed || sentToCourt) && !this.reducedMotion.matches) {
          const escortKind = justJailed ? "police" : "prosecutor";
          const { curve, duration } = this.startEscortVehicle(
            escortKind,
            prevTileIndex,
            targetTileIndex,
            originPos,
            targetWorld,
          );
          handle.specialTravel = {
            kind: escortKind === "police" ? "police" : "police",
            curve,
            elapsed: 0,
            duration,
          };
          handle.isHopping = false;
          handle.hopProgress = 1;
        } else if (isTollJump && !this.reducedMotion.matches) {
          const curve = this.startTollRoadBridge(originPos, targetWorld);
          handle.specialTravel = {
            kind: "toll",
            curve,
            elapsed: 0,
            duration: 0.95,
          };
          handle.isHopping = false;
          handle.hopProgress = 1;
        } else {
          handle.specialTravel = null;
          handle.hopDurationSeconds = (isAnimatedStep
            ? movementAnimation.hopDurationMs
            : DEFAULT_HOP_DURATION_MS) / 1000;
          handle.hopProgress = 0;
          handle.isHopping = handle.hopDurationSeconds > 0;
          handle.settleProgress = 0;
        }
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

    // 2 burung pengantar kecil melintas tinggi di atas kepulauan (menghadap ke depan +Z)
    const wingGeo = this.registry.trackGeometry(
      new THREE.BoxGeometry(0.24, 0.028, 0.09),
    );
    const birdBodyGeo = this.registry.trackGeometry(
      new THREE.ConeGeometry(0.055, 0.24, 6),
    );
    birdBodyGeo.rotateX(Math.PI / 2);
    const birdMat = this.registry.trackMaterial(
      new THREE.MeshBasicMaterial({ color: 0xffffff }),
    );
    const beakMat = this.registry.trackMaterial(
      new THREE.MeshBasicMaterial({ color: 0xf59e0b }),
    );
    const beakGeo = this.registry.trackGeometry(
      new THREE.ConeGeometry(0.025, 0.08, 5),
    );
    beakGeo.rotateX(Math.PI / 2);
    const birdSpecs = [
      { radius: 14.5, height: 3.8, speed: 0.16, phase: 1.1 },
      { radius: 18.2, height: 4.5, speed: -0.12, phase: 4.2 },
    ];
    for (const spec of birdSpecs) {
      const group = new THREE.Group();
      const body = new THREE.Mesh(birdBodyGeo, birdMat);
      const beak = new THREE.Mesh(beakGeo, beakMat);
      beak.position.z = 0.14;
      const wingL = new THREE.Mesh(wingGeo, birdMat);
      wingL.position.x = -0.12;
      const wingR = new THREE.Mesh(wingGeo, birdMat);
      wingR.position.x = 0.12;
      group.add(body, beak, wingL, wingR);
      this.root.add(group);
      this.ambientBirds.push({ group, wingL, wingR, ...spec });
    }

    // 1 pesawat terbang kecil melintas tinggi di langit kepulauan
    const planeGroup = new THREE.Group();
    const planeWhiteMat = this.registry.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 }),
    );
    const planeRedMat = this.registry.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.4 }),
    );
    const planeGlassMat = this.registry.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.2 }),
    );
    const fuselageGeo = this.registry.trackGeometry(
      new THREE.CapsuleGeometry(0.11, 0.56, 4, 8),
    );
    fuselageGeo.rotateX(Math.PI / 2);
    const fuselage = new THREE.Mesh(fuselageGeo, planeWhiteMat);
    const mainWingGeo = this.registry.trackGeometry(
      new THREE.BoxGeometry(0.96, 0.03, 0.22),
    );
    const mainWing = new THREE.Mesh(mainWingGeo, planeWhiteMat);
    mainWing.position.set(0, -0.01, 0.02);
    const tailWingGeo = this.registry.trackGeometry(
      new THREE.BoxGeometry(0.36, 0.025, 0.11),
    );
    const tailWing = new THREE.Mesh(tailWingGeo, planeRedMat);
    tailWing.position.set(0, 0.04, -0.32);
    const tailFinGeo = this.registry.trackGeometry(
      new THREE.BoxGeometry(0.03, 0.2, 0.14),
    );
    const tailFin = new THREE.Mesh(tailFinGeo, planeRedMat);
    tailFin.position.set(0, 0.12, -0.31);
    const cockpitGeo = this.registry.trackGeometry(
      new THREE.BoxGeometry(0.12, 0.07, 0.14),
    );
    const cockpit = new THREE.Mesh(cockpitGeo, planeGlassMat);
    cockpit.position.set(0, 0.07, 0.22);
    const propGeo = this.registry.trackGeometry(
      new THREE.BoxGeometry(0.24, 0.025, 0.025),
    );
    const propeller = new THREE.Mesh(propGeo, planeGlassMat);
    propeller.position.set(0, 0, 0.42);
    planeGroup.add(fuselage, mainWing, tailWing, tailFin, cockpit, propeller);
    planeGroup.scale.setScalar(1.15);
    this.root.add(planeGroup);
    this.ambientPlane = {
      group: planeGroup,
      propeller,
      radius: 17.2,
      height: 6.3,
      speed: 0.14,
    };

    // Partikel cuaca 4 musim (ringan, bounded pool 24 partikel)
    const weatherGeo = this.registry.trackGeometry(
      new THREE.PlaneGeometry(0.16, 0.16),
    );
    for (let i = 0; i < 24; i += 1) {
      const mat = this.registry.trackMaterial(
        new THREE.MeshBasicMaterial({
          color: 0xffb7d5,
          transparent: true,
          opacity: 0.72,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      );
      const mesh = new THREE.Mesh(weatherGeo, mat);
      const x = ((i * 7.3) % 24) - 12;
      const z = ((i * 11.1) % 24) - 12;
      const y = 1.2 + ((i * 1.7) % 5.5);
      mesh.position.set(x, y, z);
      this.root.add(mesh);
      this.weatherParticles.push({
        mesh,
        x,
        y,
        z,
        fallSpeed: 0.65 + (i % 5) * 0.15,
        swayPhase: i * 0.85,
      });
    }
    this.applySeasonVisuals();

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
      // Local +Z menghadap arah gerak tangensial (-sin, cos) atau (sin, -cos)
      bird.group.rotation.y = bird.speed >= 0 ? -angle : -angle + Math.PI;
      const flap = Math.sin(this.ambientTime * 6.5 + bird.phase) * 0.38;
      bird.wingL.rotation.z = flap;
      bird.wingR.rotation.z = -flap;
    }

    if (this.ambientPlane) {
      const pAngle = 0.9 + this.ambientTime * this.ambientPlane.speed;
      this.ambientPlane.group.position.set(
        Math.cos(pAngle) * this.ambientPlane.radius,
        this.ambientPlane.height + Math.sin(this.ambientTime * 0.8) * 0.18,
        Math.sin(pAngle) * this.ambientPlane.radius,
      );
      this.ambientPlane.group.rotation.y = -pAngle;
      this.ambientPlane.group.rotation.z = -0.16;
      this.ambientPlane.propeller.rotation.z += deltaSeconds * 28;
    }

    for (const wp of this.weatherParticles) {
      wp.mesh.visible = !this.reducedMotion.matches;
      if (!wp.mesh.visible) continue;
      wp.y -= wp.fallSpeed * deltaSeconds * (this.season === "panas" ? 0.25 : 1);
      if (wp.y < 0.3) {
        wp.y = 6.8;
      }
      const sway = Math.sin(this.ambientTime * 1.8 + wp.swayPhase) * 0.45;
      wp.mesh.position.set(wp.x + sway, wp.y, wp.z + sway * 0.5);
      wp.mesh.rotation.x = this.ambientTime * 1.4 + wp.swayPhase;
      wp.mesh.rotation.y = this.ambientTime * 1.1 + wp.swayPhase;
    }

    for (const ripple of this.ambientRipples) {
      const cycle = ((this.ambientTime * 0.45 + ripple.phase) % 1 + 1) % 1;
      ripple.mesh.scale.setScalar(0.6 + cycle * 1.6);
      ripple.mesh.material.opacity = (1 - cycle) * 0.42;
    }

    return !forceInit;
  }

  setSeason(season: SeasonType): void {
    if (this.season === season) return;
    this.season = season;
    this.applySeasonVisuals();
  }

  private applySeasonVisuals(): void {
    const palette: Record<SeasonType, { color: number; opacity: number; scale: number }> = {
      semi: { color: 0xffb7d5, opacity: 0.78, scale: 1.0 },
      panas: { color: 0xfde047, opacity: 0.42, scale: 0.65 },
      gugur: { color: 0xf97316, opacity: 0.82, scale: 1.15 },
      dingin: { color: 0xf8fafc, opacity: 0.88, scale: 0.9 },
    };
    const cfg = palette[this.season];
    for (const wp of this.weatherParticles) {
      wp.mesh.material.color.setHex(cfg.color);
      wp.mesh.material.opacity = cfg.opacity;
      wp.mesh.scale.setScalar(cfg.scale);
    }
  }

  private clearTollRoadBridge(): void {
    if (!this.tollRoadGroup) return;
    this.root.remove(this.tollRoadGroup);
    this.tollRoadGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry?.dispose();
        if (obj.material instanceof THREE.Material) obj.material.dispose();
      }
    });
    this.tollRoadGroup = null;
    this.tollRoadTimer = 0;
  }

  private startTollRoadBridge(
    fromPos: THREE.Vector3,
    toPos: THREE.Vector3,
  ): THREE.CatmullRomCurve3 {
    this.clearTollRoadBridge();
    const start = new THREE.Vector3(fromPos.x, BOARD_DIMENSIONS.tileHeight + 0.08, fromPos.z);
    const end = new THREE.Vector3(toPos.x, BOARD_DIMENSIONS.tileHeight + 0.08, toPos.z);
    const mid = start.clone().lerp(end, 0.5);
    mid.y += Math.min(2.6, Math.max(1.1, start.distanceTo(end) * 0.22));
    const curve = new THREE.CatmullRomCurve3([start, mid, end]);

    const group = new THREE.Group();
    const roadGeo = new THREE.TubeGeometry(curve, 28, 0.16, 6, false);
    const roadMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.65,
      metalness: 0.1,
    });
    const roadMesh = new THREE.Mesh(roadGeo, roadMat);
    roadMesh.scale.set(1, 0.32, 1);

    const stripeGeo = new THREE.TubeGeometry(curve, 28, 0.04, 4, false);
    const stripeMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
    const stripeMesh = new THREE.Mesh(stripeGeo, stripeMat);
    stripeMesh.position.y = 0.04;
    stripeMesh.scale.set(1, 0.25, 1);

    group.add(roadMesh, stripeMesh);
    this.root.add(group);
    this.tollRoadGroup = group;
    this.tollRoadTimer = 1.2;
    return curve;
  }

  private clearPoliceEscort(): void {
    if (this.policeCarGroup) {
      this.root.remove(this.policeCarGroup);
      this.policeCarGroup.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry?.dispose();
          if (obj.material instanceof THREE.Material) obj.material.dispose();
        }
      });
    }
    this.policeCarGroup = null;
    this.policeBeaconRed = null;
    this.policeBeaconBlue = null;
    this.policeEscortCurve = null;
    this.policeEscortElapsed = 0;
  }

  private buildPerimeterRouteCurve(
    fromTileIndex: number,
    toTileIndex: number,
    fromPos: THREE.Vector3,
    toPos: THREE.Vector3,
  ): { curve: THREE.CatmullRomCurve3; steps: number } {
    const total = this.placementsByIndex.size || 45;
    const forward = (toTileIndex - fromTileIndex + total) % total;
    const backward = (fromTileIndex - toTileIndex + total) % total;
    const dir = forward <= backward ? 1 : -1;
    const steps = Math.min(forward, backward);

    const points: THREE.Vector3[] = [
      new THREE.Vector3(fromPos.x, BOARD_DIMENSIONS.tileHeight + 0.08, fromPos.z),
    ];
    for (let k = 1; k < steps; k += 1) {
      const idx = (fromTileIndex + dir * k + total) % total;
      const placement = this.placementsByIndex.get(idx);
      if (placement) {
        points.push(
          new THREE.Vector3(
            placement.center.x,
            BOARD_DIMENSIONS.tileHeight + 0.08,
            placement.center.z,
          ),
        );
      }
    }
    points.push(
      new THREE.Vector3(toPos.x, BOARD_DIMENSIONS.tileHeight + 0.08, toPos.z),
    );
    if (points.length === 2) {
      const mid = points[0].clone().lerp(points[1], 0.5);
      mid.y += 0.25;
      points.splice(1, 0, mid);
    }
    return {
      curve: new THREE.CatmullRomCurve3(points, false, "catmullrom", 0.35),
      steps,
    };
  }

  private startEscortVehicle(
    kind: "police" | "prosecutor",
    fromTileIndex: number,
    toTileIndex: number,
    fromPos: THREE.Vector3,
    toPos: THREE.Vector3,
  ): { curve: THREE.CatmullRomCurve3; duration: number } {
    this.clearPoliceEscort();
    const { curve, steps } = this.buildPerimeterRouteCurve(
      fromTileIndex,
      toTileIndex,
      fromPos,
      toPos,
    );
    const duration = Math.min(2.6, Math.max(1.25, 0.85 + steps * 0.08));

    const car = new THREE.Group();
    const isPolice = kind === "police";
    const bodyMat = new THREE.MeshStandardMaterial({
      color: isPolice ? 0xf8fafc : 0x14532d,
      roughness: 0.35,
    });
    const cabinMat = new THREE.MeshStandardMaterial({
      color: isPolice ? 0x1e3a8a : 0x0f172a,
      roughness: 0.45,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: isPolice ? 0x2563eb : 0xeab308,
      roughness: 0.3,
    });
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.7 });
    const beaconLeftMat = new THREE.MeshBasicMaterial({
      color: isPolice ? 0xef4444 : 0xf59e0b,
    });
    const beaconRightMat = new THREE.MeshBasicMaterial({
      color: isPolice ? 0x3b82f6 : 0xfef08a,
    });

    const body = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.2, 0.84), bodyMat);
    body.position.y = 0.14;
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.05, 0.76), trimMat);
    stripe.position.y = 0.16;
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.16, 0.42), cabinMat);
    cabin.position.set(0, 0.3, -0.04);
    const beaconRed = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.07, 0.1), beaconLeftMat);
    beaconRed.position.set(-0.08, 0.41, -0.04);
    const beaconBlue = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.07, 0.1), beaconRightMat);
    beaconBlue.position.set(0.08, 0.41, -0.04);

    const wheelGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.06, 8);
    wheelGeo.rotateZ(Math.PI / 2);
    for (const [wx, wz] of [
      [-0.22, 0.25],
      [0.22, 0.25],
      [-0.22, -0.25],
      [0.22, -0.25],
    ]) {
      const wheel = new THREE.Mesh(wheelGeo, wheelMat);
      wheel.position.set(wx, 0.08, wz);
      car.add(wheel);
    }

    car.add(body, stripe, cabin, beaconRed, beaconBlue);
    const startPoint = curve.getPointAt(0);
    car.position.copy(startPoint);
    this.root.add(car);
    this.policeCarGroup = car;
    this.policeBeaconRed = beaconRed;
    this.policeBeaconBlue = beaconBlue;
    this.policeEscortCurve = curve;
    this.policeEscortElapsed = 0;
    this.policeEscortDuration = duration;
    return { curve, duration };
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

    if (this.tollRoadTimer > 0) {
      this.tollRoadTimer -= deltaSeconds;
      if (this.tollRoadTimer <= 0) {
        this.clearTollRoadBridge();
      } else {
        anyActive = true;
      }
    }

    if (this.policeCarGroup && this.policeEscortCurve) {
      this.policeEscortElapsed += deltaSeconds;
      const t = Math.min(1, this.policeEscortElapsed / this.policeEscortDuration);
      const pos = this.policeEscortCurve.getPointAt(t);
      const lookPos = this.policeEscortCurve.getPointAt(Math.min(1, t + 0.03));
      this.policeCarGroup.position.copy(pos);
      if (lookPos.distanceToSquared(pos) > 1e-6) {
        this.policeCarGroup.lookAt(lookPos);
      }
      const flash = Math.floor(this.policeEscortElapsed * 12) % 2 === 0;
      if (this.policeBeaconRed && this.policeBeaconBlue) {
        this.policeBeaconRed.material.color.setHex(flash ? 0xff2222 : 0x450a0a);
        this.policeBeaconBlue.material.color.setHex(flash ? 0x172554 : 0x3b82f6);
      }
      if (t >= 1) {
        this.clearPoliceEscort();
      } else {
        anyActive = true;
      }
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

      let hopLift = 0;
      let scaleY = 1;
      let scaleXZ = 1;

      if (handle.specialTravel) {
        handle.specialTravel.elapsed += deltaSeconds;
        const t = Math.min(1, handle.specialTravel.elapsed / handle.specialTravel.duration);
        const pos = handle.specialTravel.curve.getPointAt(t);
        handle.currentPos.set(pos.x, pos.y, pos.z);
        hopLift = pos.y - BOARD_DIMENSIONS.tileHeight + (handle.specialTravel.kind === "police" ? 0.22 : 0.08);
        anyActive = true;
        if (t >= 1) {
          handle.specialTravel = null;
          handle.settleProgress = 0;
          this.triggerLandingRipple(handle.targetPos, 0x38bdf8);
        }
      } else if (!handle.isHopping && distSq > 1e-6) {
        handle.currentPos.x += dx * lerpFactor;
        handle.currentPos.z += dz * lerpFactor;
        anyActive = true;
      } else if (!handle.isHopping) {
        handle.currentPos.x = handle.targetPos.x;
        handle.currentPos.z = handle.targetPos.z;
      }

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
