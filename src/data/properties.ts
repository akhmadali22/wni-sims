import { calculateV4Economics } from "../config/economy.js";
import propertyDataset from "./properties-data.json" with { type: "json" };

interface PropertyDatasetEntry {
  city: string;
  island: string;
  reference_valuation: number;
  legacy_land_price: number;
}

export interface PropertyDefinition {
  id: string;
  name: string;
  island: string;
  /** Nilai referensi valuasi dari pemilik proyek (bukan harga pasar riil). */
  referenceValuation: number;
  /** Harga tanah profil lama untuk referensi sekunder. */
  legacyPrice: number;
  /** Harga tanah aktif V4 (20% dari nilai referensi) dalam rupiah. */
  price: number;
  /** Biaya bangunan V4 berdasarkan tipe rumah. */
  buildingCost: {
    subsidy: number;
    okb: number;
  };
  /** Tarif sewa V4 berdasarkan kondisi rumah. */
  rent: {
    empty: number;
    subsidy1: number;
    subsidy2: number;
    okb: number;
  };
  /** Status verifikasi terhadap sumber referensi pemilik. */
  verified: boolean;
}

function createPropertyId(city: string): string {
  return city
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

/**
 * Adapter tunggal dari dataset referensi ke kontrak ekonomi Balanced Hard V4.
 */
export const properties: PropertyDefinition[] = (
  propertyDataset as PropertyDatasetEntry[]
).map((entry) => {
  const econ = calculateV4Economics(entry.reference_valuation);
  return {
    id: createPropertyId(entry.city),
    name: entry.city,
    island: entry.island,
    referenceValuation: econ.referenceValuation,
    legacyPrice: entry.legacy_land_price,
    price: econ.landPrice,
    buildingCost: econ.buildingCost,
    rent: econ.rent,
    verified: false,
  };
});
