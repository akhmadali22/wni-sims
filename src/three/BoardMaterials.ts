import * as THREE from "three";
import type { BoardTile } from "../types/game";
import {
  ISLAND_PALETTE_BY_NAME,
  SPECIAL_TILE_VISUALS,
} from "./boardConfig";

const BOARD_FONT = '"Segoe UI", system-ui, -apple-system, sans-serif';

/**
 * Pencatat resource WebGL agar seluruh Texture, Material, dan BufferGeometry
 * dapat di-dispose dengan aman saat komponen di-unmount.
 */
export class DisposableRegistry {
  private readonly geometries = new Set<THREE.BufferGeometry>();
  private readonly materials = new Set<THREE.Material>();
  private readonly textures = new Set<THREE.Texture>();

  trackGeometry<T extends THREE.BufferGeometry>(geometry: T): T {
    this.geometries.add(geometry);
    return geometry;
  }

  trackMaterial<T extends THREE.Material>(material: T): T {
    this.materials.add(material);
    return material;
  }

  trackTexture<T extends THREE.Texture>(texture: T): T {
    this.textures.add(texture);
    return texture;
  }

  releaseMaterial(material: THREE.Material): void {
    if (this.materials.delete(material)) material.dispose();
  }

  disposeAll(): void {
    for (const texture of this.textures) {
      texture.dispose();
    }
    this.textures.clear();

    for (const material of this.materials) {
      material.dispose();
    }
    this.materials.clear();

    for (const geometry of this.geometries) {
      geometry.dispose();
    }
    this.geometries.clear();
  }
}

function createCanvas(
  width: number,
  height: number,
): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Gagal membuat konteks Canvas 2D untuk tekstur 3D.");
  }
  return [canvas, ctx];
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + width, y, x + width, y + height, radius);
  ctx.arcTo(x + width, y + height, x, y + height, radius);
  ctx.arcTo(x, y + height, x, y, radius);
  ctx.arcTo(x, y, x + width, y, radius);
  ctx.closePath();
}

function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  centerX: number,
  startY: number,
  maxWidth: number,
  lineHeight: number,
): void {
  const words = text.split(" ");
  let currentLine = "";
  const lines: string[] = [];

  for (const word of words) {
    const candidate = currentLine ? `${currentLine} ${word}` : word;
    if (ctx.measureText(candidate).width > maxWidth && currentLine) {
      lines.push(currentLine);
      currentLine = word;
    } else {
      currentLine = candidate;
    }
  }
  lines.push(currentLine);

  lines.forEach((line, idx) => {
    ctx.fillText(line, centerX, startY + idx * lineHeight);
  });
}

function buildCanvasTexture(
  canvas: HTMLCanvasElement,
  registry: DisposableRegistry,
): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 8;
  texture.colorSpace = THREE.SRGBColorSpace;
  return registry.trackTexture(texture);
}

export function createPropertyTileTexture(
  tile: BoardTile,
  registry: DisposableRegistry,
): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas(128, 224);
  const palette = tile.island
    ? ISLAND_PALETTE_BY_NAME.get(tile.island as never)
    : undefined;

  const surfaceColor = palette?.surface ?? "#e1f2e6";
  const accentColor = palette?.primary ?? "#2e8b57";

  // Zona badan utama petak (ruang pion & bangunan)
  ctx.fillStyle = surfaceColor;
  ctx.fillRect(0, 0, 128, 224);

  // Sorotan halus bagian tengah untuk zona pion
  ctx.fillStyle = "rgba(255, 255, 255, 0.34)";
  ctx.fillRect(5, 56, 118, 128);

  // Zona bawah/dalam: pita label nama kota agar tidak bertabrakan dengan pion
  ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
  ctx.fillRect(0, 0, 128, 54);
  ctx.fillStyle = "rgba(19, 44, 34, 0.16)";
  ctx.fillRect(0, 53, 128, 2);

  // Zona luar: strip warna pulau untuk landmark & penanda pulau
  ctx.fillStyle = accentColor;
  ctx.fillRect(0, 186, 128, 38);
  ctx.fillStyle = "rgba(255, 255, 255, 0.28)";
  ctx.fillRect(0, 186, 128, 4);

  // Bingkai tepi petak membulat agar serasi dengan geometri rounded 3D
  ctx.strokeStyle = "rgba(19, 44, 34, 0.28)";
  ctx.lineWidth = 4;
  drawRoundedRect(ctx, 3, 3, 122, 218, 12);
  ctx.stroke();

  ctx.fillStyle = "#13241d";
  ctx.textAlign = "center";
  ctx.font = `800 17px ${BOARD_FONT}`;
  drawWrappedText(ctx, tile.name, 64, 22, 114, 18);

  return buildCanvasTexture(canvas, registry);
}

export function createSpecialTileTexture(
  tile: BoardTile,
  registry: DisposableRegistry,
): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas(128, 224);
  const visual =
    SPECIAL_TILE_VISUALS[
      tile.type as keyof typeof SPECIAL_TILE_VISUALS
    ] ?? SPECIAL_TILE_VISUALS.unknown;

  ctx.fillStyle = visual.background;
  ctx.fillRect(0, 0, 128, 224);

  ctx.fillStyle = "rgba(255, 255, 255, 0.3)";
  ctx.fillRect(5, 54, 118, 165);

  // Pita nama petak di bagian bawah/dalam
  ctx.fillStyle = "rgba(255, 255, 255, 0.88)";
  ctx.fillRect(0, 0, 128, 52);
  ctx.fillStyle = "rgba(19, 44, 34, 0.14)";
  ctx.fillRect(0, 51, 128, 2);

  ctx.strokeStyle = "rgba(19, 44, 34, 0.28)";
  ctx.lineWidth = 4;
  drawRoundedRect(ctx, 3, 3, 122, 218, 12);
  ctx.stroke();

  ctx.fillStyle = "#13241d";
  ctx.textAlign = "center";
  ctx.font = `800 18px ${BOARD_FONT}`;
  drawWrappedText(ctx, tile.name, 64, 23, 114, 18);

  // Lencana ikon di zona luar agar tetap terlihat saat pion berhenti
  ctx.fillStyle = "rgba(255, 255, 255, 0.65)";
  ctx.beginPath();
  ctx.arc(64, 152, 30, 0, Math.PI * 2);
  ctx.fill();

  ctx.font = `bold 44px ${BOARD_FONT}`;
  ctx.fillStyle = "rgba(20, 60, 50, 0.82)";
  ctx.fillText(visual.symbol, 64, 168);

  return buildCanvasTexture(canvas, registry);
}

function drawCornerVectorIcon(
  ctx: CanvasRenderingContext2D,
  type: BoardTile["type"],
): void {
  ctx.save();
  ctx.translate(128, 102);
  ctx.scale(0.72, 0.72);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (type === "start") {
    // Bendera Start Nusantara
    ctx.strokeStyle = "#14533a";
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(-26, 40);
    ctx.lineTo(-26, -38);
    ctx.stroke();

    ctx.fillStyle = "#1d8f5f";
    ctx.beginPath();
    ctx.moveTo(-22, -36);
    ctx.lineTo(34, -18);
    ctx.lineTo(-22, 2);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#f2b735";
    ctx.beginPath();
    ctx.arc(-26, -42, 7, 0, Math.PI * 2);
    ctx.fill();
  } else if (type === "jail") {
    // Jeruji Penjara
    ctx.strokeStyle = "#2b3a33";
    ctx.lineWidth = 8;
    ctx.strokeRect(-36, -34, 72, 68);
    for (const x of [-18, 0, 18]) {
      ctx.beginPath();
      ctx.moveTo(x, -34);
      ctx.lineTo(x, 34);
      ctx.stroke();
    }
    ctx.fillStyle = "#c9493f";
    ctx.fillRect(-14, -10, 28, 22);
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 1, 4, 0, Math.PI * 2);
    ctx.stroke();
  } else if (type === "tax") {
    // Struk / Dokumen Pajak
    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = "#9c6318";
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(-28, -36);
    ctx.lineTo(28, -36);
    ctx.lineTo(28, 36);
    ctx.lineTo(14, 26);
    ctx.lineTo(0, 36);
    ctx.lineTo(-14, 26);
    ctx.lineTo(-28, 36);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#c47d1c";
    ctx.font = `bold 24px ${BOARD_FONT}`;
    ctx.textAlign = "center";
    ctx.fillText("Rp", 0, -4);
    ctx.fillRect(-16, 8, 32, 5);
  } else if (type === "court") {
    // Palu Hakim / Pengadilan
    ctx.rotate(-Math.PI / 6);
    ctx.fillStyle = "#5b3b8c";
    ctx.fillRect(-26, -24, 52, 22);
    ctx.fillStyle = "#7a53b8";
    ctx.fillRect(-30, -26, 10, 26);
    ctx.fillRect(20, -26, 10, 26);
    ctx.fillStyle = "#6c4932";
    ctx.fillRect(-6, -2, 12, 46);
    ctx.rotate(Math.PI / 6);
    ctx.fillStyle = "#48306e";
    ctx.fillRect(-34, 28, 68, 10);
  } else {
    // Parkiran Pungli: Rambu P
    ctx.fillStyle = "#2466a8";
    ctx.beginPath();
    ctx.arc(0, 0, 38, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.font = `bold 48px ${BOARD_FONT}`;
    ctx.textAlign = "center";
    ctx.fillText("P", 0, 17);
  }

  ctx.restore();
}

export function createCornerTileTexture(
  tile: BoardTile,
  registry: DisposableRegistry,
): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas(256, 256);
  const cornerBgByType: Partial<Record<BoardTile["type"], string>> = {
    start: "#e0f5e8",
    jail: "#f2ebe3",
    tax: "#fbf0d9",
    court: "#ede8f8",
    pungli: "#e5eff9",
  };
  const cornerAccentByType: Partial<Record<BoardTile["type"], string>> = {
    start: "#1d7a4f",
    jail: "#57615c",
    tax: "#b87414",
    court: "#5b3b8c",
    pungli: "#2466a8",
  };

  const bg = cornerBgByType[tile.type] ?? "#f3eed9";
  const accent = cornerAccentByType[tile.type] ?? "#1d6b4a";

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 256);

  // Lencana bagian dalam membulat di zona aman sudut diamon (margin & padding proporsional)
  ctx.fillStyle = "rgba(255, 255, 255, 0.52)";
  drawRoundedRect(ctx, 42, 34, 172, 184, 30);
  ctx.fill();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 5;
  ctx.stroke();

  // Lencana nomor petak kecil di bagian atas dalam zona aman
  ctx.fillStyle = accent;
  drawRoundedRect(ctx, 106, 44, 44, 22, 11);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "center";
  ctx.font = `bold 13px ${BOARD_FONT}`;
  ctx.fillText(`#${tile.index + 1}`, 128, 60);

  // Ikon tematik corner di tengah zona aman
  drawCornerVectorIcon(ctx, tile.type);

  ctx.fillStyle = "#16261f";
  ctx.textAlign = "center";
  ctx.font = `800 20px ${BOARD_FONT}`;
  drawWrappedText(ctx, tile.name.toUpperCase(), 128, 158, 148, 22);

  return buildCanvasTexture(canvas, registry);
}

const DIE_PIP_COORDS: Record<number, readonly [number, number][]> = {
  1: [[0.5, 0.5]],
  2: [
    [0.28, 0.28],
    [0.72, 0.72],
  ],
  3: [
    [0.28, 0.28],
    [0.5, 0.5],
    [0.72, 0.72],
  ],
  4: [
    [0.28, 0.28],
    [0.72, 0.28],
    [0.28, 0.72],
    [0.72, 0.72],
  ],
  5: [
    [0.28, 0.28],
    [0.72, 0.28],
    [0.5, 0.5],
    [0.28, 0.72],
    [0.72, 0.72],
  ],
  6: [
    [0.28, 0.24],
    [0.72, 0.24],
    [0.28, 0.5],
    [0.72, 0.5],
    [0.28, 0.76],
    [0.72, 0.76],
  ],
};

/**
 * Membuat 6 material sisi dadu 3D (urutan BoxGeometry: +X, -X, +Y, -Y, +Z, -Z).
 * Sisi +Y diatur agar langsung menampilkan nilai dadu saat rotasi default.
 */
export function createDieMaterialSet(
  registry: DisposableRegistry,
): THREE.MeshStandardMaterial[] {
  // Pemetaan sisi BoxGeometry ke nilai dadu:
  // +X -> 3, -X -> 4, +Y -> 1, -Y -> 6, +Z -> 2, -Z -> 5
  const faceValues = [3, 4, 1, 6, 2, 5];

  return faceValues.map((value) => {
    const [canvas, ctx] = createCanvas(96, 96);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, 96, 96);

    ctx.strokeStyle = "#d5e0da";
    ctx.lineWidth = 6;
    drawRoundedRect(ctx, 4, 4, 88, 88, 16);
    ctx.stroke();

    ctx.fillStyle = value === 1 ? "#cf3d35" : "#182922";
    for (const [nx, ny] of DIE_PIP_COORDS[value] ?? []) {
      ctx.beginPath();
      ctx.arc(nx * 96, ny * 96, value === 1 ? 12 : 8.5, 0, Math.PI * 2);
      ctx.fill();
    }

    const texture = buildCanvasTexture(canvas, registry);
    return registry.trackMaterial(
      new THREE.MeshStandardMaterial({
        map: texture,
        roughness: 0.32,
      }),
    );
  });
}

/**
 * Material 2 grup untuk ExtrudeGeometry: grup 0 = permukaan atas/bawah, grup 1 = dinding samping.
 */
export function createExtrudeTileMaterialSet(
  topTexture: THREE.Texture,
  sideColor: number,
  registry: DisposableRegistry,
): THREE.MeshStandardMaterial[] {
  const sideMaterial = registry.trackMaterial(
    new THREE.MeshStandardMaterial({
      color: sideColor,
      roughness: 0.6,
    }),
  );
  const topMaterial = registry.trackMaterial(
    new THREE.MeshStandardMaterial({
      map: topTexture,
      roughness: 0.7,
    }),
  );

  return [topMaterial, sideMaterial];
}

export function createTileMaterialSet(
  topTexture: THREE.Texture,
  sideColor: number,
  registry: DisposableRegistry,
): THREE.MeshStandardMaterial[] {
  const sideMaterial = registry.trackMaterial(
    new THREE.MeshStandardMaterial({
      color: sideColor,
      roughness: 0.6,
    }),
  );
  const topMaterial = registry.trackMaterial(
    new THREE.MeshStandardMaterial({
      map: topTexture,
      roughness: 0.7,
    }),
  );

  // Urutan sisi BoxGeometry Three.js: +X, -X, +Y (atas), -Y (bawah), +Z, -Z
  return [
    sideMaterial,
    sideMaterial,
    topMaterial,
    sideMaterial,
    sideMaterial,
    sideMaterial,
  ];
}

export function createIslandLabelTexture(
  islandName: string,
  color: string,
  registry: DisposableRegistry,
): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas(512, 112);
  ctx.fillStyle = color;
  drawRoundedRect(ctx, 16, 12, 480, 88, 44);
  ctx.fill();

  ctx.strokeStyle = "rgba(255, 255, 255, 0.92)";
  ctx.lineWidth = 7;
  ctx.stroke();

  ctx.font = `900 50px ${BOARD_FONT}`;
  ctx.textAlign = "center";
  ctx.fillStyle = "#ffffff";
  ctx.fillText(islandName.toUpperCase(), 256, 73);
  return buildCanvasTexture(canvas, registry);
}

export function createCenterCardTexture(
  registry: DisposableRegistry,
): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas(900, 500);
  ctx.fillStyle = "#f9fcfa";
  drawRoundedRect(ctx, 4, 4, 892, 492, 48);
  ctx.fill();

  ctx.strokeStyle = "#1d6b4a";
  ctx.lineWidth = 8;
  ctx.stroke();

  drawRoundedRect(ctx, 18, 18, 864, 464, 38);
  ctx.strokeStyle = "#cde2d5";
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.fillStyle = "#537464";
  ctx.font = `700 24px ${BOARD_FONT}`;
  ctx.fillText("S I M U L A S I   K E H I D U P A N", 450, 108);

  ctx.fillStyle = "#14593d";
  ctx.font = `900 88px ${BOARD_FONT}`;
  ctx.fillText("WNI SIMULATOR", 450, 224);

  ctx.fillStyle = "#d9a932";
  ctx.fillRect(260, 260, 380, 5);

  ctx.fillStyle = "#537464";
  ctx.font = `600 27px ${BOARD_FONT}`;
  ctx.fillText("Lima pulau, satu papan permainan", 450, 336);
  ctx.fillText("Nasib ditentukan oleh permainan", 450, 386);

  return buildCanvasTexture(canvas, registry);
}
