import { describe, expect, it } from "vitest";
import type { GameLogEntry } from "../../types/game";
import { classifyLogToBoardEvent, collectNewBoardEvents } from "../boardEvents";

describe("boardEvents", () => {
  it("mengklasifikasikan log beli, terima kas, bayar, dan berhenti di kota", () => {
    expect(
      classifyLogToBoardEvent({
        id: "1",
        turn: 1,
        message: "Andi membeli Batam seharga Rp1.200.000.",
      })?.kind,
    ).toBe("buy");

    expect(
      classifyLogToBoardEvent({
        id: "2",
        turn: 1,
        message: "Andi menerima Rp1.000.000.",
      })?.kind,
    ).toBe("gain");

    expect(
      classifyLogToBoardEvent({
        id: "3",
        turn: 2,
        message: "Budi membayar Rp1.500.000.",
      })?.kind,
    ).toBe("loss");

    expect(
      classifyLogToBoardEvent({
        id: "4",
        turn: 2,
        message: "Citra berhenti di Medan.",
      })?.kind,
    ).toBe("move");
  });

  it("melakukan deduplikasi dan tidak memutar ulang log lama saat seed/reconnect", () => {
    const seen = new Set<string>();
    const initialLogs: GameLogEntry[] = [
      { id: "l1", turn: 1, message: "Permainan dimulai dengan 3 pemain." },
      { id: "l2", turn: 1, message: "Andi berhenti di Batam." },
    ];

    // Seed awal / reconnect tidak boleh memunculkan notifikasi lama
    expect(collectNewBoardEvents(initialLogs, seen, true)).toEqual([]);

    // Sync ulang dengan log yang sama tidak menghasilkan duplikat
    expect(collectNewBoardEvents(initialLogs, seen, false)).toEqual([]);

    // Log baru muncul tepat satu kali
    const nextLogs: GameLogEntry[] = [
      { id: "l3", turn: 1, message: "Andi membeli Batam." },
      ...initialLogs,
    ];
    const events = collectNewBoardEvents(nextLogs, seen, false);
    expect(events).toHaveLength(1);
    expect(events[0]).toEqual({
      id: "l3",
      kind: "buy",
      text: "Andi membeli Batam.",
    });
  });
});
