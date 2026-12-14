import { ISLANDS, type IslandName } from "../data/board";
import type { TileType } from "../types/game";

export const DEG_TO_RAD = Math.PI / 180;

export function degToRad(degrees: number): number {
  return degrees * DEG_TO_RAD;
}

/**
 * Konstanta proporsi geometris papan pentagon berdasarkan prototype 3D.
 */
export const BOARD_DIMENSIONS = {
  pentagonRadius: 9.2,
  cornerSize: 2.16,
  tileDepth: 2.0,
  tileHeight: 0.3,
  tileGap: 0.04,
  tilesPerSide: 8,
  baseOuterRadiusTop: 11.25,
  baseOuterRadiusBottom: 11.75,
  baseHeight: 0.64,
  plateRadius: 10.75,
  plateHeight: 0.06,
} as const;

export const PENTAGON_SIDE_LENGTH =
  2 * BOARD_DIMENSIONS.pentagonRadius * Math.sin(degToRad(36));

export const SIDE_TILE_WIDTH =
  (PENTAGON_SIDE_LENGTH - BOARD_DIMENSIONS.cornerSize) /
  BOARD_DIMENSIONS.tilesPerSide;

/**
 * Urutan traversal vertex pentagon mengikuti urutan indeks papan (0..44):
 * Mulai dari vertex 2 (Start / Sumatra) -> 3 (Penjara / Kalimantan)
 * -> 4 (Pajak Tahunan / Sulawesi) -> 0 (Pengadilan / Papua)
 * -> 1 (Parkiran Pungli / Jawa).
 */
export const SIDE_TRAVERSAL_ORDER: readonly number[] = [2, 3, 4, 0, 1];

export interface IslandVisualPalette {
  name: IslandName;
  side: number;
  primary: string;
  surface: string;
}

/**
 * Palet visual pulau yang diturunkan langsung dari konfigurasi `ISLANDS`
 * dengan penyesuaian kontras permukaan petak agar sesuai prototype 3D.
 */
const PROTOTYPE_SURFACE_OVERRIDES: Record<IslandName, string> = {
  Papua: "#d3e2f7",
  Jawa: "#f9d6d6",
  Sumatra: "#fbf0c8",
  Kalimantan: "#d5ecdd",
  Sulawesi: "#fde1cc",
};

export const ISLAND_PALETTE_BY_SIDE = new Map<number, IslandVisualPalette>(
  ISLANDS.map((island) => [
    island.side,
    {
      name: island.name,
      side: island.side,
      primary: island.color,
      surface: PROTOTYPE_SURFACE_OVERRIDES[island.name] ?? island.lightColor,
    },
  ]),
);

export const ISLAND_PALETTE_BY_NAME = new Map<IslandName, IslandVisualPalette>(
  ISLANDS.map((island) => [
    island.name,
    {
      name: island.name,
      side: island.side,
      primary: island.color,
      surface: PROTOTYPE_SURFACE_OVERRIDES[island.name] ?? island.lightColor,
    },
  ]),
);

export interface SpecialTileVisual {
  background: string;
  symbol: string;
}

export const SPECIAL_TILE_VISUALS: Record<
  Exclude<TileType, "property" | "start" | "jail" | "tax" | "court" | "pungli">,
  SpecialTileVisual
> = {
  destiny: { background: "#d3f0f0", symbol: "✦" },
  disaster: { background: "#ffe3d0", symbol: "!" },
  toll: { background: "#d6e4f8", symbol: "↔" },
  ticket: { background: "#f8d5e2", symbol: "■" },
  extortion: { background: "#fde1cc", symbol: "!" },
  unknown: { background: "#e6efe9", symbol: "?" },
};

export type CameraPresetKey = "top" | "side" | "iso" | "low";

export interface CameraPose {
  th: number;
  ph: number;
  r: number;
  x: number;
  z: number;
}

export interface CameraPreset extends CameraPose {
  key: CameraPresetKey;
  label: string;
}

export const DEFAULT_CAMERA_POSE: CameraPose = {
  th: Math.PI / 2 + Math.PI / 4,
  ph: 0.95,
  r: 30,
  x: 0,
  z: 0,
};

export const CAMERA_PRESETS: Record<CameraPresetKey, CameraPreset> = {
  top: {
    key: "top",
    th: Math.PI / 2,
    ph: 0.001,
    r: 30,
    x: 0,
    z: 0,
    label: "Atas",
  },
  side: {
    key: "side",
    th: Math.PI / 2,
    ph: 1.5,
    r: 28,
    x: 0,
    z: 0,
    label: "Samping",
  },
  iso: {
    key: "iso",
    ...DEFAULT_CAMERA_POSE,
    label: "Isometrik",
  },
  low: {
    key: "low",
    th: Math.PI / 2 - 0.6,
    ph: 1.25,
    r: 20,
    x: 0,
    z: 2,
    label: "Dramatis",
  },
};

export function createIslandFocusPose(side: number): {
  pose: CameraPose;
  label: string;
} {
  const island = ISLAND_PALETTE_BY_SIDE.get(side);
  const am = degToRad(-90 + 72 * side + 36);
  return {
    pose: {
      th: am,
      ph: 1.0,
      r: 15,
      x: Math.cos(am) * 4,
      z: Math.sin(am) * 4,
    },
    label: island ? `Fokus ${island.name}` : "Fokus Pulau",
  };
}
