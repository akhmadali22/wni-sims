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
  const [canvas, ctx] = createCanvas(120, 216);
  const palette = tile.island
    ? ISLAND_PALETTE_BY_NAME.get(tile.island as never)
    : undefined;

  const surfaceColor = palette?.surface ?? "#e1f2e6";
  const accentColor = palette?.primary ?? "#2e8b57";

  ctx.fillStyle = surfaceColor;
  ctx.fillRect(0, 0, 120, 216);

  // Strip warna pulau di sisi luar petak sesuai prototype
  ctx.fillStyle = accentColor;
  ctx.fillRect(0, 186, 120, 30);

  ctx.fillStyle = "#1b2b24";
  ctx.textAlign = "center";
  ctx.font = `bold 17px ${BOARD_FONT}`;
  drawWrappedText(ctx, tile.name, 60, 26, 106, 19);

  return buildCanvasTexture(canvas, registry);
}

export function createSpecialTileTexture(
  tile: BoardTile,
  registry: DisposableRegistry,
): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas(120, 216);
  const visual =
    SPECIAL_TILE_VISUALS[
      tile.type as keyof typeof SPECIAL_TILE_VISUALS
    ] ?? SPECIAL_TILE_VISUALS.unknown;

  ctx.fillStyle = visual.background;
  ctx.fillRect(0, 0, 120, 216);

  ctx.fillStyle = "#1b2b24";
  ctx.textAlign = "center";
  ctx.font = `bold 19px ${BOARD_FONT}`;
  ctx.fillText(tile.name, 60, 34);

  ctx.font = `bold 64px ${BOARD_FONT}`;
  ctx.fillStyle = "rgba(20, 60, 50, 0.55)";
  ctx.fillText(visual.symbol, 60, 130);

  return buildCanvasTexture(canvas, registry);
}

export function createCornerTileTexture(
  tile: BoardTile,
  registry: DisposableRegistry,
): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas(256, 256);
  const isStart = tile.type === "start";

  ctx.fillStyle = isStart ? "#e6f5ec" : "#f3eed9";
  ctx.fillRect(0, 0, 256, 256);

  ctx.fillStyle = "#1d6b4a";
  ctx.textAlign = "center";
  ctx.font = `bold 60px ${BOARD_FONT}`;
  ctx.fillText(String(tile.index + 1), 128, 90);

  ctx.fillStyle = "#1b2b24";
  ctx.font = `bold 30px ${BOARD_FONT}`;
  drawWrappedText(ctx, tile.name, 128, 150, 230, 34);

  return buildCanvasTexture(canvas, registry);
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
  const [canvas, ctx] = createCanvas(512, 128);
  ctx.font = `bold 64px ${BOARD_FONT}`;
  ctx.textAlign = "center";
  ctx.fillStyle = color;
  ctx.fillText(islandName.toUpperCase(), 256, 84);
  return buildCanvasTexture(canvas, registry);
}

export function createCenterCardTexture(
  registry: DisposableRegistry,
): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas(900, 500);
  ctx.fillStyle = "#ffffff";
  drawRoundedRect(ctx, 0, 0, 900, 500, 50);
  ctx.fill();

  ctx.strokeStyle = "#cfe3d7";
  ctx.lineWidth = 6;
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.fillStyle = "#6b8579";
  ctx.font = `600 26px ${BOARD_FONT}`;
  ctx.fillText("S I M U L A S I   K E H I D U P A N", 450, 110);

  ctx.fillStyle = "#1d6b4a";
  ctx.font = `bold 90px ${BOARD_FONT}`;
  ctx.fillText("WNI SIMULATOR", 450, 235);

  ctx.fillStyle = "#cfe3d7";
  ctx.fillRect(220, 275, 460, 5);

  ctx.fillStyle = "#6b8579";
  ctx.font = `28px ${BOARD_FONT}`;
  ctx.fillText("Lima pulau, satu papan", 450, 350);
  ctx.fillText("Nasib ditentukan oleh permainan", 450, 400);

  return buildCanvasTexture(canvas, registry);
}
