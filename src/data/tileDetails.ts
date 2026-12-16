import { board } from "../data/board";
import { properties, type PropertyDefinition } from "../data/properties";
import type { BoardTile, Player, PropertyState, TileType } from "../types/game";

export interface TilePropertyDetails {
  definition: PropertyDefinition;
  ownerLabel: string;
  ownerColor: string | null;
  housingLevelLabel: string;
  currentRent: number;
  isConvertedTol: boolean;
}

export interface TileDetails {
  tile: BoardTile;
  displayNumber: number;
  typeLabel: string;
  subtitle: string;
  description: string;
  property: TilePropertyDetails | null;
  occupants: Player[];
}

const TILE_TYPE_LABELS: Record<TileType, string> = {
  start: "Start",
  property: "Properti Kota",
  jail: "Penjara",
  tax: "Pajak Tahunan",
  court: "Pengadilan",
  extortion: "Pemerasan",
  toll: "Gerbang Tol",
  ticket: "Tilang",
  disaster: "Kartu Musibah",
  unknown: "Petak Khusus",
  pungli: "Parkiran Pungli",
  destiny: "Kartu Takdir",
};

const SPECIAL_TILE_DESCRIPTIONS: Record<Exclude<TileType, "property">, string> = {
  start:
    "Titik awal perjalanan. Pemain menerima gaji Rp1.000.000 setiap kali melewati atau mendarat di petak Start.",
  jail:
    "Area tahanan sementara. Pemain yang masuk penjara harus menyelesaikan giliran penjara sesuai ketentuan permainan.",
  tax:
    "Kewajiban pajak tahunan bagi wajib pajak yang melintas atau mendarat di sudut ini.",
  court:
    "Meja hijau tempat sengketa, pelanggaran, dan putusan hukum diproses.",
  extortion:
    "Petak pungutan tak terduga yang menguji ketahanan kas pemain.",
  toll:
    "Akses jalur tol antarpulau/antarkota dengan tarif lintasan khusus.",
  ticket:
    "Pos penindakan lalu lintas; pemain yang melanggar dikenai denda tilang.",
  disaster:
    "Ambil satu kartu Musibah dan jalankan dampak kejadian tak terduga yang tertera.",
  unknown:
    "Petak khusus yang aturannya masih menunggu verifikasi rulebook resmi.",
  pungli:
    "Area parkir liar dengan pungutan tambahan di luar tarif resmi.",
  destiny:
    "Ambil satu kartu Takdir untuk melihat peluang atau kejutan nasib berikutnya.",
};

const HOUSING_LABELS = [
  "Tanah Kosong",
  "1 Rumah Subsidi",
  "2 Rumah Subsidi",
  "Rumah OKB",
] as const;

function normalizeKey(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

const propertyByKey = new Map<string, PropertyDefinition>(
  properties.map((property) => [normalizeKey(property.name), property]),
);

function getCurrentRent(
  definition: PropertyDefinition,
  housingLevel: number,
): number {
  if (housingLevel <= 0) return definition.rent.empty;
  if (housingLevel === 1) return definition.rent.subsidy1;
  if (housingLevel === 2) return definition.rent.subsidy2;
  return definition.rent.okb;
}

export function getTileDetails(
  tileIndex: number,
  players: readonly Player[] = [],
  propertyStates: Record<string, PropertyState> = {},
): TileDetails | null {
  const tile = board[tileIndex];
  if (!tile) {
    return null;
  }

  const occupants = players.filter((player) => player.position === tile.index);
  const typeLabel = TILE_TYPE_LABELS[tile.type] ?? "Petak";

  if (tile.type === "property") {
    const definition = propertyByKey.get(normalizeKey(tile.name)) ?? null;
    const state = definition ? propertyStates[definition.id] : undefined;

    let ownerLabel = "Belum dimiliki";
    let ownerColor: string | null = null;

    if (state?.owner.kind === "player") {
      const ownerPlayerId = state.owner.playerId;
      const ownerPlayer = players.find(
        (player) => player.id === ownerPlayerId,
      );
      ownerLabel = ownerPlayer ? ownerPlayer.name : ownerPlayerId;
      ownerColor = ownerPlayer?.color ?? null;
    } else if (state?.owner.kind === "state") {
      ownerLabel = "Dikuasai Negara";
    }

    const housingLevel = state?.housingLevel ?? 0;
    const housingLevelLabel =
      HOUSING_LABELS[Math.min(housingLevel, HOUSING_LABELS.length - 1)];
    const isConvertedTol = state?.isConvertedTol ?? false;

    return {
      tile,
      displayNumber: tile.index + 1,
      typeLabel,
      subtitle: [
        tile.island ? `Pulau ${tile.island}` : null,
        tile.landmark ?? null,
      ]
        .filter(Boolean)
        .join(" · "),
      description: isConvertedTol
        ? `Kota ${tile.name} telah dikonversi menjadi jalur Tol. Pemain yang mendarat membayar tarif Tol Rp500.000 ke negara.`
        : tile.landmark
          ? `Kota ${tile.name} dengan ikon ${tile.landmark}. Dapat dibeli dan dikembangkan menjadi hunian Subsidi hingga OKB.`
          : `Properti kota ${tile.name} yang dapat dibeli dan dikembangkan oleh pemain.`,
      property: definition
        ? {
            definition,
            ownerLabel,
            ownerColor,
            housingLevelLabel,
            currentRent: getCurrentRent(definition, housingLevel),
            isConvertedTol,
          }
        : null,
      occupants,
    };
  }

  const subtitleParts = [
    tile.isCorner ? "Petak Sudut" : null,
    tile.island ? `Pulau ${tile.island}` : null,
  ].filter(Boolean);

  return {
    tile,
    displayNumber: tile.index + 1,
    typeLabel,
    subtitle: subtitleParts.join(" · "),
    description: SPECIAL_TILE_DESCRIPTIONS[tile.type],
    property: null,
    occupants,
  };
}
