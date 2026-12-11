import { describe, expect, it } from "vitest";

import { getTileDetails } from "../tileDetails";
import { createInitialState } from "../../engine/GameEngine";

describe("getTileDetails", () => {
  it("mengembalikan null untuk indeks di luar batas papan", () => {
    expect(getTileDetails(-1)).toBeNull();
    expect(getTileDetails(999)).toBeNull();
  });

  it("mengembalikan detail lengkap properti kota termasuk harga, sewa, pemilik, dan okupansi", () => {
    const state = createInitialState(["Andi", "Budi"]);
    const secondPlayer = state.players[1]!;
    state.players[0]!.position = 1; // Aceh
    state.propertyStates["aceh"] = {
      propertyId: "aceh",
      owner: { kind: "player", playerId: secondPlayer.id },
      housingLevel: 2,
    };

    const details = getTileDetails(1, state.players, state.propertyStates);
    expect(details).not.toBeNull();
    expect(details?.displayNumber).toBe(2);
    expect(details?.tile.name).toBe("Aceh");
    expect(details?.typeLabel).toBe("Properti Kota");
    expect(details?.subtitle).toContain("Sumatra");
    expect(details?.subtitle).toContain("Masjid Raya Baiturrahman");
    expect(details?.property?.definition.price).toBe(1_500_000);
    expect(details?.property?.currentRent).toBe(1_350_000);
    expect(details?.property?.ownerLabel).toBe("Budi");
    expect(details?.property?.housingLevelLabel).toBe("2 Rumah Subsidi");
    expect(details?.occupants.map((p) => p.name)).toEqual(["Andi"]);
  });

  it("mengembalikan deskripsi khusus untuk petak sudut dan petak non-properti", () => {
    const startDetails = getTileDetails(0);
    expect(startDetails?.typeLabel).toBe("Start");
    expect(startDetails?.subtitle).toBe("Petak Sudut");
    expect(startDetails?.property).toBeNull();

    const destinyDetails = getTileDetails(6); // Takdir di Sumatra
    expect(destinyDetails?.typeLabel).toBe("Kartu Takdir");
    expect(destinyDetails?.subtitle).toBe("Pulau Sumatra");
    expect(destinyDetails?.property).toBeNull();
  });
});
