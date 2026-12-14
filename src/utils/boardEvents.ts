import type { GameLogEntry } from "../types/game";

export type BoardEventKind = "move" | "buy" | "gain" | "loss" | "info";

export interface BoardEventNotice {
  id: string;
  kind: BoardEventKind;
  text: string;
}

/**
 * Mengklasifikasikan entri log resmi dari GameEngine menjadi notifikasi singkat
 * di atas papan tanpa menciptakan mekanik baru di luar GameState.
 */
export function classifyLogToBoardEvent(
  entry: GameLogEntry,
): BoardEventNotice | null {
  const msg = entry.message.trim();
  if (!msg) return null;

  const lower = msg.toLowerCase();
  if (lower.includes("permainan dimulai")) {
    return null;
  }

  let kind: BoardEventKind = "info";
  if (lower.includes("membeli ")) {
    kind = "buy";
  } else if (
    lower.includes("menerima rp") ||
    lower.includes("gaji") ||
    lower.includes("mendapat rp")
  ) {
    kind = "gain";
  } else if (
    lower.includes("membayar rp") ||
    lower.includes("sewa") ||
    lower.includes("pajak") ||
    lower.includes("denda") ||
    lower.includes("pungli")
  ) {
    kind = "loss";
  } else if (
    lower.includes("berhenti di") ||
    lower.includes("bergerak") ||
    lower.includes("melangkah") ||
    lower.includes("penjara")
  ) {
    kind = "move";
  }

  return {
    id: entry.id,
    kind,
    text: msg,
  };
}

/**
 * Mengambil entri log baru yang belum pernah ditampilkan sehingga reconnect
 * atau sinkronisasi ulang state tidak memutar ulang notifikasi lama.
 */
export function collectNewBoardEvents(
  logs: readonly GameLogEntry[],
  seenIds: Set<string>,
  seedOnly = false,
): BoardEventNotice[] {
  const notices: BoardEventNotice[] = [];
  for (const entry of logs) {
    if (seenIds.has(entry.id)) continue;
    seenIds.add(entry.id);
    if (seedOnly) continue;

    const notice = classifyLogToBoardEvent(entry);
    if (notice) {
      notices.push(notice);
    }
  }
  return notices;
}
