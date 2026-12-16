export const BOARD_LAYOUT_VERSION = "batch03-v4-price-ordered" as const;
export const ECONOMY_PROFILE_VERSION = "balanced-hard-v4" as const;

export const INITIAL_CAPITAL = 10_000_000;
export const START_SALARY = 1_000_000;
export const ANNUAL_TAX_PER_LAND = 500_000;
export const PUNGLI_FEE = 500_000;
export const TOLL_FEE = 500_000;
export const TICKET_FINE = 500_000;
export const COURT_WIN_COMPENSATION = 1_000_000;
export const COURT_FINE = 1_500_000;
export const PRISON_BAIL_FEE = 1_500_000;
export const LIQUIDATION_RATE = 0.5;
export const MAX_SUBSIDY_HOUSES = 2;
export const OKB_HOUSING_LEVEL = 3;

export const LAND_PRICE_RATIO = 0.2;
export const RENT_EMPTY_RATIO = 0.0968;
export const RENT_SUBSIDY_1_RATIO = 0.2178;
export const RENT_SUBSIDY_2_RATIO = 0.3872;
export const RENT_OKB_RATIO = 0.5808;
export const BUILD_SUBSIDY_RATIO = 0.22;
export const UPGRADE_OKB_RATIO = 0.33;

/**
 * Pembulatan half-up deterministik ke kelipatan Rp1.000 terdekat.
 */
export function roundHalfUpTo1000(amount: number): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  return Math.floor((amount + 500) / 1000) * 1000;
}

export interface V4PropertyEconomics {
  referenceValuation: number;
  landPrice: number;
  buildingCost: {
    subsidy: number;
    okb: number;
  };
  rent: {
    empty: number;
    subsidy1: number;
    subsidy2: number;
    okb: number;
  };
}

/**
 * Menghitung profil ekonomi Balanced Hard V4 langsung dari nilai referensi
 * menggunakan bilangan bulat Rupiah tanpa pembulatan majemuk.
 */
export function calculateV4Economics(
  referenceValuation: number,
): V4PropertyEconomics {
  const landPrice = Math.round(referenceValuation * LAND_PRICE_RATIO);
  return {
    referenceValuation,
    landPrice,
    buildingCost: {
      subsidy: roundHalfUpTo1000(landPrice * BUILD_SUBSIDY_RATIO),
      okb: roundHalfUpTo1000(landPrice * UPGRADE_OKB_RATIO),
    },
    rent: {
      empty: roundHalfUpTo1000(landPrice * RENT_EMPTY_RATIO),
      subsidy1: roundHalfUpTo1000(landPrice * RENT_SUBSIDY_1_RATIO),
      subsidy2: roundHalfUpTo1000(landPrice * RENT_SUBSIDY_2_RATIO),
      okb: roundHalfUpTo1000(landPrice * RENT_OKB_RATIO),
    },
  };
}
