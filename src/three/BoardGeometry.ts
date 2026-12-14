import * as THREE from "three";
import { board, CORNERS } from "../data/board";
import type { BoardTile } from "../types/game";
import {
  BOARD_DIMENSIONS,
  degToRad,
  ISLAND_PALETTE_BY_SIDE,
  PENTAGON_SIDE_LENGTH,
  SIDE_TILE_WIDTH,
  SIDE_TRAVERSAL_ORDER,
} from "./boardConfig";
import {
  createCenterCardTexture,
  createCornerTileTexture,
  createIslandLabelTexture,
  createPropertyTileTexture,
  createSpecialTileTexture,
  createTileMaterialSet,
  type DisposableRegistry,
} from "./BoardMaterials";

export interface TilePlacement {
  tile: BoardTile;
  mesh: THREE.Mesh<THREE.BoxGeometry, THREE.MeshStandardMaterial[]>;
  center: THREE.Vector3;
  outwardNormal: THREE.Vector3;
  rotationY: number;
  isCorner: boolean;
}

export interface BuiltBoardGeometry {
  root: THREE.Group;
  tileMeshes: THREE.Mesh<THREE.BoxGeometry, THREE.MeshStandardMaterial[]>[];
  placementsByIndex: Map<number, TilePlacement>;
}

export function getPentagonVertex(vertexIndex: number): THREE.Vector3 {
  const angle = degToRad(-90 + 72 * vertexIndex);
  return new THREE.Vector3(
    BOARD_DIMENSIONS.pentagonRadius * Math.cos(angle),
    0,
    BOARD_DIMENSIONS.pentagonRadius * Math.sin(angle),
  );
}

export function buildBoardGeometry(
  registry: DisposableRegistry,
): BuiltBoardGeometry {
  const root = new THREE.Group();
  root.name = "WniPentagonBoard";

  const {
    pentagonRadius,
    cornerSize,
    tileDepth,
    tileHeight,
    tileGap,
    baseOuterRadiusTop,
    baseOuterRadiusBottom,
    baseHeight,
    plateRadius,
    plateHeight,
  } = BOARD_DIMENSIONS;

  // 1. Alas papan pentagon (ketebalan papan)
  const baseGeo = registry.trackGeometry(
    new THREE.CylinderGeometry(
      baseOuterRadiusTop,
      baseOuterRadiusBottom,
      baseHeight,
      5,
    ),
  );
  const baseMat = registry.trackMaterial(
    new THREE.MeshStandardMaterial({
      color: 0x1f5a41,
      roughness: 0.7,
    }),
  );
  const baseMesh = new THREE.Mesh(baseGeo, baseMat);
  baseMesh.position.y = -baseHeight / 2;
  baseMesh.rotation.y = Math.PI;
  root.add(baseMesh);

  // 2. Permukaan papan pentagon
  const plateGeo = registry.trackGeometry(
    new THREE.CylinderGeometry(plateRadius, plateRadius, plateHeight, 5),
  );
  const plateMat = registry.trackMaterial(
    new THREE.MeshStandardMaterial({
      color: 0xe6f1ea,
      roughness: 0.9,
    }),
  );
  const plateMesh = new THREE.Mesh(plateGeo, plateMat);
  plateMesh.position.y = 0.02;
  plateMesh.rotation.y = Math.PI;
  root.add(plateMesh);

  // Geometri bersama untuk seluruh petak sudut dan petak sisi
  const cornerGeo = registry.trackGeometry(
    new THREE.BoxGeometry(cornerSize, tileHeight, cornerSize),
  );
  const sideTileGeo = registry.trackGeometry(
    new THREE.BoxGeometry(SIDE_TILE_WIDTH - tileGap, tileHeight, tileDepth),
  );
  const edgeStripGeo = registry.trackGeometry(
    new THREE.BoxGeometry(PENTAGON_SIDE_LENGTH + 1, 0.4, 0.3),
  );

  const cornerByVertex = new Map(CORNERS.map((c) => [c.vertex, c]));
  const tilesBySide = new Map<number, BoardTile[]>();
  for (const tile of board) {
    if (!tile.isCorner) {
      const list = tilesBySide.get(tile.side) ?? [];
      list.push(tile);
      tilesBySide.set(tile.side, list);
    }
  }
  for (const list of tilesBySide.values()) {
    list.sort((a, b) => a.sidePosition - b.sidePosition);
  }

  const tileMeshes: THREE.Mesh<
    THREE.BoxGeometry,
    THREE.MeshStandardMaterial[]
  >[] = [];
  const placementsByIndex = new Map<number, TilePlacement>();

  const apothem = pentagonRadius * Math.cos(degToRad(36));

  for (const side of SIDE_TRAVERSAL_ORDER) {
    const startVertex = getPentagonVertex(side);
    const endVertex = getPentagonVertex((side + 1) % 5);
    const edgeDirection = endVertex.clone().sub(startVertex).normalize();

    const midAngle = degToRad(-90 + 72 * side + 36);
    const outwardNormal = new THREE.Vector3(
      Math.cos(midAngle),
      0,
      Math.sin(midAngle),
    );
    const rotationY = Math.atan2(outwardNormal.x, outwardNormal.z);
    const islandPalette = ISLAND_PALETTE_BY_SIDE.get(side);

    // Petak Sudut pada vertex `side`
    const cornerDef = cornerByVertex.get(side);
    if (cornerDef) {
      const cornerTile = board[cornerDef.index];
      if (cornerTile) {
        const cornerTex = createCornerTileTexture(cornerTile, registry);
        const cornerMaterials = createTileMaterialSet(
          cornerTex,
          0xd9d2b4,
          registry,
        );
        const cornerMesh = new THREE.Mesh(cornerGeo, cornerMaterials);
        const cornerRotationY = Math.atan2(startVertex.x, startVertex.z);

        cornerMesh.position.copy(startVertex).setY(tileHeight / 2);
        cornerMesh.rotation.y = cornerRotationY;
        cornerMesh.userData = {
          tileIndex: cornerTile.index,
          tileId: cornerTile.id,
        };

        root.add(cornerMesh);
        tileMeshes.push(cornerMesh);
        placementsByIndex.set(cornerTile.index, {
          tile: cornerTile,
          mesh: cornerMesh,
          center: startVertex.clone().setY(tileHeight),
          outwardNormal: startVertex.clone().setY(0).normalize(),
          rotationY: cornerRotationY,
          isCorner: true,
        });
      }
    }

    // 8 Petak Sisi pada pulau `side`
    const sideTiles = tilesBySide.get(side) ?? [];
    for (const tile of sideTiles) {
      const pos = startVertex
        .clone()
        .addScaledVector(
          edgeDirection,
          cornerSize / 2 + (tile.sidePosition + 0.5) * SIDE_TILE_WIDTH,
        );

      const topTex =
        tile.type === "property"
          ? createPropertyTileTexture(tile, registry)
          : createSpecialTileTexture(tile, registry);
      const tileMaterials = createTileMaterialSet(
        topTex,
        0xdfe8e2,
        registry,
      );
      const tileMesh = new THREE.Mesh(sideTileGeo, tileMaterials);

      tileMesh.position.copy(pos).setY(tileHeight / 2);
      tileMesh.rotation.y = rotationY;
      tileMesh.userData = {
        tileIndex: tile.index,
        tileId: tile.id,
      };

      root.add(tileMesh);
      tileMeshes.push(tileMesh);
      placementsByIndex.set(tile.index, {
        tile,
        mesh: tileMesh,
        center: pos.clone().setY(tileHeight),
        outwardNormal: outwardNormal.clone(),
        rotationY,
        isCorner: false,
      });
    }

    // Strip warna pulau + label nama pulau di tepi luar sisi
    if (islandPalette) {
      const stripMat = registry.trackMaterial(
        new THREE.MeshStandardMaterial({
          color: islandPalette.primary,
          roughness: 0.65,
        }),
      );
      const stripMesh = new THREE.Mesh(edgeStripGeo, stripMat);
      stripMesh.position
        .copy(outwardNormal)
        .multiplyScalar(apothem + tileDepth / 2 + 0.3)
        .setY(0.2);
      stripMesh.rotation.y = rotationY;
      root.add(stripMesh);

      const labelTex = createIslandLabelTexture(
        islandPalette.name,
        islandPalette.primary,
        registry,
      );
      const spriteMat = registry.trackMaterial(
        new THREE.SpriteMaterial({
          map: labelTex,
          transparent: true,
        }),
      );
      const labelSprite = new THREE.Sprite(spriteMat);
      labelSprite.scale.set(5, 1.25, 1);
      labelSprite.position
        .copy(outwardNormal)
        .multiplyScalar(apothem + tileDepth / 2 + 1.5)
        .setY(0.6);
      root.add(labelSprite);
    }
  }

  // 3. Area tengah papan (Kartu Identitas WNI Simulator)
  const centerTex = createCenterCardTexture(registry);
  const centerGeo = registry.trackGeometry(new THREE.PlaneGeometry(8.6, 4.78));
  const centerMat = registry.trackMaterial(
    new THREE.MeshStandardMaterial({
      map: centerTex,
      roughness: 0.85,
    }),
  );
  const centerMesh = new THREE.Mesh(centerGeo, centerMat);
  centerMesh.rotation.x = -Math.PI / 2;
  centerMesh.position.y = 0.07;
  root.add(centerMesh);

  return {
    root,
    tileMeshes,
    placementsByIndex,
  };
}
