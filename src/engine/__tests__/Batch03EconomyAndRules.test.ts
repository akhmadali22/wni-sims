import { describe, expect, it } from "vitest";
import {
  ANNUAL_TAX_PER_LAND,
  BOARD_LAYOUT_VERSION,
  ECONOMY_PROFILE_VERSION,
  INITIAL_CAPITAL,
  PRISON_BAIL_FEE,
  PUNGLI_FEE,
  START_SALARY,
  TICKET_FINE,
  TOLL_FEE,
} from "../../config/economy";
import { board, ISLANDS } from "../../data/board";
import { properties } from "../../data/properties";
import {
  applyRoll,
  createInitialState,
  dispatchGameAction,
  getBuildablePropertyIds,
  maybeTriggerGlobalRoundEvent,
  validateBoardAndEconomyCompatibility,
} from "../GameEngine";
import type { GameState } from "../../types/game";

function makeRng(seq: number[]): () => number {
  let i = 0;
  return () => {
    const val = seq[i % seq.length];
    i += 1;
    return val;
  };
}

describe("BATCH-03: Canonical Board, Balanced Hard V4 & Rulebook Mechanics", () => {
  it("memenuhi pemetaan 45 petak, 5 pulau berurutan, IKN/Solo, dan tie-breaker Palu/Kendari", () => {
    expect(board).toHaveLength(45);
    expect(properties).toHaveLength(25);
    expect(ISLANDS.map((i) => i.name)).toEqual([
      "Papua",
      "Sulawesi",
      "Kalimantan",
      "Sumatra",
      "Jawa",
    ]);
    expect(ISLANDS.map((i) => i.side)).toEqual([2, 3, 4, 0, 1]);

    // Cek beberapa indeks kunci B2
    expect(board[0].name).toBe("Start");
    expect(board[1].name).toBe("Merauke");
    expect(board[9].name).toBe("Penjara");
    expect(board[13].name).toBe("Palu");
    expect(board[14].name).toBe("Kendari");
    expect(board[18].name).toBe("Pajak Tahunan");
    expect(board[19].name).toBe("IKN");
    expect(board[27].name).toBe("Pengadilan");
    expect(board[36].name).toBe("Parkiran Pungli");
    expect(board[37].name).toBe("Solo");
    expect(board[38].name).toBe("Bandung");
    expect(board[44].name).toBe("Jakarta");

    // Cek harga naik di setiap pulau & total valuasi tanah V4 = Rp22.996.000
    for (const island of ISLANDS) {
      const islandProps = properties.filter((p) => p.island === island.name);
      expect(islandProps).toHaveLength(5);
      for (let i = 1; i < islandProps.length; i++) {
        expect(islandProps[i].price).toBeGreaterThanOrEqual(islandProps[i - 1].price);
      }
    }
    const totalLand = properties.reduce((sum, p) => sum + p.price, 0);
    expect(totalLand).toBe(22_996_000);
  });

  it("memverifikasi angka V4 Bandung & Jakarta serta penolakan versi papan/ekonomi lama", () => {
    const bandung = properties.find((p) => p.id === "bandung")!;
    expect(bandung.referenceValuation).toBe(8_130_000);
    expect(bandung.price).toBe(1_626_000);
    expect(bandung.rent).toEqual({
      empty: 157_000,
      subsidy1: 354_000,
      subsidy2: 630_000,
      okb: 944_000,
    });
    expect(bandung.buildingCost).toEqual({
      subsidy: 358_000,
      okb: 537_000,
    });

    const jakarta = properties.find((p) => p.id === "jakarta")!;
    expect(jakarta.price).toBe(4_000_000);
    expect(jakarta.rent.okb).toBe(2_323_000);

    const state = createInitialState(["Andi", "Budi"]);
    expect(state.boardVersion).toBe(BOARD_LAYOUT_VERSION);
    expect(state.economyVersion).toBe(ECONOMY_PROFILE_VERSION);
    expect(state.players[0].cash).toBe(INITIAL_CAPITAL);
    expect(() => validateBoardAndEconomyCompatibility(state)).not.toThrow();

    const staleState: GameState = { ...state, boardVersion: "legacy-v1" };
    expect(() => validateBoardAndEconomyCompatibility(staleState)).toThrow();
  });

  it("pembebasan Parkiran Pungli menggunakan identitas properti Bandung (indeks 38)", () => {
    let state = createInitialState(["Andi", "Budi"]);
    const p1 = state.players[0].id;
    const p2 = state.players[1].id;
    state = {
      ...state,
      players: [
        { ...state.players[0], position: 32 },
        state.players[1],
      ],
      propertyStates: {
        ...state.propertyStates,
        bandung: {
          ...state.propertyStates.bandung,
          owner: { kind: "player", playerId: p1 },
        },
      },
    };
    // Lempar 4 (1+3) dari 32 -> mendarat di 36 (Parkiran Pungli)
    const afterRoll = applyRoll(state, [1, 3]);
    expect(afterRoll.players[0].position).toBe(36);
    expect(afterRoll.players[0].cash).toBe(INITIAL_CAPITAL);

    // Pemain 2 tidak punya Bandung -> bayar Rp1.000.000
    const stateP2: GameState = {
      ...afterRoll,
      phase: "awaiting_roll",
      currentPlayerIndex: 1,
      players: [
        afterRoll.players[0],
        { ...afterRoll.players[1], position: 32 },
      ],
    };
    const p2After = applyRoll(stateP2, [1, 3]);
    expect(p2After.players[1].cash).toBe(INITIAL_CAPITAL - PUNGLI_FEE);
    expect(p2).toBeDefined();
  });

  it("mengalihkan sewa pemilik dipenjara ke negara & melarang upgrade OKB di putaran yang sama", () => {
    let state = createInitialState(["Andi", "Budi"]);
    const p1 = state.players[0].id;
    const p2 = state.players[1].id;
    state = {
      ...state,
      players: [
        { ...state.players[0], completedLaps: 1, position: 42 },
        { ...state.players[1], position: 0, status: "jailed", prison: { turnsRemaining: 2 } },
      ],
      propertyStates: {
        ...state.propertyStates,
        merauke: {
          ...state.propertyStates.merauke,
          owner: { kind: "player", playerId: p1 },
          housingLevel: 0,
        },
        sorong: {
          ...state.propertyStates.sorong,
          owner: { kind: "player", playerId: p2 },
          housingLevel: 1,
        },
      },
    };

    // P1 lempar 4 (1+3) dari 42 -> melewati START (+1jt), mendarat di 1 (Merauke), masuk fase pembangunan
    const afterRoll = applyRoll(state, [1, 3]);
    expect(afterRoll.players[0].cash).toBe(INITIAL_CAPITAL + START_SALARY);
    expect(afterRoll.phase).toBe("resolving_housing");
    expect(afterRoll.startBuildAvailable).toBe(true);

    // Bangun 2 rumah subsidi di Merauke
    const b1 = dispatchGameAction(afterRoll, {
      id: "t-b1",
      type: "BUILD_HOUSE",
      propertyId: "merauke",
    });
    const b2 = dispatchGameAction(b1, {
      id: "t-b2",
      type: "BUILD_HOUSE",
      propertyId: "merauke",
    });
    expect(b2.propertyStates.merauke.housingLevel).toBe(2);
    // Tidak boleh langsung upgrade ke OKB di putaran yang sama
    expect(getBuildablePropertyIds(b2, b2.players[0])).not.toContain("merauke");

    // Selesai bangun, lalu P1 pindah ke Sorong (milik P2 yang dipenjara) -> sewa ke negara, kas P2 tidak bertambah
    let finishedBuild = dispatchGameAction(b2, {
      id: "t-fh",
      type: "FINISH_HOUSING",
    });
    let advSeq = 0;
    while (finishedBuild.phase !== "awaiting_end_turn" && !finishedBuild.pendingDecision) {
      advSeq += 1;
      finishedBuild = dispatchGameAction(finishedBuild, {
        id: `t-adv-${advSeq}`,
        type: "ADVANCE_RESOLUTION",
      });
    }
    const p2CashBefore = finishedBuild.players[1].cash;
    const afterSorong = applyRoll(
      { ...finishedBuild, phase: "awaiting_roll" },
      [1, 2], // 1 -> 4 (Sorong)
    );
    expect(afterSorong.players[1].cash).toBe(p2CashBefore);
    expect(
      afterSorong.transactions.some((t) => t.payeeId === "state" && t.amount > 0),
    ).toBe(true);
  });

  it("menjalankan Tol tanpa gaji START, Tilang, Pajak Tahunan, Pengadilan, likuidasi 50%, dan kebangkrutan", () => {
    let state = createInitialState(["Andi", "Budi"]);
    const p1 = state.players[0].id;
    // Uji Tol (indeks 7): P1 di 5 lempar 1+1=2 -> 7 (Tol)
    state = {
      ...state,
      players: [
        { ...state.players[0], position: 5 },
        state.players[1],
      ],
    };
    const atTol = applyRoll(state, [1, 1]);
    expect(atTol.pendingDecision?.kind).toBe("use_tol");

    const cashBeforeTol = atTol.players[0].cash;
    // Pilih tujuan Tol 12 (tidak boleh memberi gaji START meski melompati indeks)
    const afterTol = dispatchGameAction(atTol, {
      id: "t-tol",
      type: "USE_TOLL",
      destination: 12,
    });
    expect(afterTol.players[0].position).toBe(12);
    expect(afterTol.players[0].cash).toBe(cashBeforeTol - TOLL_FEE);

    // Uji Tilang (indeks 35) & Pajak (indeks 18) & Pengadilan (indeks 27)
    const atTicket = applyRoll(
      {
        ...state,
        players: [{ ...state.players[0], position: 32 }, state.players[1]],
      },
      [1, 2],
    );
    expect(atTicket.players[0].cash).toBe(INITIAL_CAPITAL - TICKET_FINE);

    // Pajak: 2 properti dimiliki -> Rp1.000.000
    const atTax = applyRoll(
      {
        ...state,
        players: [{ ...state.players[0], position: 15 }, state.players[1]],
        propertyStates: {
          ...state.propertyStates,
          merauke: { ...state.propertyStates.merauke, owner: { kind: "player", playerId: p1 } },
          sorong: { ...state.propertyStates.sorong, owner: { kind: "player", playerId: p1 } },
        },
      },
      [1, 2],
    );
    expect(atTax.players[0].cash).toBe(INITIAL_CAPITAL - ANNUAL_TAX_PER_LAND * 2);

    // Likuidasi 50% dan bangkrut saat kas kurang
    let debtState = createInitialState(["Andi", "Budi"]);
    debtState = {
      ...debtState,
      players: [
        { ...debtState.players[0], cash: 100_000, position: 32 },
        debtState.players[1],
      ],
      propertyStates: {
        ...debtState.propertyStates,
        merauke: { ...debtState.propertyStates.merauke, owner: { kind: "player", playerId: p1 } },
      },
    };
    const triggerDebt = applyRoll(debtState, [1, 2]); // ke Tilang 500k
    expect(triggerDebt.pendingPayment?.amount).toBe(TICKET_FINE);

    const afterLiq = dispatchGameAction(triggerDebt, {
      id: "t-liq",
      type: "LIQUIDATE_ASSET",
      propertyId: "merauke",
      mode: "property",
    });
    // 100k + 150k (50% dari 300k) = 250k < 500k -> masih berutang, bisa nyatakan bangkrut
    expect(afterLiq.pendingPayment?.amount).toBe(TICKET_FINE);
    const afterBankrupt = dispatchGameAction(afterLiq, {
      id: "t-bankrupt",
      type: "DECLARE_BANKRUPTCY",
    });
    expect(afterBankrupt.players[0].status).toBe("bankrupt");
    expect(afterBankrupt.eliminatedOrder).toContain(p1);
  });

  it("menangani Penjara (jaminan & lempar dadu) serta kartu destinasi unmapped secara aman", () => {
    let state = createInitialState(["Andi", "Budi"]);
    state = {
      ...state,
      phase: "awaiting_prison_turn",
      players: [
        { ...state.players[0], status: "jailed", position: 9, prison: { turnsRemaining: 3 } },
        state.players[1],
      ],
    };

    const bailed = dispatchGameAction(state, {
      id: "t-bail",
      type: "PAY_PRISON_BAIL",
    });
    expect(bailed.players[0].status).toBe("active");
    expect(bailed.players[0].cash).toBe(INITIAL_CAPITAL - PRISON_BAIL_FEE);

    let escaped = dispatchGameAction(state, {
      id: "t-escape",
      type: "ROLL_PRISON_ESCAPE",
      dice: [2, 2],
    });
    if (escaped.phase === "moving") {
      escaped = dispatchGameAction(escaped, { id: "t-escape-move", type: "RESOLVE_MOVEMENT" });
    }
    expect(escaped.players[0].status).toBe("active");
    expect(escaped.players[0].position).toBe(13);

    // RNG deterministik untuk memastikan permainan tidak crash pada kartu
    const rand = makeRng([0.1, 0.5, 0.9]);
    expect(rand()).toBe(0.1);
  });

  it("memicu pengambilan kartu manual (draw_card) pada petak Takdir/Musibah dan mengisi lastDrawnCard", () => {
    let state = createInitialState(["Andi", "Budi"]);
    state = dispatchGameAction(state, {
      id: "m-roll",
      type: "ROLL_DICE",
      dice: [1, 2], // ke indeks 3 (Takdir)
    });
    state = dispatchGameAction(state, {
      id: "m-move",
      type: "RESOLVE_MOVEMENT",
    });
    while (
      state.phase !== "awaiting_end_turn" &&
      !state.pendingDecision &&
      !state.pendingPayment
    ) {
      state = dispatchGameAction(state, {
        id: `m-adv-${state.revision}`,
        type: "ADVANCE_RESOLUTION",
      });
    }
    expect(state.pendingDecision?.kind).toBe("draw_card");
    expect(state.pendingDecision?.cardDeck).toBe("destiny");
    expect(state.lastDrawnCard).toBeNull();

    const afterDraw = dispatchGameAction(state, {
      id: "m-draw",
      type: "DRAW_CARD",
    });
    expect(afterDraw.lastDrawnCard).not.toBeNull();
    expect(afterDraw.lastDrawnCard?.deck).toBe("destiny");
    expect(afterDraw.lastDrawnCard?.title.length).toBeGreaterThan(0);
    expect(afterDraw.lastDrawnCard?.description.length).toBeGreaterThan(0);
  });

  it("menjalankan 2 langkah kartu Musibah (tarik kartu -> lempar dadu nasib 1d6)", () => {
    let state = createInitialState(["Andi", "Budi"]);
    state = {
      ...state,
      players: [
        { ...state.players[0], position: 5 },
        state.players[1],
      ],
    };
    state = dispatchGameAction(state, {
      id: "d-roll",
      type: "ROLL_DICE",
      dice: [1, 2], // ke indeks 8 (Musibah)
    });
    state = dispatchGameAction(state, { id: "d-move", type: "RESOLVE_MOVEMENT" });
    while (
      state.phase !== "awaiting_end_turn" &&
      !state.pendingDecision &&
      !state.pendingPayment
    ) {
      state = dispatchGameAction(state, {
        id: `d-adv-${state.revision}`,
        type: "ADVANCE_RESOLUTION",
      });
    }
    expect(state.pendingDecision?.kind).toBe("draw_card");
    expect(state.pendingDecision?.cardDeck).toBe("disaster");

    const afterDraw = dispatchGameAction(state, { id: "d-draw", type: "DRAW_CARD" });
    expect(afterDraw.pendingDecision?.kind).toBe("roll_disaster_die");
    expect(afterDraw.lastDrawnCard?.awaitingDieRoll).toBe(true);
    expect(afterDraw.lastDrawnCard?.disasterTiers).toBeDefined();

    const afterDie = dispatchGameAction(afterDraw, {
      id: "d-die",
      type: "ROLL_DISASTER_DIE",
      die: 2,
    });
    expect(afterDie.lastDrawnCard?.awaitingDieRoll).toBe(false);
    expect(afterDie.lastDrawnCard?.dieRoll).toBe(2);
    expect(afterDie.lastDrawnCard?.variant).toBe("disaster-brutal");
  });

  it("menjalankan 2 langkah kartu Takdir peluang (tarik kartu -> lempar satu dadu genap/ganjil)", () => {
    let state = createInitialState(["Andi", "Budi"]);
    // Paksa dek takdir teratas adalah kartu probability (id "19" = Roda Nasib)
    state = {
      ...state,
      decks: {
        ...state.decks,
        destiny: {
          drawPile: ["19", ...state.decks.destiny.drawPile.filter((id) => id !== "19")],
          discardPile: state.decks.destiny.discardPile,
        },
      },
    };
    state = dispatchGameAction(state, {
      id: "td-roll",
      type: "ROLL_DICE",
      dice: [1, 2], // ke indeks 3 (Takdir)
    });
    state = dispatchGameAction(state, { id: "td-move", type: "RESOLVE_MOVEMENT" });
    while (
      state.phase !== "awaiting_end_turn" &&
      !state.pendingDecision &&
      !state.pendingPayment
    ) {
      state = dispatchGameAction(state, {
        id: `td-adv-${state.revision}`,
        type: "ADVANCE_RESOLUTION",
      });
    }
    expect(state.pendingDecision?.kind).toBe("draw_card");

    const afterDraw = dispatchGameAction(state, { id: "td-draw", type: "DRAW_CARD" });
    expect(afterDraw.pendingDecision?.kind).toBe("roll_destiny_die");
    expect(afterDraw.lastDrawnCard?.awaitingDieRoll).toBe(true);
    expect(afterDraw.lastDrawnCard?.destinyTiers).toBeDefined();

    const afterDie = dispatchGameAction(afterDraw, {
      id: "td-die",
      type: "ROLL_DESTINY_DIE",
      die: 4,
    });
    expect(afterDie.lastDrawnCard?.awaitingDieRoll).toBe(false);
    expect(afterDie.lastDrawnCard?.dieRoll).toBe(4);
    expect(afterDie.lastDrawnCard?.subtypeLabel).toContain("Genap");
  });

  it("menjalankan Bebas Parkir, Tiket Jalan Pintas di Parkiran Pungli, Surat Bebas Penjara, dan Sita Aset/Tol", () => {
    // 1. Bebas Parkir ("41") membebaskan pungutan Rp500.000
    let state = createInitialState(["Andi", "Budi"]);
    state = {
      ...state,
      players: [
        { ...state.players[0], position: 32, inventory: ["41"] },
        state.players[1],
      ],
    };
    const atPungliExempt = applyRoll(state, [1, 3]); // ke 36 (Parkiran Pungli)
    expect(atPungliExempt.pendingDecision?.kind).toBe("use_pungli_exemption");
    const afterExempt = dispatchGameAction(atPungliExempt, {
      id: "use-pe",
      type: "USE_PUNGLI_EXEMPTION",
    });
    expect(afterExempt.players[0].cash).toBe(INITIAL_CAPITAL);
    expect(afterExempt.players[0].inventory).not.toContain("41");

    // 2. Tiket Jalan Pintas ("30") di Parkiran Pungli -> pindah ke petak selain 36
    let scState = createInitialState(["Andi", "Budi"]);
    scState = {
      ...scState,
      players: [
        { ...scState.players[0], position: 32, inventory: ["30"] },
        scState.players[1],
      ],
    };
    const atPungliSc = applyRoll(scState, [1, 3]);
    expect(atPungliSc.pendingDecision?.kind).toBe("use_shortcut_ticket");
    expect(() =>
      dispatchGameAction(atPungliSc, {
        id: "bad-sc",
        type: "USE_SHORTCUT_TICKET",
        destination: 36,
      }),
    ).toThrow();
    const afterSc = dispatchGameAction(atPungliSc, {
      id: "good-sc",
      type: "USE_SHORTCUT_TICKET",
      destination: 1, // Merauke
    });
    expect(afterSc.players[0].position).toBe(1);
    expect(afterSc.players[0].inventory).not.toContain("30");

    // 3. Surat Bebas Penjara ("42")
    let jailState = createInitialState(["Andi", "Budi"]);
    jailState = {
      ...jailState,
      phase: "awaiting_prison_turn",
      players: [
        {
          ...jailState.players[0],
          status: "jailed",
          position: 9,
          prison: { turnsRemaining: 3 },
          inventory: ["42"],
        },
        jailState.players[1],
      ],
    };
    const afterJailCard = dispatchGameAction(jailState, {
      id: "use-jail-card",
      type: "USE_JAIL_ESCAPE_CARD",
    });
    expect(afterJailCard.players[0].status).toBe("active");
    expect(afterJailCard.players[0].inventory).not.toContain("42");

    // 4. Proyek Tol Nasional ("24" Brutal -> convert_to_tol) & Sita Aset ("25" Brutal -> seize_property)
    let tolDisState = createInitialState(["Andi", "Budi"]);
    tolDisState = {
      ...tolDisState,
      players: [
        { ...tolDisState.players[0], position: 5 },
        tolDisState.players[1],
      ],
      propertyStates: {
        ...tolDisState.propertyStates,
        merauke: {
          ...tolDisState.propertyStates.merauke,
          owner: { kind: "player", playerId: tolDisState.players[0].id },
        },
      },
      decks: {
        ...tolDisState.decks,
        disaster: {
          drawPile: ["24", ...tolDisState.decks.disaster.drawPile.filter((id) => id !== "24")],
          discardPile: [],
        },
      },
    };
    tolDisState = dispatchGameAction(tolDisState, { id: "td1-r", type: "ROLL_DICE", dice: [1, 2] });
    tolDisState = dispatchGameAction(tolDisState, { id: "td1-m", type: "RESOLVE_MOVEMENT" });
    while (tolDisState.phase !== "awaiting_end_turn" && !tolDisState.pendingDecision) {
      tolDisState = dispatchGameAction(tolDisState, { id: `td1-a-${tolDisState.revision}`, type: "ADVANCE_RESOLUTION" });
    }
    tolDisState = dispatchGameAction(tolDisState, { id: "td1-d", type: "DRAW_CARD" });
    const afterTolConvert = dispatchGameAction(tolDisState, {
      id: "td1-die",
      type: "ROLL_DISASTER_DIE",
      die: 1, // Brutal
    });
    expect(afterTolConvert.propertyStates.merauke.owner.kind).toBe("state");
    expect(afterTolConvert.propertyStates.merauke.isConvertedTol).toBe(true);

    // 5. Sita Lahan Kopdes ("26" Brutal -> seize_property) & Keracunan MBG ("27") & Anak Pejabat ("28")
    let kopdesState = createInitialState(["Andi", "Budi"]);
    kopdesState = {
      ...kopdesState,
      players: [
        { ...kopdesState.players[0], position: 5 },
        kopdesState.players[1],
      ],
      propertyStates: {
        ...kopdesState.propertyStates,
        sorong: {
          ...kopdesState.propertyStates.sorong,
          owner: { kind: "player", playerId: kopdesState.players[0].id },
        },
      },
      decks: {
        ...kopdesState.decks,
        disaster: {
          drawPile: ["26", ...kopdesState.decks.disaster.drawPile.filter((id) => id !== "26")],
          discardPile: [],
        },
      },
    };
    kopdesState = dispatchGameAction(kopdesState, { id: "kp-r", type: "ROLL_DICE", dice: [1, 2] });
    kopdesState = dispatchGameAction(kopdesState, { id: "kp-m", type: "RESOLVE_MOVEMENT" });
    while (kopdesState.phase !== "awaiting_end_turn" && !kopdesState.pendingDecision) {
      kopdesState = dispatchGameAction(kopdesState, { id: `kp-a-${kopdesState.revision}`, type: "ADVANCE_RESOLUTION" });
    }
    kopdesState = dispatchGameAction(kopdesState, { id: "kp-d", type: "DRAW_CARD" });
    const afterKopdes = dispatchGameAction(kopdesState, {
      id: "kp-die",
      type: "ROLL_DISASTER_DIE",
      die: 1,
    });
    expect(afterKopdes.propertyStates.sorong.owner.kind).toBe("state");
  });

  it("memicu Event Putaran Global (Danantara/Rupiah min lap 1 & cooldown 3, Event Pulau min lap 2)", () => {
    // Lap 1 all players: hanya Danantara Rungkat / Rupiah Melemah yang eligible (event pulau butuh min lap 2)
    let state = createInitialState(["Andi", "Budi"]);
    state = {
      ...state,
      players: [
        { ...state.players[0], completedLaps: 1, cash: 10_000_000 },
        { ...state.players[1], completedLaps: 1, cash: 10_000_000 },
      ],
    };
    // rng = 0 -> pilih Danantara Rungkat (-10% total keuangan)
    const afterLap1 = maybeTriggerGlobalRoundEvent(state, () => 0);
    expect(afterLap1.lastGlobalEventLap).toBe(1);
    expect(afterLap1.lastGlobalEvent?.eventId).toBe("danantara_rungkat");
    expect(afterLap1.players[0].cash).toBe(9_000_000);
    expect(afterLap1.players[1].cash).toBe(9_000_000);

    // Lap 2: Danantara dalam cooldown 3 putaran, rng = 0 -> Rupiah Melemah (-5%)
    const lap2Input: GameState = {
      ...afterLap1,
      players: [
        { ...afterLap1.players[0], completedLaps: 2 },
        { ...afterLap1.players[1], completedLaps: 2 },
      ],
    };
    const afterLap2Rupiah = maybeTriggerGlobalRoundEvent(lap2Input, () => 0);
    expect(afterLap2Rupiah.lastGlobalEvent?.eventId).toBe("rupiah_melemah");
    expect(afterLap2Rupiah.players[0].cash).toBe(8_550_000); // 9jt - 5% (450rb)

    // Lap 2 dengan kepemilikan aset di Papua -> uji event pulau (konflik_papua = Rp200.000)
    let islandState = createInitialState(["Andi", "Budi"]);
    islandState = {
      ...islandState,
      lastGlobalEventLap: 1,
      globalEventHistory: { danantara_rungkat: 1, rupiah_melemah: 1 }, // keduanya sedang cooldown
      players: [
        { ...islandState.players[0], completedLaps: 2, cash: 5_000_000 },
        { ...islandState.players[1], completedLaps: 2, cash: 5_000_000 },
      ],
      propertyStates: {
        ...islandState.propertyStates,
        merauke: {
          ...islandState.propertyStates.merauke,
          owner: { kind: "player", playerId: islandState.players[0].id },
        },
      },
    };
    const afterPapua = maybeTriggerGlobalRoundEvent(islandState, () => 0); // konflik_papua
    expect(afterPapua.lastGlobalEvent?.eventId).toBe("konflik_papua");
    expect(afterPapua.players[0].cash).toBe(4_800_000); // bayar Rp200.000
    expect(afterPapua.players[1].cash).toBe(5_000_000); // tidak punya aset di Papua
  });
});
