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
    state.players[0]!.position = 1; // Merauke (Papua)
    state.propertyStates["merauke"] = {
      propertyId: "merauke",
      owner: { kind: "player", playerId: secondPlayer.id },
      housingLevel: 2,
    };

    const details = getTileDetails(1, state.players, state.propertyStates);
    expect(details).not.toBeNull();
    expect(details?.displayNumber).toBe(2);
    expect(details?.tile.name).toBe("Merauke");
    expect(details?.typeLabel).toBe("Properti Kota");
    expect(details?.subtitle).toContain("Papua");
    expect(details?.subtitle).toContain("Monumen Kapsul Waktu");
    expect(details?.property?.definition.price).toBe(300_000);
    expect(details?.property?.currentRent).toBe(116_000);
    expect(details?.property?.ownerLabel).toBe("Budi");
    expect(details?.property?.housingLevelLabel).toBe("2 Rumah Subsidi");
    expect(details?.occupants.map((p) => p.name)).toEqual(["Andi"]);
  });

  it("mengembalikan deskripsi khusus untuk petak sudut dan petak non-properti", () => {
    const startDetails = getTileDetails(0);
    expect(startDetails?.typeLabel).toBe("Start");
    expect(startDetails?.subtitle).toBe("Petak Sudut");
    expect(startDetails?.property).toBeNull();

    const destinyDetails = getTileDetails(3); // Takdir di Papua
    expect(destinyDetails?.typeLabel).toBe("Kartu Takdir");
    expect(destinyDetails?.subtitle).toBe("Pulau Papua");
    expect(destinyDetails?.property).toBeNull();
  });
});
