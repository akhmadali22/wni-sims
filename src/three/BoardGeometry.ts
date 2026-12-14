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
  createExtrudeTileMaterialSet,
  createIslandLabelTexture,
  createPropertyTileTexture,
  createSpecialTileTexture,
  type DisposableRegistry,
} from "./BoardMaterials";

export interface TilePlacement {
  tile: BoardTile;
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial[]>;
  center: THREE.Vector3;
  outwardNormal: THREE.Vector3;
  rotationY: number;
  isCorner: boolean;
}

export interface BuiltBoardGeometry {
  root: THREE.Group;
  tileMeshes: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial[]>[];
  placementsByIndex: Map<number, TilePlacement>;
}

function createRoundedRectShape(
  width: number,
  depth: number,
  radius: number,
): THREE.Shape {
  const hw = width / 2;
  const hd = depth / 2;
  const r = Math.min(radius, hw * 0.45, hd * 0.45);
  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hd);
  shape.lineTo(hw - r, -hd);
  shape.quadraticCurveTo(hw, -hd, hw, -hd + r);
  shape.lineTo(hw, hd - r);
  shape.quadraticCurveTo(hw, hd, hw - r, hd);
  shape.lineTo(-hw + r, hd);
  shape.quadraticCurveTo(-hw, hd, -hw, hd - r);
  shape.lineTo(-hw, -hd + r);
  shape.quadraticCurveTo(-hw, -hd, -hw + r, -hd);
  return shape;
}

/**
 * Membentuk geometri petak sudut berbentuk diamon/sektor pentagon membulat
 * yang berhenti tepat sebelum petak sisi bertetangga sehingga mustahil tumpang-tindih.
 * Dalam ruang lokal sudut (setelah rotateX(-PI/2)): +Z = radial luar, -Z = radial dalam.
 */
function createRoundedDiamondCornerShape(
  cornerSize: number,
  tileDepth: number,
  tileGap: number,
  extraExpand = 0,
): THREE.Shape {
  // Sudut tepi pentagon dari sumbu X lokal = 36°
  const cos36 = Math.cos(degToRad(36));
  const sin36 = Math.sin(degToRad(36));

  // Jarak sepanjang tepi dari vertex ke batas petak sudut (sisakan celah seragam tileGap)
  const edgeSpan = cornerSize / 2 - tileGap + extraExpand * 0.6;
  const halfDepth = tileDepth / 2 - 0.02 + extraExpand;

  // Catatan koordinat Shape 2D (X, Y) sebelum rotateX(-PI/2):
  // Shape +Y dipetakan ke 3D -Z (radial dalam), Shape -Y dipetakan ke 3D +Z (radial luar).
  const inX = -cos36 * edgeSpan;
  const inY = sin36 * edgeSpan;
  const outX = cos36 * edgeSpan;
  const outY = sin36 * edgeSpan;

  // Normal luar pentagon pada sisi masuk (-sin36, -cos36) dan keluar (+sin36, -cos36)
  const inOuter = { x: inX - sin36 * halfDepth, y: inY - cos36 * halfDepth };
  const inInner = { x: inX + sin36 * halfDepth, y: inY + cos36 * halfDepth };
  const outOuter = { x: outX + sin36 * halfDepth, y: outY - cos36 * halfDepth };
  const outInner = { x: outX - sin36 * halfDepth, y: outY + cos36 * halfDepth };

  const shape = new THREE.Shape();
  // Mulai dari sisi dalam kiri -> puncak dalam membulat -> sisi dalam kanan
  shape.moveTo(inInner.x, inInner.y);
  shape.quadraticCurveTo(0, inInner.y + 0.38, outInner.x, outInner.y);
  // Sisi kanan sejajar petak sisi keluar (sedikit membulat di sudutnya)
  shape.lineTo(outOuter.x, outOuter.y);
  // Puncak luar membulat mengikuti kelengkungan sudut pentagon
  shape.quadraticCurveTo(0, outOuter.y - 1.15 - extraExpand * 0.8, inOuter.x, inOuter.y);
  shape.closePath();
  return shape;
}

function createExtrudedTileGeometry(
  shape: THREE.Shape,
  height: number,
  bevelSize = 0.024,
  bevelSegments = 2,
): THREE.ExtrudeGeometry {
  const coreDepth = Math.max(0.02, height - bevelSize * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: coreDepth,
    bevelEnabled: bevelSize > 0,
    bevelThickness: bevelSize,
    bevelSize,
    bevelSegments,
    curveSegments: 10,
  });
  geo.rotateX(-Math.PI / 2);
  geo.computeBoundingBox();

  const box = geo.boundingBox!;
  const centerY = (box.min.y + box.max.y) / 2;
  geo.translate(0, -centerY, 0);
  geo.computeBoundingBox();

  // Normalisasi UV permukaan atas agar tekstur Canvas terpetakan 1:1 tanpa distorsi
  const b = geo.boundingBox!;
  const spanX = Math.max(0.001, b.max.x - b.min.x);
  const spanZ = Math.max(0.001, b.max.z - b.min.z);
  const pos = geo.attributes.position;
  const norm = geo.attributes.normal;
  const uv = geo.attributes.uv;

  for (let i = 0; i < pos.count; i++) {
    if (norm.getY(i) > 0.35) {
      const u = (pos.getX(i) - b.min.x) / spanX;
      // Di 3D: -Z adalah atas kanvas (v = 1 di Three.js), +Z adalah bawah kanvas (v = 0)
      const v = 1 - (pos.getZ(i) - b.min.z) / spanZ;
      uv.setXY(i, u, v);
    }
  }
  uv.needsUpdate = true;
  return geo;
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
  baseMesh.castShadow = true;
  baseMesh.receiveShadow = true;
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
  plateMesh.receiveShadow = true;
  root.add(plateMesh);

  // 2b. Latar Kepulauan Nusantara (laut tenang, pesisir pasir, dan pulau-pulau kecil)
  buildArchipelagoBackdrop(root, registry);

  // Geometri bersama membulat untuk seluruh petak sudut (diamon) dan petak sisi
  const cornerGeo = registry.trackGeometry(
    createExtrudedTileGeometry(
      createRoundedDiamondCornerShape(cornerSize, tileDepth, tileGap, 0),
      tileHeight,
      0.024,
      2,
    ),
  );
  const cornerBezelGeo = registry.trackGeometry(
    createExtrudedTileGeometry(
      createRoundedDiamondCornerShape(cornerSize, tileDepth, tileGap, 0.14),
      0.22,
      0.022,
      2,
    ),
  );
  const cornerBezelMat = registry.trackMaterial(
    new THREE.MeshStandardMaterial({
      color: 0x1a4f38,
      roughness: 0.68,
    }),
  );
  const sideTileGeo = registry.trackGeometry(
    createExtrudedTileGeometry(
      createRoundedRectShape(SIDE_TILE_WIDTH - tileGap, tileDepth, 0.13),
      tileHeight,
      0.022,
      2,
    ),
  );
  const edgeStripGeo = registry.trackGeometry(
    createExtrudedTileGeometry(
      createRoundedRectShape(
        PENTAGON_SIDE_LENGTH - cornerSize - 0.06,
        0.26,
        0.11,
      ),
      tileHeight,
      0.02,
      2,
    ),
  );
  const islandPlaqueGeo = registry.trackGeometry(
    new THREE.PlaneGeometry(4.1, 0.9),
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
    THREE.BufferGeometry,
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
        const cornerMaterials = createExtrudeTileMaterialSet(
          cornerTex,
          0xd9d2b4,
          registry,
        );
        const cornerMesh = new THREE.Mesh(cornerGeo, cornerMaterials);
        const cornerRotationY = Math.atan2(startVertex.x, startVertex.z);

        cornerMesh.position.copy(startVertex).setY(tileHeight / 2);
        cornerMesh.rotation.y = cornerRotationY;
        cornerMesh.castShadow = true;
        cornerMesh.receiveShadow = true;
        cornerMesh.userData = {
          tileIndex: cornerTile.index,
          tileId: cornerTile.id,
        };

        // Bingkai sudut agar petak sudut menyatu dengan tepi papan
        const cornerBezel = new THREE.Mesh(cornerBezelGeo, cornerBezelMat);
        cornerBezel.position.copy(startVertex).setY(0.11);
        cornerBezel.rotation.y = cornerRotationY;
        cornerBezel.castShadow = true;
        cornerBezel.receiveShadow = true;
        root.add(cornerBezel);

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
      const tileMaterials = createExtrudeTileMaterialSet(
        topTex,
        0xdfe8e2,
        registry,
      );
      const tileMesh = new THREE.Mesh(sideTileGeo, tileMaterials);

      tileMesh.position.copy(pos).setY(tileHeight / 2);
      tileMesh.rotation.y = rotationY;
      tileMesh.castShadow = true;
      tileMesh.receiveShadow = true;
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

    // Strip warna pulau + plakat nama pulau menempel di bingkai tepi sisi papan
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
        .multiplyScalar(apothem + tileDepth / 2 + 0.16)
        .setY(tileHeight / 2);
      stripMesh.rotation.y = rotationY;
      stripMesh.castShadow = true;
      stripMesh.receiveShadow = true;
      root.add(stripMesh);

      const labelTex = createIslandLabelTexture(
        islandPalette.name,
        islandPalette.primary,
        registry,
      );
      const plaqueMat = registry.trackMaterial(
        new THREE.MeshStandardMaterial({
          map: labelTex,
          transparent: true,
          alphaTest: 0.05,
          roughness: 0.55,
        }),
      );
      const labelPlaque = new THREE.Mesh(islandPlaqueGeo, plaqueMat);
      labelPlaque.position
        .copy(outwardNormal)
        .multiplyScalar(apothem + tileDepth / 2 + 0.72)
        .setY(0.12);
      labelPlaque.rotation.order = "YXZ";
      labelPlaque.rotation.y = rotationY;
      labelPlaque.rotation.x = -Math.PI / 2 + 0.14;
      labelPlaque.receiveShadow = true;
      root.add(labelPlaque);
    }
  }

  // 3. Area tengah papan: Lanskap Pulau Organik & Alun-Alun Dadu
  buildOrganicIslandInterior(root, registry);

  return {
    root,
    tileMeshes,
    placementsByIndex,
  };
}

function buildOrganicIslandInterior(
  root: THREE.Group,
  registry: DisposableRegistry,
): void {
  const interior = new THREE.Group();
  interior.name = "OrganicIslandInterior";
  root.add(interior);

  // Material bersama (hemat GPU & memori)
  const meadowMat = registry.trackMaterial(
    new THREE.MeshStandardMaterial({ color: 0x7bc46b, roughness: 0.88 }),
  );
  const hillMat = registry.trackMaterial(
    new THREE.MeshStandardMaterial({ color: 0x62aa58, roughness: 0.85 }),
  );
  const highlandMat = registry.trackMaterial(
    new THREE.MeshStandardMaterial({ color: 0x4c8d4a, roughness: 0.85 }),
  );
  const mountainRockMat = registry.trackMaterial(
    new THREE.MeshStandardMaterial({ color: 0x5d6e67, roughness: 0.9 }),
  );
  const peakMistMat = registry.trackMaterial(
    new THREE.MeshStandardMaterial({ color: 0xdce8e4, roughness: 0.75 }),
  );
  const shoreSandMat = registry.trackMaterial(
    new THREE.MeshStandardMaterial({ color: 0xe6d4a4, roughness: 0.9 }),
  );
  const lakeMat = registry.trackMaterial(
    new THREE.MeshStandardMaterial({
      color: 0x39a2bd,
      roughness: 0.28,
      metalness: 0.1,
    }),
  );
  const riverMat = registry.trackMaterial(
    new THREE.MeshStandardMaterial({
      color: 0x5cc5d8,
      roughness: 0.25,
      metalness: 0.08,
    }),
  );
  const roadMat = registry.trackMaterial(
    new THREE.MeshStandardMaterial({ color: 0xcabca0, roughness: 0.92 }),
  );
  const woodMat = registry.trackMaterial(
    new THREE.MeshStandardMaterial({ color: 0x7b5636, roughness: 0.85 }),
  );
  const wallMat = registry.trackMaterial(
    new THREE.MeshStandardMaterial({ color: 0xfbf7ed, roughness: 0.65 }),
  );
  const roofTerracottaMat = registry.trackMaterial(
    new THREE.MeshStandardMaterial({ color: 0xc95a42, roughness: 0.6 }),
  );
  const roofGreenMat = registry.trackMaterial(
    new THREE.MeshStandardMaterial({ color: 0x247c55, roughness: 0.6 }),
  );
  const paddyMat1 = registry.trackMaterial(
    new THREE.MeshStandardMaterial({ color: 0x95d460, roughness: 0.82 }),
  );
  const paddyMat2 = registry.trackMaterial(
    new THREE.MeshStandardMaterial({ color: 0x7bbd4c, roughness: 0.82 }),
  );
  const plazaMat = registry.trackMaterial(
    new THREE.MeshStandardMaterial({ color: 0xf1ece0, roughness: 0.82 }),
  );

  // 1. Dasar daratan pulau membulat di dalam lintasan pentagon (r <= 6.08, aman dari tepi dalam petak 6.44)
  const meadowBaseGeo = registry.trackGeometry(
    new THREE.CylinderGeometry(5.95, 6.18, 0.08, 36),
  );
  const meadowBase = new THREE.Mesh(meadowBaseGeo, meadowMat);
  meadowBase.position.y = 0.055;
  meadowBase.receiveShadow = true;
  interior.add(meadowBase);

  // Kontur bukit landai organik di beberapa sisi pulau
  const contourSpecs = [
    { x: -1.1, z: -3.2, rTop: 2.05, rBot: 2.55, h: 0.16, mat: hillMat },
    { x: 2.6, z: -2.6, rTop: 1.45, rBot: 1.95, h: 0.12, mat: hillMat },
    { x: -3.3, z: 1.9, rTop: 1.35, rBot: 1.85, h: 0.1, mat: hillMat },
    { x: 3.35, z: 2.15, rTop: 1.15, rBot: 1.55, h: 0.1, mat: hillMat },
  ];
  for (const c of contourSpecs) {
    const geo = registry.trackGeometry(
      new THREE.CylinderGeometry(c.rTop, c.rBot, c.h, 20),
    );
    const mesh = new THREE.Mesh(geo, c.mat);
    mesh.position.set(c.x, 0.08 + c.h / 2, c.z);
    mesh.receiveShadow = true;
    interior.add(mesh);
  }

  // 2. Pegunungan & Air Terjun (Sisi Utara / Papua, tinggi maks ~1.62 agar tidak menghalangi petak)
  const mountainSpecs = [
    { x: -1.25, z: -3.85, r: 1.15, h: 1.48, hasPeak: true },
    { x: -2.35, z: -3.35, r: 0.88, h: 1.12, hasPeak: false },
    { x: -0.15, z: -3.7, r: 0.92, h: 1.18, hasPeak: true },
    { x: 1.05, z: -3.3, r: 0.72, h: 0.85, hasPeak: false },
  ];
  for (const m of mountainSpecs) {
    const baseConeGeo = registry.trackGeometry(
      new THREE.ConeGeometry(m.r, m.h, 7),
    );
    const cone = new THREE.Mesh(
      baseConeGeo,
      m.hasPeak ? mountainRockMat : highlandMat,
    );
    cone.position.set(m.x, 0.16 + m.h / 2, m.z);
    cone.rotation.y = m.x * 0.7;
    cone.castShadow = true;
    cone.receiveShadow = true;
    interior.add(cone);

    if (m.hasPeak) {
      // Radius puncak sedikit lebih besar & diangkat tipis agar tidak coplanar/z-fighting dengan lereng gunung
      const capGeo = registry.trackGeometry(
        new THREE.ConeGeometry(m.r * 0.37, m.h * 0.34, 7),
      );
      const cap = new THREE.Mesh(capGeo, peakMistMat);
      cap.position.set(m.x, 0.16 + m.h * 0.838, m.z);
      cap.rotation.y = m.x * 0.7;
      cap.castShadow = true;
      interior.add(cap);
    }
  }

  // Aliran air terjun & sungai menuju danau
  const waterfallGeo = registry.trackGeometry(
    new THREE.BoxGeometry(0.32, 0.72, 0.22),
  );
  const waterfall = new THREE.Mesh(waterfallGeo, riverMat);
  waterfall.position.set(-1.66, 0.5, -2.86);
  waterfall.rotation.set(0.55, 0.45, 0);
  interior.add(waterfall);

  const riverSegGeo = registry.trackGeometry(
    new THREE.BoxGeometry(0.36, 0.04, 1.35),
  );
  const riverSeg = new THREE.Mesh(riverSegGeo, riverMat);
  riverSeg.position.set(-2.05, 0.11, -2.05);
  riverSeg.rotation.y = 0.52;
  riverSeg.receiveShadow = true;
  interior.add(riverSeg);

  // Jembatan kayu kecil membulat melintasi sungai
  const bridgeDeckGeo = registry.trackGeometry(
    createExtrudedTileGeometry(createRoundedRectShape(0.62, 0.34, 0.07), 0.07, 0.012, 2),
  );
  const bridgeDeck = new THREE.Mesh(bridgeDeckGeo, woodMat);
  bridgeDeck.position.set(-2.02, 0.155, -2.05);
  bridgeDeck.rotation.y = 0.52;
  bridgeDeck.castShadow = true;
  interior.add(bridgeDeck);

  // 3. Danau Air Tawar Organik (3 lobus membulat dengan tepian pasir)
  const lakeLobes = [
    { x: -2.85, z: -0.75, rx: 1.08, rz: 0.92 },
    { x: -2.25, z: -0.15, rx: 0.82, rz: 0.72 },
    { x: -3.25, z: 0.05, rx: 0.72, rz: 0.65 },
  ];
  lakeLobes.forEach((lobe, idx) => {
    const sandGeo = registry.trackGeometry(
      new THREE.CylinderGeometry(1, 1.06, 0.03, 18),
    );
    const sandBank = new THREE.Mesh(sandGeo, shoreSandMat);
    sandBank.position.set(lobe.x, 0.098 + idx * 0.002, lobe.z);
    sandBank.scale.set(lobe.rx + 0.16, 1, lobe.rz + 0.16);
    sandBank.receiveShadow = true;
    interior.add(sandBank);

    const waterGeo = registry.trackGeometry(
      new THREE.CylinderGeometry(1, 1, 0.035, 18),
    );
    const waterLobe = new THREE.Mesh(waterGeo, lakeMat);
    waterLobe.position.set(lobe.x, 0.112 + idx * 0.002, lobe.z);
    waterLobe.scale.set(lobe.rx, 1, lobe.rz);
    waterLobe.receiveShadow = true;
    interior.add(waterLobe);
  });

  // 4. Alun-Alun Tengah (Zona Aman & Rata untuk Dadu 3D: x [-1.4..1.4], z [-0.1..2.3])
  const plazaGeo = registry.trackGeometry(
    new THREE.CylinderGeometry(2.05, 2.18, 0.05, 24),
  );
  const plaza = new THREE.Mesh(plazaGeo, plazaMat);
  plaza.position.set(0, 0.125, 1.05);
  plaza.scale.set(1.22, 1, 0.82);
  plaza.receiveShadow = true;
  interior.add(plaza);

  const centerTex = createCenterCardTexture(registry);
  const centerGeo = registry.trackGeometry(new THREE.PlaneGeometry(4.3, 2.38));
  const centerMat = registry.trackMaterial(
    new THREE.MeshStandardMaterial({
      map: centerTex,
      roughness: 0.82,
      transparent: true,
      alphaTest: 0.05,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  const centerMesh = new THREE.Mesh(centerGeo, centerMat);
  centerMesh.rotation.x = -Math.PI / 2;
  centerMesh.position.set(0, 0.158, 1.05);
  centerMesh.receiveShadow = true;
  interior.add(centerMesh);

  // 5. Sawah Terasering Khas Indonesia (Tenggara & Barat Daya)
  const paddySpecs = [
    { x: 2.75, z: 1.75, w: 1.35, d: 0.72, y: 0.13, rot: -0.35, mat: paddyMat1 },
    { x: 2.95, z: 2.25, w: 1.15, d: 0.62, y: 0.17, rot: -0.35, mat: paddyMat2 },
    { x: -2.95, z: 2.05, w: 1.25, d: 0.68, y: 0.14, rot: 0.42, mat: paddyMat1 },
    { x: -2.65, z: 2.52, w: 1.02, d: 0.56, y: 0.18, rot: 0.42, mat: paddyMat2 },
  ];
  for (const p of paddySpecs) {
    const geo = registry.trackGeometry(
      createExtrudedTileGeometry(createRoundedRectShape(p.w, p.d, 0.14), 0.06, 0.012, 2),
    );
    const mesh = new THREE.Mesh(geo, p.mat);
    mesh.position.set(p.x, p.y, p.z);
    mesh.rotation.y = p.rot;
    mesh.receiveShadow = true;
    interior.add(mesh);
  }

  // 6. Jalan Desa & Kampung Nusantara (Sisi Timur)
  const roadSegs = [
    { x: 1.95, z: 0.35, len: 1.55, rot: 0.38 },
    { x: 2.85, z: -0.25, len: 1.45, rot: -0.55 },
    { x: 2.25, z: -1.35, len: 1.5, rot: 0.72 },
    { x: -1.75, z: -1.35, len: 1.15, rot: -0.62 },
  ];
  roadSegs.forEach((r, idx) => {
    const geo = registry.trackGeometry(
      createExtrudedTileGeometry(createRoundedRectShape(r.len, 0.24, 0.1), 0.025, 0.005, 1),
    );
    const road = new THREE.Mesh(geo, roadMat);
    road.position.set(r.x, 0.11 + idx * 0.0015, r.z);
    road.rotation.y = r.rot;
    road.receiveShadow = true;
    interior.add(road);
  });

  const houseWallGeo = registry.trackGeometry(
    new THREE.BoxGeometry(0.32, 0.24, 0.28),
  );
  const houseRoofGeo = registry.trackGeometry(
    new THREE.ConeGeometry(0.27, 0.2, 4),
  );
  const villageSpecs = [
    { x: 3.15, z: -0.78, rot: 0.4, green: false, yBase: 0.1 },
    { x: 3.65, z: -0.22, rot: -0.3, green: true, yBase: 0.1 },
    { x: 3.32, z: 0.42, rot: 0.8, green: false, yBase: 0.1 },
    { x: 2.48, z: -2.05, rot: -0.5, green: true, yBase: 0.18 },
    { x: 3.05, z: -2.48, rot: 0.2, green: false, yBase: 0.18 },
    { x: -3.55, z: 1.35, rot: 0.5, green: true, yBase: 0.15 },
  ];
  for (const v of villageSpecs) {
    const house = new THREE.Group();
    const walls = new THREE.Mesh(houseWallGeo, wallMat);
    walls.position.y = 0.12;
    walls.castShadow = true;
    walls.receiveShadow = true;
    const roof = new THREE.Mesh(
      houseRoofGeo,
      v.green ? roofGreenMat : roofTerracottaMat,
    );
    roof.position.y = 0.32;
    roof.rotation.y = Math.PI / 4;
    roof.castShadow = true;
    house.add(walls, roof);
    house.position.set(v.x, v.yBase, v.z);
    house.rotation.y = v.rot;
    interior.add(house);
  }

  // 7. Hutan Tropis & Bebatuan (InstancedMesh agar super hemat draw call)
  const treePositions: [number, number, number, number][] = [
    [-3.7, -2.1, 0.1, 0.95],
    [-4.1, -1.4, 0.1, 0.85],
    [-3.9, -0.6, 0.1, 1.0],
    [-3.1, -2.7, 0.16, 0.9],
    [-1.9, -4.1, 0.18, 0.85],
    [-0.6, -4.35, 0.16, 0.92],
    [0.7, -4.1, 0.14, 0.88],
    [1.7, -3.5, 0.14, 0.95],
    [3.65, -2.1, 0.16, 0.9],
    [4.15, -1.25, 0.1, 0.86],
    [4.25, 0.45, 0.1, 0.95],
    [3.95, 1.35, 0.12, 0.88],
    [1.45, 3.65, 0.1, 0.92],
    [0.35, 4.05, 0.1, 0.84],
    [-0.85, 3.95, 0.1, 0.9],
    [-1.85, 3.55, 0.12, 0.94],
    [-3.95, 2.35, 0.14, 0.88],
    [-4.35, 1.15, 0.1, 0.92],
  ];

  const trunkGeo = registry.trackGeometry(
    new THREE.CylinderGeometry(0.045, 0.065, 0.34, 6),
  );
  const crownGeo = registry.trackGeometry(
    new THREE.ConeGeometry(0.24, 0.46, 7),
  );
  const trunkInst = new THREE.InstancedMesh(
    trunkGeo,
    woodMat,
    treePositions.length,
  );
  const crownInst = new THREE.InstancedMesh(
    crownGeo,
    highlandMat,
    treePositions.length,
  );
  trunkInst.castShadow = true;
  crownInst.castShadow = true;
  crownInst.receiveShadow = true;

  const dummy = new THREE.Object3D();
  treePositions.forEach(([x, z, y, s], i) => {
    dummy.position.set(x, y + 0.17 * s, z);
    dummy.scale.setScalar(s);
    dummy.rotation.y = i * 0.7;
    dummy.updateMatrix();
    trunkInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(x, y + 0.46 * s, z);
    dummy.scale.setScalar(s);
    dummy.updateMatrix();
    crownInst.setMatrixAt(i, dummy.matrix);
  });
  trunkInst.instanceMatrix.needsUpdate = true;
  crownInst.instanceMatrix.needsUpdate = true;
  interior.add(trunkInst, crownInst);

  // Bebatuan alam tersebar di sekitar danau & lereng gunung
  const rockPositions: [number, number, number, number][] = [
    [-2.45, -1.55, 0.12, 0.8],
    [-3.55, -0.55, 0.12, 0.7],
    [-1.95, -2.85, 0.18, 0.95],
    [0.45, -3.15, 0.16, 0.75],
    [3.85, -1.75, 0.14, 0.65],
    [-3.25, 1.05, 0.13, 0.72],
  ];
  const rockGeo = registry.trackGeometry(
    new THREE.DodecahedronGeometry(0.16, 0),
  );
  const rockInst = new THREE.InstancedMesh(
    rockGeo,
    mountainRockMat,
    rockPositions.length,
  );
  rockInst.castShadow = true;
  rockInst.receiveShadow = true;
  rockPositions.forEach(([x, z, y, s], i) => {
    dummy.position.set(x, y + 0.06 * s, z);
    dummy.scale.set(s * 1.2, s * 0.75, s);
    dummy.rotation.set(i * 0.4, i * 0.9, 0);
    dummy.updateMatrix();
    rockInst.setMatrixAt(i, dummy.matrix);
  });
  rockInst.instanceMatrix.needsUpdate = true;
  interior.add(rockInst);
}

function buildArchipelagoBackdrop(
  root: THREE.Group,
  registry: DisposableRegistry,
): void {
  // Laut Nusantara yang tenang di sekeliling papan pentagon
  const seaGeo = registry.trackGeometry(new THREE.CircleGeometry(56, 48));
  const seaMat = registry.trackMaterial(
    new THREE.MeshStandardMaterial({
      color: 0x2c8ba6,
      roughness: 0.36,
      metalness: 0.08,
    }),
  );
  const seaMesh = new THREE.Mesh(seaGeo, seaMat);
  seaMesh.rotation.x = -Math.PI / 2;
  seaMesh.position.y = -0.64;
  seaMesh.receiveShadow = true;
  root.add(seaMesh);

  // Lagun dangkal di sekitar pantai pentagon
  const lagoonGeo = registry.trackGeometry(
    new THREE.CylinderGeometry(12.8, 13.6, 0.08, 5),
  );
  const lagoonMat = registry.trackMaterial(
    new THREE.MeshStandardMaterial({
      color: 0x57b9c8,
      roughness: 0.45,
    }),
  );
  const lagoonMesh = new THREE.Mesh(lagoonGeo, lagoonMat);
  lagoonMesh.position.y = -0.59;
  lagoonMesh.rotation.y = Math.PI;
  lagoonMesh.receiveShadow = true;
  root.add(lagoonMesh);

  // Buih pantai tipis antara pasir dan lagun
  const foamGeo = registry.trackGeometry(
    new THREE.CylinderGeometry(12.6, 12.85, 0.09, 5),
  );
  const foamMat = registry.trackMaterial(
    new THREE.MeshStandardMaterial({
      color: 0xdcf7f9,
      roughness: 0.4,
      transparent: true,
      opacity: 0.85,
    }),
  );
  const foamMesh = new THREE.Mesh(foamGeo, foamMat);
  foamMesh.position.y = -0.57;
  foamMesh.rotation.y = Math.PI;
  foamMesh.receiveShadow = true;
  root.add(foamMesh);

  // Tepi pasir pantai di bawah alas pentagon
  const sandGeo = registry.trackGeometry(
    new THREE.CylinderGeometry(12.0, 12.55, 0.24, 5),
  );
  const sandMat = registry.trackMaterial(
    new THREE.MeshStandardMaterial({
      color: 0xe8d5a5,
      roughness: 0.88,
    }),
  );
  const sandMesh = new THREE.Mesh(sandGeo, sandMat);
  sandMesh.position.y = -0.51;
  sandMesh.rotation.y = Math.PI;
  sandMesh.receiveShadow = true;
  root.add(sandMesh);

  // Pulau-pulau kecil dekoratif di luar lintasan pentagon (geometri & material bersama)
  const isletLagoonGeo = registry.trackGeometry(
    new THREE.CylinderGeometry(1.68, 1.85, 0.08, 9),
  );
  const isletGeo = registry.trackGeometry(
    new THREE.CylinderGeometry(1.18, 1.56, 0.28, 7),
  );
  const isletGreenGeo = registry.trackGeometry(
    new THREE.CylinderGeometry(0.86, 1.15, 0.18, 7),
  );
  const rockGeo = registry.trackGeometry(new THREE.DodecahedronGeometry(0.22, 0));
  const trunkGeo = registry.trackGeometry(
    new THREE.CylinderGeometry(0.05, 0.08, 0.55, 6),
  );
  const crownGeo = registry.trackGeometry(new THREE.ConeGeometry(0.32, 0.36, 6));

  const foliageMat = registry.trackMaterial(
    new THREE.MeshStandardMaterial({ color: 0x3b8f55, roughness: 0.8 }),
  );
  const trunkMat = registry.trackMaterial(
    new THREE.MeshStandardMaterial({ color: 0x7c5838, roughness: 0.85 }),
  );
  const rockMat = registry.trackMaterial(
    new THREE.MeshStandardMaterial({ color: 0x7d8a87, roughness: 0.9 }),
  );

  const isletSpecs = [
    { angleDeg: -52, dist: 16.8, scale: 1.05 },
    { angleDeg: 18, dist: 17.6, scale: 0.9 },
    { angleDeg: 92, dist: 16.5, scale: 1.1 },
    { angleDeg: 162, dist: 18.0, scale: 0.85 },
    { angleDeg: 235, dist: 17.2, scale: 0.95 },
  ];

  for (const spec of isletSpecs) {
    const rad = degToRad(spec.angleDeg);
    const isletGroup = new THREE.Group();
    isletGroup.position.set(
      Math.cos(rad) * spec.dist,
      -0.5,
      Math.sin(rad) * spec.dist,
    );
    isletGroup.scale.setScalar(spec.scale);

    const isletLagoon = new THREE.Mesh(isletLagoonGeo, lagoonMat);
    isletLagoon.position.y = -0.075;
    isletLagoon.receiveShadow = true;
    const sandBase = new THREE.Mesh(isletGeo, sandMat);
    sandBase.receiveShadow = true;
    const greenTop = new THREE.Mesh(isletGreenGeo, foliageMat);
    greenTop.position.y = 0.17;
    greenTop.receiveShadow = true;
    const rock = new THREE.Mesh(rockGeo, rockMat);
    rock.position.set(-0.62, 0.14, 0.38);
    rock.castShadow = true;
    const trunk = new THREE.Mesh(trunkGeo, trunkMat);
    trunk.position.set(0.18, 0.45, -0.1);
    trunk.castShadow = true;
    const crown = new THREE.Mesh(crownGeo, foliageMat);
    crown.position.set(0.18, 0.78, -0.1);
    crown.castShadow = true;

    isletGroup.add(isletLagoon, sandBase, greenTop, rock, trunk, crown);
    root.add(isletGroup);
  }
}
