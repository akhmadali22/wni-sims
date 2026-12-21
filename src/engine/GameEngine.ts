import {
  ANNUAL_TAX_PER_LAND,
  BOARD_LAYOUT_VERSION,
  COURT_FINE,
  COURT_WIN_COMPENSATION,
  ECONOMY_PROFILE_VERSION,
  INITIAL_CAPITAL,
  LIQUIDATION_RATE,
  MAX_SUBSIDY_HOUSES,
  OKB_HOUSING_LEVEL,
  PRISON_BAIL_FEE,
  PUNGLI_FEE,
  roundHalfUpTo1000,
  START_SALARY,
  TICKET_FINE,
  TOLL_FEE,
} from "../config/economy.js";
import { MAX_PLAYERS, MIN_PLAYERS } from "../config/game.js";
import { board } from "../data/board.js";
import {
  destinyCards,
  type DestinyCard,
  type DestinyEffect,
  type DestinyRecipient,
} from "../data/destiny-cards.js";
import {
  disasterCards,
  type DisasterAction,
  type DisasterCard,
  type DisasterEffect,
  type DisasterRecipient,
  type DisasterSeverity,
} from "../data/disaster-cards.js";
import { properties, type PropertyDefinition } from "../data/properties.js";
import type {
  AccountId,
  DrawnCardVariant,
  FinancialTransaction,
  GameAction,
  GameLogEntry,
  GameState,
  GlobalEventId,
  MovementCause,
  Player,
  PlayerId,
  PropertyState,
  RandomSource,
  TransactionRequest,
  TransactionResult,
} from "../types/game";

export { START_SALARY };

const JAIL_TILE_INDEX = board.find((tile) => tile.type === "jail")?.index ?? 9;
const PUNGLI_TILE_INDEX =
  board.find((tile) => tile.type === "pungli")?.index ?? 36;

const destinyById = new Map<string, DestinyCard>(
  destinyCards.map((card) => [card.id, card]),
);
const disasterById = new Map<string, DisasterCard>(
  disasterCards.map((card) => [card.id, card]),
);

function shuffleIds(ids: readonly string[], random: RandomSource): string[] {
  const arr = [...ids];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

export function validateBoardAndEconomyCompatibility(state?: GameState): void {
  if (!state) {
    if (
      typeof BOARD_LAYOUT_VERSION !== "string" ||
      typeof ECONOMY_PROFILE_VERSION !== "string"
    ) {
      throw new Error("Versi papan atau ekonomi tidak tersedia.");
    }
    return;
  }

  if (
    state.boardVersion !== BOARD_LAYOUT_VERSION ||
    state.economyVersion !== ECONOMY_PROFILE_VERSION
  ) {
    throw new Error(
      `Versi papan atau ekonomi tidak kompatibel (diterima: ${state.boardVersion ?? "legacy"}/${state.economyVersion ?? "legacy"}, dibutuhkan: ${BOARD_LAYOUT_VERSION}/${ECONOMY_PROFILE_VERSION}).`,
    );
  }
}

const PLAYER_COLORS = [
  "#e74c3c",
  "#3498db",
  "#2ecc71",
  "#f1c40f",
  "#9b59b6",
];

function createLog(
  state: Pick<GameState, "logs" | "revision" | "turnNumber">,
  message: string,
): GameLogEntry {
  return {
    id: `log-${state.revision}-${state.logs.length}`,
    turn: state.turnNumber,
    message,
  };
}

function createInitialPropertyStates(): Record<string, PropertyState> {
  return Object.fromEntries(
    properties.map((property) => [
      property.id,
      {
        propertyId: property.id,
        owner: { kind: "unowned" },
        housingLevel: 0,
      } satisfies PropertyState,
    ]),
  );
}

export function getPlayerPropertyIds(
  state: GameState,
  playerId: PlayerId,
): string[] {
  return Object.values(state.propertyStates)
    .filter(
      (property) =>
        property.owner.kind === "player" &&
        property.owner.playerId === playerId,
    )
    .map((property) => property.propertyId);
}

export function rollDie(random: RandomSource = Math.random): number {
  return Math.floor(random() * 6) + 1;
}

export function rollDice(
  random: RandomSource = Math.random,
): [number, number] {
  return [rollDie(random), rollDie(random)];
}

export function createInitialState(
  playerNames: string[],
  startingCash: number = INITIAL_CAPITAL,
  random: RandomSource = Math.random,
  avatarIds?: string[],
): GameState {
  if (
    playerNames.length < MIN_PLAYERS ||
    playerNames.length > MAX_PLAYERS
  ) {
    throw new Error(
      `Jumlah pemain harus antara ${MIN_PLAYERS} dan ${MAX_PLAYERS}.`,
    );
  }

  if (playerNames.some((name) => !name.trim())) {
    throw new Error("Nama pemain tidak boleh kosong.");
  }

  if (!Number.isFinite(startingCash) || startingCash < 0) {
    throw new Error("Modal awal tidak valid.");
  }

  const players: Player[] = playerNames.map((name, index) => ({
    id: `player-${index + 1}`,
    name: name.trim(),
    color: PLAYER_COLORS[index],
    avatarId: avatarIds?.[index] ?? String(index % 24),
    cash: startingCash,
    position: 0,
    completedLaps: 0,
    status: "active",
    prison: { turnsRemaining: 0 },
    inventory: [],
  }));

  const initialState: GameState = {
    schemaVersion: 1,
    boardVersion: BOARD_LAYOUT_VERSION,
    economyVersion: ECONOMY_PROFILE_VERSION,
    revision: 0,
    players,
    country: { id: "state", treasury: null },
    propertyStates: createInitialPropertyStates(),
    currentPlayerIndex: 0,
    turnNumber: 1,
    dice: null,
    startBuildAvailable: false,
    pendingMovement: null,
    pendingDecision: null,
    pendingPayment: null,
    transactions: [],
    decks: {
      disaster: {
        drawPile: shuffleIds(
          disasterCards.map((card) => card.id),
          random,
        ),
        discardPile: [],
      },
      destiny: {
        drawPile: shuffleIds(
          destinyCards.map((card) => card.id),
          random,
        ),
        discardPile: [],
      },
    },
    lastDrawnCard: null,
    lastGlobalEventLap: 0,
    globalEventHistory: {},
    lastGlobalEvent: null,
    processedActionIds: [],
    logs: [],
    phase: "awaiting_roll",
    eliminatedOrder: [],
    winnerId: null,
    runnerUpId: null,
    endReason: null,
  };

  return {
    ...initialState,
    logs: [
      createLog(
        initialState,
        `Permainan dimulai dengan ${players.length} pemain.`,
      ),
    ],
  };
}

function findPlayerIndex(state: GameState, playerId: PlayerId): number {
  const index = state.players.findIndex((player) => player.id === playerId);

  if (index === -1) {
    throw new Error("Pemain tidak ditemukan.");
  }

  return index;
}

function getBalance(state: GameState, accountId: AccountId): number | null {
  if (accountId === "state") {
    return state.country.treasury;
  }

  return state.players[findPlayerIndex(state, accountId)].cash;
}

export function applyFinancialTransaction(
  state: GameState,
  request: TransactionRequest,
): TransactionResult {
  if (!Number.isSafeInteger(request.amount) || request.amount <= 0) {
    throw new Error("Jumlah transaksi harus bilangan bulat positif.");
  }

  if (request.payerId === request.payeeId) {
    throw new Error("Pembayar dan penerima transaksi harus berbeda.");
  }

  if (
    state.transactions.some((transaction) => transaction.id === request.id)
  ) {
    throw new Error(`Transaksi ${request.id} sudah diproses.`);
  }

  const payerBalance = getBalance(state, request.payerId);
  getBalance(state, request.payeeId);

  if (payerBalance !== null && payerBalance < request.amount) {
    const shortfall = request.amount - payerBalance;
    return {
      status: "insufficient_funds",
      shortfall,
      state: {
        ...state,
        pendingPayment: { ...request, shortfall },
      },
    };
  }

  const players = state.players.map((player) => {
    if (player.id === request.payerId) {
      return { ...player, cash: player.cash - request.amount };
    }
    if (player.id === request.payeeId) {
      return { ...player, cash: player.cash + request.amount };
    }
    return player;
  });
  let country = state.country;
  if (country.treasury !== null) {
    const delta = request.payeeId === "state"
      ? request.amount
      : request.payerId === "state"
        ? -request.amount
        : 0;
    country = { ...country, treasury: country.treasury + delta };
  }
  const transaction: FinancialTransaction = {
    ...request,
    turn: state.turnNumber,
  };

  return {
    status: "applied",
    state: {
      ...state,
      players,
      country,
      pendingPayment: null,
      transactions: [...state.transactions, transaction],
    },
  };
}

interface MovementInput {
  playerId: PlayerId;
  cause: MovementCause;
  steps?: number;
  destination?: number;
  source: string;
}

function applyMovement(state: GameState, input: MovementInput): GameState {
  const playerIndex = findPlayerIndex(state, input.playerId);
  const player = state.players[playerIndex];

  if (player.status === "bankrupt") {
    throw new Error("Pemain bangkrut tidak dapat bergerak.");
  }

  let newPosition: number;
  let completedLaps = 0;

  if (input.cause === "toll_teleport") {
    if (
      !Number.isInteger(input.destination) ||
      input.destination === undefined ||
      input.destination < 0 ||
      input.destination >= board.length
    ) {
      throw new Error("Tujuan teleportasi tidak valid.");
    }
    newPosition = input.destination;
  } else {
    if (
      !Number.isInteger(input.steps) ||
      input.steps === undefined ||
      input.steps < 0
    ) {
      throw new Error("Jumlah langkah harus bilangan bulat nonnegatif.");
    }
    const rawPosition = player.position + input.steps;
    completedLaps = Math.floor(rawPosition / board.length);
    newPosition = rawPosition % board.length;
  }

  const players = [...state.players];
  players[playerIndex] = {
    ...player,
    position: newPosition,
    completedLaps: player.completedLaps + completedLaps,
  };
  let nextState: GameState = { ...state, players };

  if (completedLaps > 0) {
    const salary = START_SALARY * completedLaps;
    const result = applyFinancialTransaction(nextState, {
      id: `salary-${input.source}`,
      payerId: "state",
      payeeId: player.id,
      amount: salary,
      reason: "start_salary",
      source: input.source,
    });
    if (result.status !== "applied") {
      throw new Error("Pembayaran gaji Start oleh negara gagal.");
    }
    nextState = result.state;
    nextState = {
      ...nextState,
      startBuildAvailable: true,
      logs: [
        ...nextState.logs,
        createLog(
          nextState,
          `${player.name} melewati Start dan menerima gaji Rp${salary.toLocaleString("id-ID")}.`,
        ),
      ],
    };
  }

  const verb = input.cause === "toll_teleport"
    ? "dipindahkan"
    : `bergerak ${input.steps} langkah`;
  return {
    ...nextState,
    logs: [
      ...nextState.logs,
      createLog(
        nextState,
        `${player.name} ${verb} ke ${board[newPosition].name}.`,
      ),
    ],
  };
}

/** Compatibility helper. Gameplay baru harus bergerak melalui action processor. */
export function movePlayer(
  state: GameState,
  playerId: string,
  steps: number,
): GameState {
  return applyMovement(state, {
    playerId,
    cause: "dice",
    steps,
    source: `legacy-move-${state.revision}-${state.logs.length}`,
  });
}

function requirePhase(state: GameState, expected: GameState["phase"]): void {
  if (state.phase !== expected) {
    throw new Error(
      `Aksi tidak valid pada fase ${state.phase}; fase yang dibutuhkan ${expected}.`,
    );
  }
}

function finalizeAction(state: GameState, actionId: string): GameState {
  return {
    ...state,
    revision: state.revision + 1,
    processedActionIds: [...state.processedActionIds, actionId],
  };
}

function nextEligiblePlayerIndex(state: GameState): number | null {
  for (let offset = 1; offset <= state.players.length; offset += 1) {
    const index = (state.currentPlayerIndex + offset) % state.players.length;
    if (state.players[index].status !== "bankrupt") {
      return index;
    }
  }
  return null;
}

interface GlobalEventDef {
  id: GlobalEventId;
  title: string;
  description: string;
  minAllLap: number;
  cooldownLaps?: number;
  kind: "percent_wealth" | "island_fee";
  rate?: number;
  island?: string;
  amount?: number;
}

const GLOBAL_EVENT_DEFS: readonly GlobalEventDef[] = [
  {
    id: "danantara_rungkat",
    title: "Danantara Rungkat!",
    description:
      "Gejolak investasi nasional membuat seluruh pemain mengalami pengurangan 10% total keuangan/aset.",
    minAllLap: 1,
    cooldownLaps: 3,
    kind: "percent_wealth",
    rate: 0.1,
  },
  {
    id: "rupiah_melemah",
    title: "Rupiah Melemah!",
    description:
      "Nilai tukar tertekan; seluruh pemain mengalami pengurangan 5% total keuangan/aset.",
    minAllLap: 1,
    cooldownLaps: 3,
    kind: "percent_wealth",
    rate: 0.05,
  },
  {
    id: "konflik_papua",
    title: "Konflik Memanas di Papua",
    description:
      "Semua pemilik aset di Pulau Papua wajib menyewa pengamanan Rp200.000 ke negara.",
    minAllLap: 2,
    kind: "island_fee",
    island: "Papua",
    amount: 200_000,
  },
  {
    id: "nikel_sulawesi",
    title: "Tambang Nikel Ugal-ugalan di Sulawesi",
    description:
      "Longsor tambang nikel membuat semua pemilik aset di Pulau Sulawesi membayar perbaikan Rp300.000.",
    minAllLap: 2,
    kind: "island_fee",
    island: "Sulawesi",
    amount: 300_000,
  },
  {
    id: "karhutla_kalimantan",
    title: "Karhutla Kalimantan (ISPA Parah)",
    description:
      "Kebakaran hutan memicu ISPA; semua pemilik aset di Pulau Kalimantan membayar biaya berobat Rp400.000.",
    minAllLap: 2,
    kind: "island_fee",
    island: "Kalimantan",
    amount: 400_000,
  },
  {
    id: "sawit_sumatra",
    title: "Banjir & Longsor Sawit di Sumatra",
    description:
      "Ekspansi sawit ugal-ugalan memicu longsor & banjir; semua pemilik aset di Sumatra membayar perbaikan Rp500.000.",
    minAllLap: 2,
    kind: "island_fee",
    island: "Sumatra",
    amount: 500_000,
  },
  {
    id: "banjir_jawa",
    title: "Banjir Tahunan Awal Tahun di Jawa",
    description:
      "Hujan lebat memicu banjir tahunan; semua pemilik aset di Pulau Jawa membayar perbaikan Rp500.000.",
    minAllLap: 2,
    kind: "island_fee",
    island: "Jawa",
    amount: 500_000,
  },
];

export function maybeTriggerGlobalRoundEvent(
  state: GameState,
  random: RandomSource = Math.random,
): GameState {
  const activePlayers = state.players.filter((p) => p.status !== "bankrupt");
  if (activePlayers.length === 0) return state;
  const minAllLap = Math.min(...activePlayers.map((p) => p.completedLaps));
  if (minAllLap <= state.lastGlobalEventLap) return state;

  const eligible = GLOBAL_EVENT_DEFS.filter((def) => {
    if (minAllLap < def.minAllLap) return false;
    if (def.cooldownLaps !== undefined) {
      const last = state.globalEventHistory[def.id];
      if (last !== undefined && minAllLap - last < def.cooldownLaps) {
        return false;
      }
    }
    return true;
  });

  let nextState: GameState = {
    ...state,
    lastGlobalEventLap: minAllLap,
  };
  if (eligible.length === 0) return nextState;

  const picked = eligible[Math.floor(random() * eligible.length)];
  const impacts: { playerId: PlayerId; playerName: string; amount: number }[] = [];

  for (const p of activePlayers) {
    let charge = 0;
    if (picked.kind === "percent_wealth" && picked.rate) {
      const ownedIds = getPlayerPropertyIds(nextState, p.id);
      const assetTotal = ownedIds.reduce((sum, id) => {
        const def = propertyById.get(id);
        const ps = nextState.propertyStates[id];
        return sum + (def && ps ? calculatePropertyInvestmentCost(def, ps.housingLevel) : 0);
      }, 0);
      charge = roundHalfUpTo1000((p.cash + assetTotal) * picked.rate);
    } else if (picked.kind === "island_fee" && picked.island && picked.amount) {
      const hasIslandAsset = getPlayerPropertyIds(nextState, p.id).some(
        (id) => propertyById.get(id)?.island === picked.island,
      );
      if (hasIslandAsset) {
        charge = picked.amount;
      }
    }

    const currentPlayerState = nextState.players.find((cand) => cand.id === p.id);
    const actualCharge = Math.min(currentPlayerState?.cash ?? 0, charge);
    if (actualCharge > 0) {
      const tx = applyFinancialTransaction(nextState, {
        id: `global-${minAllLap}-${picked.id}-${p.id}`,
        payerId: p.id,
        payeeId: "state",
        amount: actualCharge,
        reason: `global_event:${picked.id}`,
        source: `global-lap-${minAllLap}`,
      });
      if (tx.status === "applied") {
        nextState = tx.state;
        impacts.push({ playerId: p.id, playerName: p.name, amount: actualCharge });
      }
    }
  }

  const impactSummary =
    impacts.length > 0
      ? impacts
          .map((imp) => `${imp.playerName} −Rp${imp.amount.toLocaleString("id-ID")}`)
          .join(", ")
      : "Tidak ada pemain terdampak langsung.";

  return {
    ...nextState,
    globalEventHistory: {
      ...nextState.globalEventHistory,
      [picked.id]: minAllLap,
    },
    lastGlobalEvent: {
      id: `ge-${minAllLap}-${picked.id}-${nextState.revision}`,
      eventId: picked.id,
      title: picked.title,
      description: picked.description,
      allPlayerLap: minAllLap,
      impacts,
    },
    logs: [
      ...nextState.logs,
      createLog(
        nextState,
        `[EVENT PUTARAN ${minAllLap}] ${picked.title}: ${picked.description} (${impactSummary})`,
      ),
    ],
  };
}

function finishTurnRotation(
  state: GameState,
  skipDepth = 0,
  random: RandomSource = Math.random,
): GameState {
  const withEvent =
    skipDepth === 0 ? maybeTriggerGlobalRoundEvent(state, random) : state;
  const nextIndex = nextEligiblePlayerIndex(withEvent);
  if (nextIndex === null) {
    const runnerUpId =
      withEvent.eliminatedOrder[withEvent.eliminatedOrder.length - 1] ?? null;
    const runnerUp = withEvent.players.find((p) => p.id === runnerUpId);
    return {
      ...withEvent,
      dice: null,
      startBuildAvailable: false,
      pendingMovement: null,
      phase: "finished",
      winnerId: "state",
      runnerUpId,
      endReason: "all_players_bankrupt",
      logs: [
        ...withEvent.logs,
        createLog(
          withEvent,
          runnerUp
            ? `Seluruh pemain bangkrut. Negara menang. Juara kedua: ${runnerUp.name}.`
            : "Seluruh pemain bangkrut. Negara menang.",
        ),
      ],
    };
  }

  const completedRound = nextIndex <= withEvent.currentPlayerIndex;
  const nextTurnNumber = completedRound
    ? withEvent.turnNumber + 1
    : withEvent.turnNumber;
  const nextPlayer = withEvent.players[nextIndex];
  const skipped = nextPlayer.skippedTurns ?? 0;
  if (skipped > 0 && skipDepth < withEvent.players.length) {
    const decremented: GameState = {
      ...withEvent,
      currentPlayerIndex: nextIndex,
      turnNumber: nextTurnNumber,
      players: withEvent.players.map((p) =>
        p.id === nextPlayer.id ? { ...p, skippedTurns: skipped - 1 } : p,
      ),
      logs: [
        ...withEvent.logs,
        createLog(
          { ...withEvent, turnNumber: nextTurnNumber },
          `${nextPlayer.name} melewatkan 1 giliran akibat efek kartu.`,
        ),
      ],
    };
    return finishTurnRotation(decremented, skipDepth + 1, random);
  }
  return {
    ...withEvent,
    currentPlayerIndex: nextIndex,
    turnNumber: nextTurnNumber,
    dice: null,
    startBuildAvailable: false,
    pendingMovement: null,
    phase: nextPlayer.status === "jailed"
      ? "awaiting_prison_turn"
      : "awaiting_roll",
    logs: [
      ...withEvent.logs,
      createLog(
        { ...withEvent, turnNumber: nextTurnNumber },
        `Giliran berikutnya: ${nextPlayer.name}.`,
      ),
    ],
  };
}

function normalizePropertyKey(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

const propertyByKey = new Map<string, PropertyDefinition>(
  properties.map((property) => [normalizePropertyKey(property.name), property]),
);

const propertyById = new Map<string, PropertyDefinition>(
  properties.map((property) => [property.id, property]),
);

export function getPropertyDefinitionForTile(
  tileIndex: number,
): PropertyDefinition | null {
  const tile = board[tileIndex];
  if (!tile || tile.type !== "property") {
    return null;
  }
  return propertyByKey.get(normalizePropertyKey(tile.name)) ?? null;
}

export function getPropertyRent(
  definition: PropertyDefinition,
  housingLevel: number,
): number {
  if (housingLevel <= 0) return definition.rent.empty;
  if (housingLevel === 1) return definition.rent.subsidy1;
  if (housingLevel === 2) return definition.rent.subsidy2;
  return definition.rent.okb;
}

function getPostDestinationPhase(state: GameState): GameState["phase"] {
  return state.dice?.[0] === state.dice?.[1]
    ? "resolving_doubles_destiny"
    : "awaiting_end_turn";
}

export function calculatePropertyInvestmentCost(
  definition: PropertyDefinition,
  housingLevel: number,
): number {
  let total = definition.price;
  const subsidyCount =
    housingLevel >= OKB_HOUSING_LEVEL
      ? MAX_SUBSIDY_HOUSES
      : Math.min(MAX_SUBSIDY_HOUSES, Math.max(0, housingLevel));
  total += subsidyCount * definition.buildingCost.subsidy;
  if (housingLevel >= OKB_HOUSING_LEVEL) {
    total += definition.buildingCost.okb;
  }
  return total;
}

export function calculateAssetLiquidationValue(
  definition: PropertyDefinition,
  propertyState: PropertyState,
  mode: "house" | "property",
): number {
  if (mode === "house") {
    if (propertyState.housingLevel >= OKB_HOUSING_LEVEL) {
      return Math.floor(definition.buildingCost.okb * LIQUIDATION_RATE);
    }
    if (propertyState.housingLevel >= 1) {
      return Math.floor(definition.buildingCost.subsidy * LIQUIDATION_RATE);
    }
    return 0;
  }
  return Math.floor(
    calculatePropertyInvestmentCost(definition, propertyState.housingLevel) *
      LIQUIDATION_RATE,
  );
}

export function getBuildablePropertyIds(
  state: GameState,
  player: Player,
): string[] {
  return Object.values(state.propertyStates)
    .filter((ps) => {
      if (ps.owner.kind !== "player" || ps.owner.playerId !== player.id) {
        return false;
      }
      if (ps.isConvertedTol) return false;
      if (ps.housingLevel < MAX_SUBSIDY_HOUSES) return true;
      if (ps.housingLevel === MAX_SUBSIDY_HOUSES) {
        return (ps.builtSecondSubsidyAtLap ?? 0) < player.completedLaps;
      }
      return false;
    })
    .map((ps) => ps.propertyId);
}

export function getTolDestinations(
  state: GameState,
  excludeTileIndex: number,
): number[] {
  const destinations: number[] = [];
  for (const tile of board) {
    if (tile.index === excludeTileIndex) continue;
    if (tile.type === "toll") {
      destinations.push(tile.index);
      continue;
    }
    if (tile.type === "property") {
      const def = getPropertyDefinitionForTile(tile.index);
      if (def && state.propertyStates[def.id]?.isConvertedTol) {
        destinations.push(tile.index);
      }
    }
  }
  return destinations;
}

function getDisasterSeverity(die: number): DisasterSeverity {
  if (die >= 5) return "light";
  if (die >= 3) return "medium";
  return "brutal";
}

function drawCardFromDeck(
  state: GameState,
  deckKey: "disaster" | "destiny",
  random: RandomSource,
): { cardId: string; state: GameState } | null {
  const deck = state.decks[deckKey];
  let drawPile = [...deck.drawPile];
  let discardPile = [...deck.discardPile];

  if (drawPile.length === 0) {
    if (discardPile.length === 0) return null;
    drawPile = shuffleIds(discardPile, random);
    discardPile = [];
  }

  const cardId = drawPile.shift();
  if (!cardId) return null;

  return {
    cardId,
    state: {
      ...state,
      decks: {
        ...state.decks,
        [deckKey]: {
          drawPile,
          discardPile: [...discardPile, cardId],
        },
      },
    },
  };
}

function resolveAccountTarget(
  state: GameState,
  actorId: PlayerId,
  recipient: DisasterRecipient | DestinyRecipient,
): AccountId | null {
  if (!recipient || recipient === "state" || recipient === "bank") {
    return "state";
  }
  const activeOthers = state.players.filter(
    (p) => p.id !== actorId && p.status !== "bankrupt",
  );
  if (activeOthers.length === 0) return null;

  if (recipient === "next_player") {
    const actorIdx = findPlayerIndex(state, actorId);
    for (let offset = 1; offset < state.players.length; offset += 1) {
      const candidate =
        state.players[(actorIdx + offset) % state.players.length];
      if (candidate.status !== "bankrupt" && candidate.id !== actorId) {
        return candidate.id;
      }
    }
    return null;
  }

  if (recipient === "richest_player") {
    return activeOthers.reduce((best, curr) =>
      curr.cash > best.cash ? curr : best,
    ).id;
  }

  if (recipient === "player_with_least_money") {
    return activeOthers.reduce((best, curr) =>
      curr.cash < best.cash ? curr : best,
    ).id;
  }

  return null;
}

function sendPlayerToJail(
  state: GameState,
  playerId: PlayerId,
  reasonLog: string,
): GameState {
  const players = state.players.map((p) =>
    p.id === playerId
      ? {
          ...p,
          position: JAIL_TILE_INDEX,
          status: "jailed" as const,
          prison: { turnsRemaining: 3 },
        }
      : p,
  );
  return {
    ...state,
    players,
    logs: [...state.logs, createLog(state, reasonLog)],
  };
}

function mapCardDestinationIndex(dest: string | null): number | null {
  if (!dest) return null;
  if (dest === "penjara") return JAIL_TILE_INDEX;
  if (dest === "pengadilan") {
    return board.find((t) => t.type === "court")?.index ?? 27;
  }
  if (dest === "parkiran_pungli" || dest === "parkiran") {
    return PUNGLI_TILE_INDEX;
  }
  return null;
}

function applyChargeWithDistress(
  state: GameState,
  payerId: PlayerId,
  payeeId: AccountId,
  amount: number,
  reason: string,
  source: string,
  paidLog: string,
  shortfallLog: (shortfall: number) => string,
): { applied: boolean; state: GameState } {
  if (amount <= 0) {
    return { applied: true, state };
  }
  const txResult = applyFinancialTransaction(state, {
    id: `${reason}-${state.revision}-${payerId}-${source}`,
    payerId,
    payeeId,
    amount,
    reason,
    source,
  });
  if (txResult.status === "applied") {
    return {
      applied: true,
      state: {
        ...txResult.state,
        logs: [...txResult.state.logs, createLog(txResult.state, paidLog)],
      },
    };
  }
  return {
    applied: false,
    state: {
      ...txResult.state,
      logs: [
        ...txResult.state.logs,
        createLog(txResult.state, shortfallLog(txResult.shortfall)),
      ],
    },
  };
}

function drawDisasterCardPending(
  state: GameState,
  player: Player,
  actionId: string,
  random: RandomSource,
): GameState {
  const drawn = drawCardFromDeck(state, "disaster", random);
  if (!drawn) {
    return { ...state, phase: getPostDestinationPhase(state) };
  }
  const nextState = drawn.state;
  const card = disasterById.get(drawn.cardId);
  if (!card) {
    return { ...nextState, phase: getPostDestinationPhase(nextState) };
  }

  return {
    ...nextState,
    pendingDecision: {
      id: `disaster-die-${nextState.revision}-${card.id}`,
      actorId: player.id,
      kind: "roll_disaster_die",
      optionIds: ["roll_disaster_die"],
      source: actionId,
      cardId: card.id,
      cardTitle: card.title,
      cardDeck: "disaster",
    },
    lastDrawnCard: {
      id: `card-${nextState.revision}-${card.id}-pending`,
      deck: "disaster",
      cardId: card.id,
      title: card.title,
      subtypeLabel: "Musibah · Lempar Dadu Nasib (1d6)",
      variant: "disaster-pending",
      description:
        "Lempar dadu nasib 1–6 untuk menentukan dampak: 5–6 Ringan, 3–4 Sedang, 1–2 Brutal.",
      playerId: player.id,
      playerName: player.name,
      awaitingDieRoll: true,
      disasterTiers: {
        light: card.effects.light.description,
        medium: card.effects.medium.description,
        brutal: card.effects.brutal.description,
      },
      revision: nextState.revision + 1,
    },
    logs: [
      ...nextState.logs,
      createLog(
        nextState,
        `${player.name} menarik Musibah "${card.title}" — lempar dadu nasib untuk menentukan tingkat dampak.`,
      ),
    ],
  };
}

function executeDisasterCard(
  state: GameState,
  player: Player,
  actionId: string,
  random: RandomSource,
  forcedCardId?: string,
  forcedDie?: number,
): GameState {
  let nextState = state;
  let cardId = forcedCardId;
  if (!cardId) {
    const drawn = drawCardFromDeck(state, "disaster", random);
    if (!drawn) {
      return { ...state, phase: getPostDestinationPhase(state) };
    }
    nextState = drawn.state;
    cardId = drawn.cardId;
  }
  const card = disasterById.get(cardId);
  if (!card) {
    return { ...nextState, phase: getPostDestinationPhase(nextState) };
  }

  const die =
    forcedDie !== undefined && forcedDie >= 1 && forcedDie <= 6
      ? forcedDie
      : rollDie(random);
  const severity = getDisasterSeverity(die);
  const effect: DisasterEffect = card.effects[severity];
  const severityLabel =
    severity === "light" ? "Ringan" : severity === "medium" ? "Sedang" : "Brutal";

  const severityVariant: DrawnCardVariant =
    severity === "light"
      ? "disaster-light"
      : severity === "medium"
        ? "disaster-medium"
        : "disaster-brutal";

  nextState = {
    ...nextState,
    lastDrawnCard: {
      id: `card-${nextState.revision}-${card.id}-die-${die}`,
      deck: "disaster",
      cardId: card.id,
      title: card.title,
      subtypeLabel: `Musibah · ${severityLabel} (Dadu ${die})`,
      variant: severityVariant,
      description: effect.description,
      playerId: player.id,
      playerName: player.name,
      dieRoll: die,
      awaitingDieRoll: false,
      disasterTiers: {
        light: card.effects.light.description,
        medium: card.effects.medium.description,
        brutal: card.effects.brutal.description,
      },
      revision: nextState.revision + 1,
    },
    logs: [
      ...nextState.logs,
      createLog(
        nextState,
        `${player.name} melempar dadu nasib ${die} (${severityLabel}) untuk Musibah "${card.title}": ${effect.description}`,
      ),
    ],
  };

  let effectiveAction: DisasterAction = effect.action;
  let effectiveAmount = effect.amount;
  let effectiveRecipient: DisasterRecipient = effect.recipient;

  if (effectiveAction === "convert_to_tol") {
    const ownedIds = getPlayerPropertyIds(nextState, player.id);
    if (ownedIds.length > 0) {
      const targetId = ownedIds[0];
      const def = propertyById.get(targetId);
      nextState = {
        ...nextState,
        propertyStates: {
          ...nextState.propertyStates,
          [targetId]: {
            propertyId: targetId,
            owner: { kind: "state" },
            housingLevel: 0,
            isConvertedTol: true,
          },
        },
        logs: [
          ...nextState.logs,
          createLog(
            nextState,
            `Properti ${def?.name ?? targetId} milik ${player.name} diambil alih menjadi jalur Tol negara!`,
          ),
        ],
      };
      return { ...nextState, phase: getPostDestinationPhase(nextState) };
    } else if (effect.fallback) {
      effectiveAction = effect.fallback.action;
      effectiveAmount = effect.fallback.amount;
      effectiveRecipient = effect.fallback.recipient;
    }
  }

  if (effectiveAction === "seize_property") {
    const ownedIds = getPlayerPropertyIds(nextState, player.id);
    if (ownedIds.length > 0) {
      const targetId = ownedIds[0];
      const def = propertyById.get(targetId);
      nextState = {
        ...nextState,
        propertyStates: {
          ...nextState.propertyStates,
          [targetId]: {
            propertyId: targetId,
            owner: { kind: "state" },
            housingLevel: 0,
          },
        },
        logs: [
          ...nextState.logs,
          createLog(
            nextState,
            `Properti ${def?.name ?? targetId} milik ${player.name} disita oleh negara.`,
          ),
        ],
      };
      if (effect.turnsLost > 0) {
    nextState = {
      ...nextState,
      players: nextState.players.map((p) =>
        p.id === player.id
          ? { ...p, skippedTurns: (p.skippedTurns ?? 0) + effect.turnsLost }
          : p,
      ),
    };
  }

  return { ...nextState, phase: getPostDestinationPhase(nextState) };
    } else if (effect.fallback) {
      effectiveAction = effect.fallback.action;
      effectiveAmount = effect.fallback.amount;
      effectiveRecipient = effect.fallback.recipient;
    }
  }

  if (effect.destination) {
    const destIdx = mapCardDestinationIndex(effect.destination);
    if (destIdx === null) {
      nextState = {
        ...nextState,
        logs: [
          ...nextState.logs,
          createLog(
            nextState,
            `Tujuan kartu Musibah "${effect.destination}" belum dipetakan (PENDING_RULEBOOK).`,
          ),
        ],
      };
    } else if (destIdx === JAIL_TILE_INDEX) {
      nextState = sendPlayerToJail(
        nextState,
        player.id,
        `${player.name} masuk Penjara karena kartu Musibah.`,
      );
    } else {
      nextState = {
        ...nextState,
        players: nextState.players.map((p) =>
          p.id === player.id ? { ...p, position: destIdx } : p,
        ),
        logs: [
          ...nextState.logs,
          createLog(
            nextState,
            `${player.name} dipindahkan ke ${board[destIdx]?.name ?? destIdx}.`,
          ),
        ],
      };
    }
  }

  if (effectiveRecipient === "all_other_players" && effectiveAmount > 0) {
    const others = nextState.players.filter(
      (p) => p.id !== player.id && p.status !== "bankrupt",
    );
    for (const other of others) {
      const res = applyChargeWithDistress(
        nextState,
        player.id,
        other.id,
        effectiveAmount,
        "disaster_pay_player",
        `${actionId}-${other.id}`,
        `${player.name} membayar Rp${effectiveAmount.toLocaleString("id-ID")} kepada ${other.name}.`,
        (sf) =>
          `${player.name} kekurangan dana Rp${sf.toLocaleString("id-ID")} untuk membayar ${other.name}.`,
      );
      nextState = res.state;
      if (!res.applied) {
        return nextState;
      }
    }
  } else if (effectiveAmount > 0) {
    const payee = resolveAccountTarget(nextState, player.id, effectiveRecipient);
    if (payee) {
      const res = applyChargeWithDistress(
        nextState,
        player.id,
        payee,
        effectiveAmount,
        "disaster_payment",
        actionId,
        `${player.name} membayar Rp${effectiveAmount.toLocaleString("id-ID")} akibat Musibah.`,
        (sf) =>
          `${player.name} kekurangan dana Rp${sf.toLocaleString("id-ID")} untuk kewajiban Musibah Rp${effectiveAmount.toLocaleString("id-ID")}.`,
      );
      nextState = res.state;
      if (!res.applied) {
        return nextState;
      }
    }
  }

  if (effect.turnsLost > 0) {
    nextState = {
      ...nextState,
      players: nextState.players.map((p) =>
        p.id === player.id
          ? { ...p, skippedTurns: (p.skippedTurns ?? 0) + effect.turnsLost }
          : p,
      ),
    };
  }

  return { ...nextState, phase: getPostDestinationPhase(nextState) };
}

function executeDestinyEffectTree(
  state: GameState,
  player: Player,
  effect: DestinyEffect,
  actionId: string,
  random: RandomSource,
): GameState {
  if (effect.kind === "conditional") {
    const ownedCount = getPlayerPropertyIds(state, player.id).length;
    const cond = effect.condition;
    let passed = false;
    if (cond.subject === "property_count" && cond.operator === "greater_than") {
      passed = ownedCount > (cond.value ?? 0);
    } else if (
      cond.subject === "player_with_more_money" &&
      cond.operator === "exists"
    ) {
      passed = state.players.some(
        (p) =>
          p.id !== player.id && p.status !== "bankrupt" && p.cash > player.cash,
      );
    }
    const branch = passed ? effect.then : effect.else;
    return branch
      ? executeDestinyEffectTree(state, player, branch, actionId, random)
      : state;
  }

  if (effect.kind === "probability") {
    const die = rollDie(random);
    const branch = die % 2 === 0 ? effect.even : effect.odd;
    const next = {
      ...state,
      logs: [
        ...state.logs,
        createLog(
          state,
          `${player.name} melempar dadu Takdir: ${die} (${die % 2 === 0 ? "Genap" : "Ganjil"}).`,
        ),
      ],
    };
    return executeDestinyEffectTree(next, player, branch, actionId, random);
  }

  if (effect.action === "none") return state;

  if (effect.action === "gain_money" && effect.amount > 0) {
    const payer = resolveAccountTarget(state, player.id, effect.recipient) ?? "state";
    if (payer === "state") {
      const tx = applyFinancialTransaction(state, {
        id: `destiny-gain-${state.revision}-${player.id}`,
        payerId: "state",
        payeeId: player.id,
        amount: effect.amount,
        reason: "destiny_gain",
        source: actionId,
      });
      if (tx.status === "applied") {
        return {
          ...tx.state,
          logs: [
            ...tx.state.logs,
            createLog(
              tx.state,
              `${player.name} menerima Rp${effect.amount.toLocaleString("id-ID")} dari kartu Takdir.`,
            ),
          ],
        };
      }
    } else {
      const payerPlayer = state.players.find((p) => p.id === payer);
      const actualAmount = Math.min(effect.amount, payerPlayer?.cash ?? 0);
      if (actualAmount > 0) {
        const tx = applyFinancialTransaction(state, {
          id: `destiny-transfer-${state.revision}-${payer}`,
          payerId: payer,
          payeeId: player.id,
          amount: actualAmount,
          reason: "destiny_transfer",
          source: actionId,
        });
        if (tx.status === "applied") {
          return {
            ...tx.state,
            logs: [
              ...tx.state.logs,
              createLog(
                tx.state,
                `${player.name} menerima Rp${actualAmount.toLocaleString("id-ID")} dari ${payerPlayer?.name ?? payer}.`,
              ),
            ],
          };
        }
      }
    }
    return state;
  }

  if (
    (effect.action === "lose_money" || effect.action === "pay_player") &&
    effect.amount > 0
  ) {
    let nextState = state;
    if (effect.recipient === "all_other_players") {
      const others = nextState.players.filter(
        (p) => p.id !== player.id && p.status !== "bankrupt",
      );
      for (const other of others) {
        const res = applyChargeWithDistress(
          nextState,
          player.id,
          other.id,
          effect.amount,
          "destiny_payment",
          actionId,
          `${player.name} membayar Rp${effect.amount.toLocaleString("id-ID")} ke ${other.name} (Patungan).`,
          (sf) =>
            `${player.name} kekurangan dana Rp${sf.toLocaleString("id-ID")} untuk Patungan Rp${effect.amount.toLocaleString("id-ID")}.`,
        );
        nextState = res.state;
        if (nextState.pendingPayment) return nextState;
      }
    } else {
      const payee = resolveAccountTarget(nextState, player.id, effect.recipient) ?? "state";
      const res = applyChargeWithDistress(
        nextState,
        player.id,
        payee,
        effect.amount,
        "destiny_payment",
        actionId,
        `${player.name} membayar Rp${effect.amount.toLocaleString("id-ID")} dari kartu Takdir.`,
        (sf) =>
          `${player.name} kekurangan dana Rp${sf.toLocaleString("id-ID")} untuk kewajiban Takdir Rp${effect.amount.toLocaleString("id-ID")}.`,
      );
      nextState = res.state;
    }
    if (effect.turnsLost > 0 && !nextState.pendingPayment) {
      nextState = {
        ...nextState,
        players: nextState.players.map((p) =>
          p.id === player.id
            ? { ...p, skippedTurns: (p.skippedTurns ?? 0) + effect.turnsLost }
            : p,
        ),
      };
    }
    return nextState;
  }

  if (effect.turnsLost > 0) {
    return {
      ...state,
      players: state.players.map((p) =>
        p.id === player.id
          ? { ...p, skippedTurns: (p.skippedTurns ?? 0) + effect.turnsLost }
          : p,
      ),
    };
  }

  if (effect.action === "move_to") {
    const destIdx = mapCardDestinationIndex(effect.destination);
    if (destIdx === null) {
      return {
        ...state,
        logs: [
          ...state.logs,
          createLog(
            state,
            `Tujuan kartu Takdir "${effect.destination ?? ""}" belum dipetakan (PENDING_RULEBOOK).`,
          ),
        ],
      };
    }
    return {
      ...state,
      players: state.players.map((p) =>
        p.id === player.id ? { ...p, position: destIdx } : p,
      ),
      logs: [
        ...state.logs,
        createLog(
          state,
          `${player.name} dipindahkan ke ${board[destIdx]?.name ?? destIdx}.`,
        ),
      ],
    };
  }

  return state;
}

function describeDestinyBranch(effect: DestinyEffect): string {
  if (effect.kind !== "action") return "Efek lanjutan";
  if (effect.action === "none") return "Tidak terjadi apa-apa";
  if (effect.action === "gain_money") {
    return `Terima Rp${effect.amount.toLocaleString("id-ID")}`;
  }
  if (effect.action === "lose_money" || effect.action === "pay_player") {
    return `Bayar Rp${effect.amount.toLocaleString("id-ID")}`;
  }
  if (effect.action === "move_to") {
    return `Pindah ke ${effect.destination ?? "tujuan"}`;
  }
  return "Efek khusus";
}

function executeDestinyCard(
  state: GameState,
  player: Player,
  actionId: string,
  random: RandomSource,
  nextPhaseOverride?: GameState["phase"],
  forcedCardId?: string,
  forcedDie?: number,
): GameState {
  let nextState = state;
  let cardId = forcedCardId;
  if (!cardId) {
    const drawn = drawCardFromDeck(state, "destiny", random);
    if (!drawn) {
      return {
        ...state,
        phase: nextPhaseOverride ?? getPostDestinationPhase(state),
      };
    }
    nextState = drawn.state;
    cardId = drawn.cardId;
  }
  const card = destinyById.get(cardId);
  if (!card) {
    return {
      ...nextState,
      phase: nextPhaseOverride ?? getPostDestinationPhase(nextState),
    };
  }

  const DESTINY_TYPE_LABELS: Record<DestinyCard["type"], string> = {
    good: "Takdir · Berkah",
    bad: "Takdir · Cobaan",
    conditional: "Takdir · Syarat",
    probability: "Takdir · Peluang",
    item: "Takdir · Item",
    instant: "Takdir · Instan",
  };

  // Kartu Takdir peluang (ganjil/genap) menunggu lemparan 1 dadu nasib dari pemain
  if (card.effect.kind === "probability" && forcedCardId === undefined) {
    return {
      ...nextState,
      pendingDecision: {
        id: `destiny-die-${nextState.revision}-${card.id}`,
        actorId: player.id,
        kind: "roll_destiny_die",
        optionIds: ["roll_destiny_die"],
        source: actionId,
        cardId: card.id,
        cardTitle: card.title,
        cardDeck: "destiny",
      },
      lastDrawnCard: {
        id: `card-${nextState.revision}-${card.id}-pending`,
        deck: "destiny",
        cardId: card.id,
        title: card.title,
        subtypeLabel: "Takdir · Peluang (Lempar 1 Dadu)",
        variant: "probability",
        description: card.description,
        playerId: player.id,
        playerName: player.name,
        awaitingDieRoll: true,
        destinyTiers: {
          even: describeDestinyBranch(card.effect.even),
          odd: describeDestinyBranch(card.effect.odd),
        },
        revision: nextState.revision + 1,
      },
      logs: [
        ...nextState.logs,
        createLog(
          nextState,
          `${player.name} menarik Takdir "${card.title}" — lempar satu dadu untuk menentukan nasib (Genap/Ganjil).`,
        ),
      ],
    };
  }

  if (card.effect.kind === "probability") {
    const die =
      forcedDie !== undefined && forcedDie >= 1 && forcedDie <= 6
        ? forcedDie
        : rollDie(random);
    const isEven = die % 2 === 0;
    const branch = isEven ? card.effect.even : card.effect.odd;
    nextState = {
      ...nextState,
      lastDrawnCard: {
        id: `card-${nextState.revision}-${card.id}-die-${die}`,
        deck: "destiny",
        cardId: card.id,
        title: card.title,
        subtypeLabel: `Takdir · ${isEven ? "Genap" : "Ganjil"} (Dadu ${die})`,
        variant: "probability",
        description: card.description,
        playerId: player.id,
        playerName: player.name,
        dieRoll: die,
        awaitingDieRoll: false,
        destinyTiers: {
          even: describeDestinyBranch(card.effect.even),
          odd: describeDestinyBranch(card.effect.odd),
        },
        revision: nextState.revision + 1,
      },
      logs: [
        ...nextState.logs,
        createLog(
          nextState,
          `${player.name} melempar dadu Takdir "${card.title}": ${die} (${isEven ? "Genap" : "Ganjil"}).`,
        ),
      ],
    };
    nextState = executeDestinyEffectTree(nextState, player, branch, actionId, random);
    return nextState.pendingPayment
      ? nextState
      : {
          ...nextState,
          phase: nextPhaseOverride ?? getPostDestinationPhase(nextState),
        };
  }

  nextState = {
    ...nextState,
    lastDrawnCard: {
      id: `card-${nextState.revision}-${card.id}`,
      deck: "destiny",
      cardId: card.id,
      title: card.title,
      subtypeLabel: DESTINY_TYPE_LABELS[card.type],
      variant: card.type,
      description: card.description,
      playerId: player.id,
      playerName: player.name,
      revision: nextState.revision + 1,
    },
    logs: [
      ...nextState.logs,
      createLog(
        nextState,
        `${player.name} menarik Takdir "${card.title}": ${card.description}`,
      ),
    ],
  };

  if (card.type === "item") {
    nextState = {
      ...nextState,
      players: nextState.players.map((p) =>
        p.id === player.id
          ? { ...p, inventory: [...p.inventory, card.id] }
          : p,
      ),
    };
  } else {
    nextState = executeDestinyEffectTree(
      nextState,
      player,
      card.effect,
      actionId,
      random,
    );
  }

  if (nextState.pendingPayment) {
    return nextState;
  }
  return {
    ...nextState,
    phase: nextPhaseOverride ?? getPostDestinationPhase(nextState),
  };
}

function resolveTolTile(state: GameState, player: Player, actionId: string): GameState {
  const destinations = getTolDestinations(state, player.position);
  if (destinations.length === 0 || player.cash < TOLL_FEE) {
    return {
      ...state,
      phase: getPostDestinationPhase(state),
      logs: [
        ...state.logs,
        createLog(
          state,
          `${player.name} berada di Tol namun memilih tidak berpindah.`,
        ),
      ],
    };
  }
  return {
    ...state,
    pendingDecision: {
      id: `tol-${state.revision}-${player.position}`,
      actorId: player.id,
      kind: "use_tol",
      optionIds: ["use_tol", "skip_tol"],
      source: actionId,
      tileIndex: player.position,
      price: TOLL_FEE,
      tolDestinations: destinations,
    },
  };
}

function resolveDestinationTile(
  state: GameState,
  actionId: string,
  random: RandomSource,
): GameState {
  const player = state.players[state.currentPlayerIndex];
  if (!player) {
    return {
      ...state,
      phase: getPostDestinationPhase(state),
    };
  }

  const tile = board[player.position];
  if (!tile) {
    return { ...state, phase: getPostDestinationPhase(state) };
  }

  if (tile.type === "tax") {
    const ownedCount = getPlayerPropertyIds(state, player.id).length;
    const taxAmount = ownedCount * ANNUAL_TAX_PER_LAND;
    if (taxAmount === 0) {
      return {
        ...state,
        phase: getPostDestinationPhase(state),
        logs: [
          ...state.logs,
          createLog(
            state,
            `${player.name} tiba di Pajak Tahunan tanpa tanah milik (pajak Rp0).`,
          ),
        ],
      };
    }
    const res = applyChargeWithDistress(
      state,
      player.id,
      "state",
      taxAmount,
      "annual_tax",
      actionId,
      `${player.name} membayar Pajak Tahunan Rp${taxAmount.toLocaleString("id-ID")} (${ownedCount} tanah).`,
      (sf) =>
        `${player.name} kekurangan dana Rp${sf.toLocaleString("id-ID")} untuk Pajak Tahunan Rp${taxAmount.toLocaleString("id-ID")}.`,
    );
    return res.applied
      ? { ...res.state, phase: getPostDestinationPhase(res.state) }
      : res.state;
  }

  if (tile.type === "pungli") {
    const bandung = state.propertyStates["bandung"];
    const hasBandung =
      bandung?.owner.kind === "player" && bandung.owner.playerId === player.id;
    if (hasBandung) {
      return {
        ...state,
        phase: getPostDestinationPhase(state),
        logs: [
          ...state.logs,
          createLog(
            state,
            `${player.name} bebas dari Parkiran Pungli karena memiliki Bandung.`,
          ),
        ],
      };
    }
    if (player.inventory.includes("30")) {
      return {
        ...state,
        pendingDecision: {
          id: `shortcut-${state.revision}-${player.id}`,
          actorId: player.id,
          kind: "use_shortcut_ticket",
          optionIds: ["use_shortcut", "skip_shortcut"],
          source: actionId,
          tileIndex: player.position,
          cardId: "30",
          cardTitle: "Tiket Jalan Pintas",
          cardDescription:
            "Anda berhenti di Parkiran Pungli dengan Tiket Jalan Pintas! Pilih destinasi petak mana saja selain Parkiran Pungli.",
        },
      };
    }
    if (player.inventory.includes("41")) {
      return {
        ...state,
        pendingDecision: {
          id: `pungli-exempt-${state.revision}-${player.id}`,
          actorId: player.id,
          kind: "use_pungli_exemption",
          optionIds: ["use_exemption", "skip_exemption"],
          source: actionId,
          tileIndex: player.position,
          cardId: "41",
          cardTitle: "Bebas Parkir",
          cardDescription:
            "Gunakan kartu Bebas Parkir untuk menghindari pungutan Parkiran Pungli Rp500.000 ke negara.",
        },
      };
    }
    const res = applyChargeWithDistress(
      state,
      player.id,
      "state",
      PUNGLI_FEE,
      "pungli",
      actionId,
      `${player.name} membayar Parkiran Pungli Rp${PUNGLI_FEE.toLocaleString("id-ID")} ke negara.`,
      (sf) =>
        `${player.name} kekurangan dana Rp${sf.toLocaleString("id-ID")} untuk Parkiran Pungli Rp${PUNGLI_FEE.toLocaleString("id-ID")}.`,
    );
    return res.applied
      ? { ...res.state, phase: getPostDestinationPhase(res.state) }
      : res.state;
  }

  if (tile.type === "ticket") {
    const res = applyChargeWithDistress(
      state,
      player.id,
      "state",
      TICKET_FINE,
      "ticket_fine",
      actionId,
      `${player.name} membayar denda Tilang Rp${TICKET_FINE.toLocaleString("id-ID")}.`,
      (sf) =>
        `${player.name} kekurangan dana Rp${sf.toLocaleString("id-ID")} untuk denda Tilang Rp${TICKET_FINE.toLocaleString("id-ID")}.`,
    );
    return res.applied
      ? { ...res.state, phase: getPostDestinationPhase(res.state) }
      : res.state;
  }

  if (tile.type === "court") {
    const die = rollDie(random);
    if (die >= 5) {
      const tx = applyFinancialTransaction(state, {
        id: `court-win-${state.revision}-${player.id}`,
        payerId: "state",
        payeeId: player.id,
        amount: COURT_WIN_COMPENSATION,
        reason: "court_compensation",
        source: actionId,
      });
      const next = tx.status === "applied" ? tx.state : state;
      return {
        ...next,
        phase: getPostDestinationPhase(next),
        logs: [
          ...next.logs,
          createLog(
            next,
            `${player.name} menang Pengadilan (dadu ${die}) dan menerima kompensasi Rp${COURT_WIN_COMPENSATION.toLocaleString("id-ID")}.`,
          ),
        ],
      };
    }
    if (die >= 3) {
      const jailedState = sendPlayerToJail(
        state,
        player.id,
        `${player.name} divonis Pengadilan (dadu ${die}): masuk Lapas dan denda Rp${COURT_FINE.toLocaleString("id-ID")}.`,
      );
      const res = applyChargeWithDistress(
        jailedState,
        player.id,
        "state",
        COURT_FINE,
        "court_fine",
        actionId,
        `${player.name} membayar denda Pengadilan Rp${COURT_FINE.toLocaleString("id-ID")}.`,
        (sf) =>
          `${player.name} kekurangan dana Rp${sf.toLocaleString("id-ID")} untuk denda Pengadilan Rp${COURT_FINE.toLocaleString("id-ID")}.`,
      );
      return res.applied
        ? { ...res.state, phase: getPostDestinationPhase(res.state) }
        : res.state;
    }
    // 1-2: masuk Lapas & 50% uang tunai disita negara
    const seizure = Math.floor(player.cash * 0.5);
    let seizedState = sendPlayerToJail(
      state,
      player.id,
      `${player.name} divonis Pengadilan (dadu ${die}): masuk Lapas dan 50% uang tunai disita negara.`,
    );
    if (seizure > 0) {
      const tx = applyFinancialTransaction(seizedState, {
        id: `court-seize-${state.revision}-${player.id}`,
        payerId: player.id,
        payeeId: "state",
        amount: seizure,
        reason: "court_cash_seizure",
        source: actionId,
      });
      if (tx.status === "applied") {
        seizedState = tx.state;
      }
    }
    return {
      ...seizedState,
      phase: getPostDestinationPhase(seizedState),
    };
  }

  if (tile.type === "toll") {
    return resolveTolTile(state, player, actionId);
  }

  if (tile.type === "disaster") {
    return {
      ...state,
      pendingDecision: {
        id: `draw-disaster-${state.revision}-${player.position}`,
        actorId: player.id,
        kind: "draw_card",
        optionIds: ["draw_card"],
        source: actionId,
        tileIndex: player.position,
        cardDeck: "disaster",
      },
      logs: [
        ...state.logs,
        createLog(
          state,
          `${player.name} berhenti di petak Musibah dan perlu mengambil 1 kartu Musibah.`,
        ),
      ],
    };
  }

  if (tile.type === "destiny") {
    return {
      ...state,
      pendingDecision: {
        id: `draw-destiny-${state.revision}-${player.position}`,
        actorId: player.id,
        kind: "draw_card",
        optionIds: ["draw_card"],
        source: actionId,
        tileIndex: player.position,
        cardDeck: "destiny",
      },
      logs: [
        ...state.logs,
        createLog(
          state,
          `${player.name} berhenti di petak Takdir dan perlu mengambil 1 kartu Takdir.`,
        ),
      ],
    };
  }

  const definition = getPropertyDefinitionForTile(player.position);
  if (!definition) {
    return {
      ...state,
      phase: getPostDestinationPhase(state),
    };
  }

  const propertyState = state.propertyStates[definition.id] ?? {
    propertyId: definition.id,
    owner: { kind: "unowned" as const },
    housingLevel: 0,
  };

  if (propertyState.isConvertedTol) {
    return resolveTolTile(state, player, actionId);
  }

  if (propertyState.owner.kind === "unowned") {
    if (player.cash < definition.price) {
      return {
        ...state,
        phase: getPostDestinationPhase(state),
        logs: [
          ...state.logs,
          createLog(
            state,
            `${player.name} mendarat di ${definition.name} (Rp${definition.price.toLocaleString("id-ID")}), tetapi saldo tidak mencukupi untuk membeli.`,
          ),
        ],
      };
    }

    return {
      ...state,
      pendingDecision: {
        id: `buy-property-${state.revision}-${definition.id}`,
        actorId: player.id,
        kind: "buy_property",
        optionIds: ["buy", "skip"],
        source: actionId,
        propertyId: definition.id,
        tileIndex: player.position,
        price: definition.price,
      },
      logs: [
        ...state.logs,
        createLog(
          state,
          `${definition.name} tersedia seharga Rp${definition.price.toLocaleString("id-ID")}. Menunggu keputusan ${player.name}.`,
        ),
      ],
    };
  }

  // Sewa ke negara jika milik negara ATAU pemilik sedang dipenjara
  if (
    propertyState.owner.kind === "state" ||
    (propertyState.owner.kind === "player" &&
      propertyState.owner.playerId !== player.id)
  ) {
    const resolvedOwner =
      propertyState.owner.kind === "player"
        ? state.players.find(
            (candidate) =>
              propertyState.owner.kind === "player" &&
              candidate.id === propertyState.owner.playerId,
          )
        : undefined;
    const divertedToState =
      propertyState.owner.kind === "state" || resolvedOwner?.status === "jailed";
    const payeeId: AccountId = divertedToState
      ? "state"
      : (resolvedOwner?.id ?? "state");
    const ownerName = divertedToState
      ? "Negara"
      : (resolvedOwner?.name ?? payeeId);

    const rentAmount = getPropertyRent(definition, propertyState.housingLevel);
    const res = applyChargeWithDistress(
      state,
      player.id,
      payeeId,
      rentAmount,
      "property_rent",
      actionId,
      `${player.name} membayar sewa ${definition.name} sebesar Rp${rentAmount.toLocaleString("id-ID")} kepada ${ownerName}.`,
      (sf) =>
        `${player.name} kekurangan dana Rp${sf.toLocaleString("id-ID")} untuk membayar sewa ${definition.name} sebesar Rp${rentAmount.toLocaleString("id-ID")} kepada ${ownerName}.`,
    );
    return res.applied
      ? { ...res.state, phase: getPostDestinationPhase(res.state) }
      : res.state;
  }

  return {
    ...state,
    phase: getPostDestinationPhase(state),
  };
}

export function dispatchGameAction(
  state: GameState,
  action: GameAction,
  random: RandomSource = Math.random,
): GameState {
  if (state.processedActionIds.includes(action.id)) {
    throw new Error(`Aksi ${action.id} sudah diproses.`);
  }

  if (state.pendingPayment) {
    if (
      action.type !== "LIQUIDATE_ASSET" &&
      action.type !== "DECLARE_BANKRUPTCY"
    ) {
      throw new Error(
        "Pending decision atau payment harus diselesaikan terlebih dahulu.",
      );
    }
  } else if (state.pendingDecision) {
    const allowedByKind: Record<string, string[]> = {
      buy_property: ["BUY_PROPERTY", "SKIP_PROPERTY"],
      use_tol: ["USE_TOLL", "SKIP_TOLL"],
      use_protection_item: ["USE_PROTECTION_ITEM", "SKIP_PROTECTION_ITEM"],
      draw_card: ["DRAW_CARD"],
      roll_disaster_die: ["ROLL_DISASTER_DIE"],
      roll_destiny_die: ["ROLL_DESTINY_DIE"],
      use_shortcut_ticket: ["USE_SHORTCUT_TICKET", "SKIP_SHORTCUT_TICKET"],
      use_pungli_exemption: ["USE_PUNGLI_EXEMPTION", "SKIP_PUNGLI_EXEMPTION"],
    };
    const allowed = allowedByKind[state.pendingDecision.kind] ?? [];
    if (!allowed.includes(action.type)) {
      throw new Error(
        "Pending decision atau payment harus diselesaikan terlebih dahulu.",
      );
    }
  }

  let nextState: GameState;
  switch (action.type) {
    case "ROLL_DICE": {
      requirePhase(state, "awaiting_roll");
      if (
        action.dice.some(
          (value) => !Number.isInteger(value) || value < 1 || value > 6,
        )
      ) {
        throw new Error("Nilai dadu harus antara 1 dan 6.");
      }
      const player = state.players[state.currentPlayerIndex];
      if (!player || player.status !== "active") {
        throw new Error("Pemain saat ini tidak dapat melempar dadu.");
      }
      const isDouble = action.dice[0] === action.dice[1];
      nextState = {
        ...state,
        dice: action.dice,
        pendingMovement: {
          playerId: player.id,
          cause: "dice",
          steps: action.dice[0] + action.dice[1],
        },
        phase: "moving",
        logs: [
          ...state.logs,
          createLog(
            state,
            isDouble
              ? `${player.name} mendapat dadu kembar. Takdir diselesaikan setelah efek petak.`
              : `${player.name} memperoleh dadu ${action.dice[0]} dan ${action.dice[1]}.`,
          ),
        ],
      };
      break;
    }
    case "RESOLVE_MOVEMENT": {
      requirePhase(state, "moving");
      if (state.pendingMovement?.steps === undefined) {
        throw new Error("Tidak ada pergerakan yang menunggu resolusi.");
      }
      nextState = applyMovement(state, {
        playerId: state.pendingMovement.playerId,
        cause: state.pendingMovement.cause,
        steps: state.pendingMovement.steps,
        source: action.id,
      });
      nextState = {
        ...nextState,
        pendingMovement: null,
        phase: "resolving_start",
      };
      break;
    }
    case "ADVANCE_RESOLUTION": {
      switch (state.phase) {
        case "resolving_start":
          nextState = { ...state, phase: "resolving_housing" };
          break;
        case "resolving_housing":
          nextState = {
            ...state,
            startBuildAvailable: false,
            phase: "resolving_destination",
          };
          break;
        case "resolving_destination":
          nextState = resolveDestinationTile(state, action.id, random);
          break;
        case "resolving_doubles_destiny": {
          const player = state.players[state.currentPlayerIndex];
          nextState = player
            ? {
                ...state,
                pendingDecision: {
                  id: `draw-doubles-${state.revision}-${player.position}`,
                  actorId: player.id,
                  kind: "draw_card",
                  optionIds: ["draw_card"],
                  source: action.id,
                  tileIndex: player.position,
                  cardDeck: "destiny",
                },
                logs: [
                  ...state.logs,
                  createLog(
                    state,
                    `${player.name} melempar dadu kembar dan berhak mengambil 1 kartu Takdir.`,
                  ),
                ],
              }
            : { ...state, phase: "awaiting_end_turn" };
          break;
        }
        case "checking_game_over":
          nextState = finishTurnRotation(state, 0, random);
          break;
        default:
          throw new Error(
            `Tidak ada resolusi otomatis untuk fase ${state.phase}.`,
          );
      }
      break;
    }
    case "BUY_PROPERTY": {
      requirePhase(state, "resolving_destination");
      if (
        !state.pendingDecision ||
        state.pendingDecision.kind !== "buy_property" ||
        state.pendingDecision.propertyId !== action.propertyId
      ) {
        throw new Error("Tidak ada keputusan pembelian properti yang cocok.");
      }
      const player = state.players.find(
        (candidate) => candidate.id === state.pendingDecision?.actorId,
      );
      const definition = propertyById.get(action.propertyId);
      if (!player || !definition) {
        throw new Error("Pemain atau definisi properti tidak ditemukan.");
      }
      const currentPropertyState = state.propertyStates[definition.id];
      if (currentPropertyState && currentPropertyState.owner.kind !== "unowned") {
        throw new Error("Properti sudah dimiliki.");
      }
      const txResult = applyFinancialTransaction(state, {
        id: `buy-${state.revision}-${definition.id}`,
        payerId: player.id,
        payeeId: "state",
        amount: definition.price,
        reason: "buy_property",
        source: action.id,
      });
      if (txResult.status !== "applied") {
        throw new Error("Saldo pemain tidak mencukupi untuk membeli properti.");
      }
      const updatedState: GameState = {
        ...txResult.state,
        pendingDecision: null,
        propertyStates: {
          ...txResult.state.propertyStates,
          [definition.id]: {
            propertyId: definition.id,
            owner: { kind: "player", playerId: player.id },
            housingLevel: currentPropertyState?.housingLevel ?? 0,
          },
        },
        phase: getPostDestinationPhase(txResult.state),
      };
      nextState = {
        ...updatedState,
        logs: [
          ...updatedState.logs,
          createLog(
            updatedState,
            `${player.name} membeli properti ${definition.name} seharga Rp${definition.price.toLocaleString("id-ID")}.`,
          ),
        ],
      };
      break;
    }
    case "SKIP_PROPERTY": {
      requirePhase(state, "resolving_destination");
      if (
        !state.pendingDecision ||
        state.pendingDecision.kind !== "buy_property" ||
        state.pendingDecision.propertyId !== action.propertyId
      ) {
        throw new Error("Tidak ada keputusan pembelian properti yang cocok.");
      }
      const player = state.players.find(
        (candidate) => candidate.id === state.pendingDecision?.actorId,
      );
      const definition = propertyById.get(action.propertyId);
      const skippedState: GameState = {
        ...state,
        pendingDecision: null,
        phase: getPostDestinationPhase(state),
      };
      nextState = {
        ...skippedState,
        logs: [
          ...skippedState.logs,
          createLog(
            skippedState,
            `${player?.name ?? "Pemain"} melewati pembelian ${definition?.name ?? action.propertyId}.`,
          ),
        ],
      };
      break;
    }
    case "END_TURN":
      requirePhase(state, "awaiting_end_turn");
      nextState = { ...state, phase: "checking_game_over" };
      break;
    case "END_PRISON_TURN": {
      requirePhase(state, "awaiting_prison_turn");
      const player = state.players[state.currentPlayerIndex];
      if (!player || player.status !== "jailed") {
        nextState = { ...state, phase: "checking_game_over" };
        break;
      }
      const nextRemaining = Math.max(0, player.prison.turnsRemaining - 1);
      const released = nextRemaining === 0;
      nextState = {
        ...state,
        players: state.players.map((p) =>
          p.id === player.id
            ? released
              ? { ...p, status: "active" as const, prison: { turnsRemaining: 0 } }
              : { ...p, prison: { turnsRemaining: nextRemaining } }
            : p,
        ),
        phase: "checking_game_over",
        logs: [
          ...state.logs,
          createLog(
            state,
            released
              ? `${player.name} menyelesaikan masa tahanan di Lapas dan kini bebas.`
              : `${player.name} melewati giliran di Lapas (sisa ${nextRemaining} giliran).`,
          ),
        ],
      };
      break;
    }
    case "TELEPORT_PLAYER":
      requirePhase(state, "resolving_destination");
      nextState = applyMovement(state, {
        playerId: action.playerId,
        cause: "toll_teleport",
        destination: action.destination,
        source: action.source,
      });
      break;
    case "BUILD_HOUSE": {
      requirePhase(state, "resolving_housing");
      if (!state.startBuildAvailable) {
        throw new Error("Pembangunan hanya tersedia setelah melewati Start.");
      }
      const player = state.players[state.currentPlayerIndex];
      const definition = propertyById.get(action.propertyId);
      const propState = state.propertyStates[action.propertyId];
      if (!player || !definition || !propState) {
        throw new Error("Pemain atau properti tidak ditemukan.");
      }
      if (
        propState.owner.kind !== "player" ||
        propState.owner.playerId !== player.id
      ) {
        throw new Error("Anda bukan pemilik properti ini.");
      }
      if (propState.isConvertedTol) {
        throw new Error("Properti yang telah berubah menjadi Tol tidak dapat dibangun.");
      }
      if (propState.housingLevel >= OKB_HOUSING_LEVEL) {
        throw new Error("Properti sudah mencapai level Rumah OKB maksimum.");
      }

      const isUpgradeOkb = propState.housingLevel === MAX_SUBSIDY_HOUSES;
      if (
        isUpgradeOkb &&
        (propState.builtSecondSubsidyAtLap ?? 0) >= player.completedLaps
      ) {
        throw new Error(
          "Upgrade ke Rumah OKB hanya dapat dilakukan pada putaran berikutnya setelah Rumah Subsidi kedua dibangun.",
        );
      }

      const cost = isUpgradeOkb
        ? definition.buildingCost.okb
        : definition.buildingCost.subsidy;
      const tx = applyFinancialTransaction(state, {
        id: `build-${state.revision}-${definition.id}-${propState.housingLevel + 1}`,
        payerId: player.id,
        payeeId: "state",
        amount: cost,
        reason: isUpgradeOkb ? "upgrade_okb" : "build_subsidy",
        source: action.id,
      });
      if (tx.status !== "applied") {
        throw new Error("Saldo pemain tidak mencukupi untuk membangun rumah.");
      }
      const nextLevel = propState.housingLevel + 1;
      const updatedProp: PropertyState = {
        ...propState,
        housingLevel: nextLevel,
        builtSecondSubsidyAtLap:
          nextLevel === MAX_SUBSIDY_HOUSES
            ? player.completedLaps
            : propState.builtSecondSubsidyAtLap,
      };
      nextState = {
        ...tx.state,
        propertyStates: {
          ...tx.state.propertyStates,
          [definition.id]: updatedProp,
        },
        logs: [
          ...tx.state.logs,
          createLog(
            tx.state,
            `${player.name} membangun ${isUpgradeOkb ? "Rumah OKB" : `Rumah Subsidi ${nextLevel}`} di ${definition.name} seharga Rp${cost.toLocaleString("id-ID")}.`,
          ),
        ],
      };
      break;
    }
    case "FINISH_HOUSING":
      requirePhase(state, "resolving_housing");
      nextState = {
        ...state,
        startBuildAvailable: false,
        phase: "resolving_destination",
      };
      break;
    case "USE_TOLL": {
      requirePhase(state, "resolving_destination");
      if (
        !state.pendingDecision ||
        state.pendingDecision.kind !== "use_tol" ||
        !state.pendingDecision.tolDestinations?.includes(action.destination)
      ) {
        throw new Error("Tujuan Tol tidak valid.");
      }
      const player = state.players.find(
        (p) => p.id === state.pendingDecision?.actorId,
      );
      if (!player) {
        throw new Error("Pemain tidak ditemukan.");
      }
      const tx = applyFinancialTransaction(state, {
        id: `toll-${state.revision}-${player.id}-${action.destination}`,
        payerId: player.id,
        payeeId: "state",
        amount: TOLL_FEE,
        reason: "toll_usage",
        source: action.id,
      });
      if (tx.status !== "applied") {
        throw new Error("Saldo tidak cukup untuk menggunakan Tol.");
      }
      const moved = applyMovement(tx.state, {
        playerId: player.id,
        cause: "toll_teleport",
        destination: action.destination,
        source: action.id,
      });
      nextState = {
        ...moved,
        pendingDecision: null,
        phase: getPostDestinationPhase(moved),
      };
      break;
    }
    case "SKIP_TOLL": {
      requirePhase(state, "resolving_destination");
      if (!state.pendingDecision || state.pendingDecision.kind !== "use_tol") {
        throw new Error("Tidak ada keputusan Tol yang aktif.");
      }
      nextState = {
        ...state,
        pendingDecision: null,
        phase: getPostDestinationPhase(state),
      };
      break;
    }
    case "USE_PROTECTION_ITEM": {
      requirePhase(state, "resolving_destination");
      if (
        !state.pendingDecision ||
        state.pendingDecision.kind !== "use_protection_item"
      ) {
        throw new Error("Tidak ada keputusan item perlindungan yang aktif.");
      }
      const player = state.players.find(
        (p) => p.id === state.pendingDecision?.actorId,
      );
      if (!player || !player.inventory.includes(action.cardId)) {
        throw new Error("Item perlindungan tidak tersedia di inventaris pemain.");
      }
      const itemIdx = player.inventory.indexOf(action.cardId);
      const nextInventory = [...player.inventory];
      nextInventory.splice(itemIdx, 1);
      const card = destinyById.get(action.cardId);
      nextState = {
        ...state,
        pendingDecision: null,
        players: state.players.map((p) =>
          p.id === player.id ? { ...p, inventory: nextInventory } : p,
        ),
        phase: getPostDestinationPhase(state),
        logs: [
          ...state.logs,
          createLog(
            state,
            `${player.name} menggunakan ${card?.title ?? action.cardId} untuk menangkal Musibah.`,
          ),
        ],
      };
      break;
    }
    case "SKIP_PROTECTION_ITEM": {
      requirePhase(state, "resolving_destination");
      if (
        !state.pendingDecision ||
        state.pendingDecision.kind !== "use_protection_item"
      ) {
        throw new Error("Tidak ada keputusan item perlindungan yang aktif.");
      }
      const player = state.players.find(
        (p) => p.id === state.pendingDecision?.actorId,
      );
      const cleared = { ...state, pendingDecision: null };
      nextState = player
        ? drawDisasterCardPending(cleared, player, action.id, random)
        : { ...cleared, phase: getPostDestinationPhase(cleared) };
      break;
    }
    case "LIQUIDATE_ASSET": {
      const pending = state.pendingPayment;
      if (!pending || pending.payerId === "state") {
        throw new Error("Tidak ada kewajiban pembayaran pemain yang tertunda.");
      }
      const player = state.players.find((p) => p.id === pending.payerId);
      const definition = propertyById.get(action.propertyId);
      const propState = state.propertyStates[action.propertyId];
      if (!player || !definition || !propState) {
        throw new Error("Aset atau pemain tidak ditemukan.");
      }
      if (
        propState.owner.kind !== "player" ||
        propState.owner.playerId !== player.id
      ) {
        throw new Error("Anda tidak memiliki properti ini.");
      }
      const recovery = calculateAssetLiquidationValue(
        definition,
        propState,
        action.mode,
      );
      if (recovery <= 0) {
        throw new Error("Tidak ada bangunan yang dapat dijual pada mode ini.");
      }
      const tx = applyFinancialTransaction(state, {
        id: `liquidate-${state.revision}-${definition.id}-${action.mode}`,
        payerId: "state",
        payeeId: player.id,
        amount: recovery,
        reason: "asset_liquidation",
        source: action.id,
      });
      if (tx.status !== "applied") {
        throw new Error("Likuidasi aset gagal.");
      }
      const nextPropState: PropertyState =
        action.mode === "house"
          ? {
              ...propState,
              housingLevel: Math.max(0, propState.housingLevel - 1),
            }
          : {
              propertyId: propState.propertyId,
              owner: { kind: "state" },
              housingLevel: 0,
            };
      let updated: GameState = {
        ...tx.state,
        pendingPayment: pending,
        propertyStates: {
          ...tx.state.propertyStates,
          [definition.id]: nextPropState,
        },
        logs: [
          ...tx.state.logs,
          createLog(
            tx.state,
            `${player.name} menjual ${action.mode === "house" ? "bangunan" : "properti"} ${definition.name} ke Negara senilai Rp${recovery.toLocaleString("id-ID")} (50%).`,
          ),
        ],
      };

      const updatedPlayer = updated.players.find((p) => p.id === player.id)!;
      if (updatedPlayer.cash >= pending.amount) {
        const settled = applyFinancialTransaction(updated, {
          ...pending,
          id: `${pending.id}-settled-${updated.revision}`,
        });
        if (settled.status === "applied") {
          updated = {
            ...settled.state,
            phase:
              updated.phase === "awaiting_prison_turn"
                ? "checking_game_over"
                : getPostDestinationPhase(settled.state),
            logs: [
              ...settled.state.logs,
              createLog(
                settled.state,
                `${player.name} melunasi kewajiban Rp${pending.amount.toLocaleString("id-ID")}.`,
              ),
            ],
          };
        }
      }
      nextState = updated;
      break;
    }
    case "DECLARE_BANKRUPTCY": {
      const pending = state.pendingPayment;
      if (!pending || pending.payerId === "state") {
        throw new Error("Kebangkrutan hanya dapat diajukan saat ada kewajiban tertunda.");
      }
      const player = state.players.find((p) => p.id === pending.payerId);
      if (!player) {
        throw new Error("Pemain tidak ditemukan.");
      }
      const nextProps: Record<string, PropertyState> = { ...state.propertyStates };
      for (const [id, ps] of Object.entries(nextProps)) {
        if (ps.owner.kind === "player" && ps.owner.playerId === player.id) {
          nextProps[id] = {
            propertyId: id,
            owner: { kind: "state" },
            housingLevel: 0,
          };
        }
      }
      let settledCash = player.cash;
      const bankruptcyTransactions =
        settledCash > 0
          ? [
              ...state.transactions,
              {
                id: `bankrupt-${state.revision}-${player.id}`,
                payerId: player.id,
                payeeId: pending.payeeId,
                amount: settledCash,
                reason: "bankruptcy_settlement",
                source: action.id,
                turn: state.turnNumber,
              },
            ]
          : state.transactions;
      let updatedState: GameState = {
        ...state,
        pendingPayment: null,
        pendingDecision: null,
        propertyStates: nextProps,
        transactions: bankruptcyTransactions,
        players: state.players.map((p) =>
          p.id === player.id
            ? { ...p, cash: 0, status: "bankrupt" as const }
            : p.id === pending.payeeId
              ? { ...p, cash: p.cash + settledCash }
              : p,
        ),
        eliminatedOrder: state.eliminatedOrder.includes(player.id)
          ? state.eliminatedOrder
          : [...state.eliminatedOrder, player.id],
        phase: "checking_game_over",
        logs: [
          ...state.logs,
          createLog(
            state,
            `${player.name} dinyatakan bangkrut. Seluruh aset menjadi milik Negara.`,
          ),
        ],
      };
      nextState = updatedState;
      break;
    }
    case "PAY_PRISON_BAIL": {
      requirePhase(state, "awaiting_prison_turn");
      const player = state.players[state.currentPlayerIndex];
      if (!player || player.status !== "jailed") {
        throw new Error("Pemain tidak sedang berada di Lapas.");
      }
      const tx = applyFinancialTransaction(state, {
        id: `bail-${state.revision}-${player.id}`,
        payerId: player.id,
        payeeId: "state",
        amount: PRISON_BAIL_FEE,
        reason: "prison_bail",
        source: action.id,
      });
      if (tx.status !== "applied") {
        throw new Error("Saldo tidak mencukupi untuk membayar tebusan Lapas.");
      }
      nextState = {
        ...tx.state,
        players: tx.state.players.map((p) =>
          p.id === player.id
            ? { ...p, status: "active" as const, prison: { turnsRemaining: 0 } }
            : p,
        ),
        phase: "awaiting_roll",
        logs: [
          ...tx.state.logs,
          createLog(
            tx.state,
            `${player.name} membayar Rp${PRISON_BAIL_FEE.toLocaleString("id-ID")} dan bebas dari Lapas.`,
          ),
        ],
      };
      break;
    }
    case "ROLL_PRISON_ESCAPE": {
      requirePhase(state, "awaiting_prison_turn");
      const player = state.players[state.currentPlayerIndex];
      if (!player || player.status !== "jailed") {
        throw new Error("Pemain tidak sedang berada di Lapas.");
      }
      if (
        action.dice.some(
          (value) => !Number.isInteger(value) || value < 1 || value > 6,
        )
      ) {
        throw new Error("Nilai dadu harus antara 1 dan 6.");
      }
      const isDouble = action.dice[0] === action.dice[1];
      const nextRemaining = Math.max(0, player.prison.turnsRemaining - 1);
      if (isDouble || nextRemaining === 0) {
        nextState = {
          ...state,
          dice: action.dice,
          players: state.players.map((p) =>
            p.id === player.id
              ? { ...p, status: "active" as const, prison: { turnsRemaining: 0 } }
              : p,
          ),
          pendingMovement: {
            playerId: player.id,
            cause: "dice",
            steps: action.dice[0] + action.dice[1],
          },
          phase: "moving",
          logs: [
            ...state.logs,
            createLog(
              state,
              isDouble
                ? `${player.name} melempar dadu kembar (${action.dice[0]}-${action.dice[1]}) dan bebas dari Lapas!`
                : `${player.name} bebas otomatis pada giliran ketiga Lapas dengan dadu ${action.dice[0]}-${action.dice[1]}.`,
            ),
          ],
        };
      } else {
        nextState = {
          ...state,
          dice: action.dice,
          players: state.players.map((p) =>
            p.id === player.id
              ? { ...p, prison: { turnsRemaining: nextRemaining } }
              : p,
          ),
          phase: "checking_game_over",
          logs: [
            ...state.logs,
            createLog(
              state,
              `${player.name} gagal bebas dari Lapas (dadu ${action.dice[0]}-${action.dice[1]}, sisa ${nextRemaining} giliran).`,
            ),
          ],
        };
      }
      break;
    }
    case "DRAW_CARD": {
      if (
        !state.pendingDecision ||
        state.pendingDecision.kind !== "draw_card"
      ) {
        throw new Error("Tidak ada pengambilan kartu yang menunggu keputusan.");
      }
      const player = state.players.find(
        (p) => p.id === state.pendingDecision?.actorId,
      );
      if (!player) {
        throw new Error("Pemain pengambil kartu tidak ditemukan.");
      }
      const deck = state.pendingDecision.cardDeck ?? "destiny";
      const cleared: GameState = { ...state, pendingDecision: null };

      if (deck === "disaster") {
        const protectionCardId = player.inventory.find((id) => {
          const card = destinyById.get(id);
          return (
            card?.effect.kind === "action" &&
            card.effect.action === "protect_from_disaster"
          );
        });
        if (protectionCardId) {
          const protCard = destinyById.get(protectionCardId);
          nextState = {
            ...cleared,
            pendingDecision: {
              id: `protect-${cleared.revision}-${protectionCardId}`,
              actorId: player.id,
              kind: "use_protection_item",
              optionIds: ["use_item", "skip_item"],
              source: action.id,
              cardId: protectionCardId,
              cardTitle: protCard?.title,
              cardDescription: protCard?.description,
            },
          };
        } else {
          nextState = drawDisasterCardPending(cleared, player, action.id, random);
        }
      } else {
        const nextPhaseOverride =
          cleared.phase === "resolving_doubles_destiny"
            ? ("awaiting_end_turn" as const)
            : undefined;
        nextState = executeDestinyCard(
          cleared,
          player,
          action.id,
          random,
          nextPhaseOverride,
        );
      }
      break;
    }
    case "ROLL_DISASTER_DIE": {
      if (
        !state.pendingDecision ||
        state.pendingDecision.kind !== "roll_disaster_die" ||
        !state.pendingDecision.cardId
      ) {
        throw new Error("Tidak ada dadu nasib Musibah yang menunggu lemparan.");
      }
      const player = state.players.find(
        (p) => p.id === state.pendingDecision?.actorId,
      );
      if (!player) {
        throw new Error("Pemain pelempar dadu Musibah tidak ditemukan.");
      }
      const cardId = state.pendingDecision.cardId;
      const cleared: GameState = { ...state, pendingDecision: null };
      nextState = executeDisasterCard(
        cleared,
        player,
        action.id,
        random,
        cardId,
        action.die,
      );
      break;
    }
    case "ROLL_DESTINY_DIE": {
      if (
        !state.pendingDecision ||
        state.pendingDecision.kind !== "roll_destiny_die" ||
        !state.pendingDecision.cardId
      ) {
        throw new Error("Tidak ada dadu nasib Takdir yang menunggu lemparan.");
      }
      const player = state.players.find(
        (p) => p.id === state.pendingDecision?.actorId,
      );
      if (!player) {
        throw new Error("Pemain pelempar dadu Takdir tidak ditemukan.");
      }
      const cardId = state.pendingDecision.cardId;
      const cleared: GameState = { ...state, pendingDecision: null };
      const nextPhaseOverride =
        cleared.phase === "resolving_doubles_destiny"
          ? ("awaiting_end_turn" as const)
          : undefined;
      nextState = executeDestinyCard(
        cleared,
        player,
        action.id,
        random,
        nextPhaseOverride,
        cardId,
        action.die,
      );
      break;
    }
    case "USE_SHORTCUT_TICKET": {
      requirePhase(state, "resolving_destination");
      if (
        !state.pendingDecision ||
        state.pendingDecision.kind !== "use_shortcut_ticket"
      ) {
        throw new Error("Tidak ada keputusan Tiket Jalan Pintas yang aktif.");
      }
      if (
        !Number.isInteger(action.destination) ||
        action.destination < 0 ||
        action.destination >= board.length ||
        action.destination === PUNGLI_TILE_INDEX
      ) {
        throw new Error("Tujuan Tiket Jalan Pintas harus selain Parkiran Pungli.");
      }
      const player = state.players.find(
        (p) => p.id === state.pendingDecision?.actorId,
      );
      if (!player) throw new Error("Pemain tidak ditemukan.");
      const idx = player.inventory.indexOf("30");
      if (idx < 0) throw new Error("Kartu Tiket Jalan Pintas tidak dimiliki.");
      const nextInv = [...player.inventory];
      nextInv.splice(idx, 1);
      const destTile = board[action.destination];
      const moved: GameState = {
        ...state,
        pendingDecision: null,
        players: state.players.map((p) =>
          p.id === player.id
            ? { ...p, position: action.destination, inventory: nextInv }
            : p,
        ),
        logs: [
          ...state.logs,
          createLog(
            state,
            `${player.name} menggunakan Tiket Jalan Pintas dari Parkiran Pungli menuju ${destTile?.name ?? `Petak #${action.destination + 1}`}!`,
          ),
        ],
      };
      nextState = resolveDestinationTile(moved, action.id, random);
      break;
    }
    case "SKIP_SHORTCUT_TICKET": {
      requirePhase(state, "resolving_destination");
      if (
        !state.pendingDecision ||
        state.pendingDecision.kind !== "use_shortcut_ticket"
      ) {
        throw new Error("Tidak ada keputusan Tiket Jalan Pintas yang aktif.");
      }
      const player = state.players.find(
        (p) => p.id === state.pendingDecision?.actorId,
      );
      const cleared: GameState = { ...state, pendingDecision: null };
      if (player && player.inventory.includes("41")) {
        nextState = {
          ...cleared,
          pendingDecision: {
            id: `pungli-exempt-${cleared.revision}-${player.id}`,
            actorId: player.id,
            kind: "use_pungli_exemption",
            optionIds: ["use_exemption", "skip_exemption"],
            source: action.id,
            tileIndex: player.position,
            cardId: "41",
            cardTitle: "Bebas Parkir",
            cardDescription:
              "Gunakan kartu Bebas Parkir untuk menghindari pungutan Parkiran Pungli Rp500.000 ke negara.",
          },
        };
      } else if (player) {
        const res = applyChargeWithDistress(
          cleared,
          player.id,
          "state",
          PUNGLI_FEE,
          "pungli",
          action.id,
          `${player.name} membayar Parkiran Pungli Rp${PUNGLI_FEE.toLocaleString("id-ID")} ke negara.`,
          (sf) =>
            `${player.name} kekurangan dana Rp${sf.toLocaleString("id-ID")} untuk Parkiran Pungli Rp${PUNGLI_FEE.toLocaleString("id-ID")}.`,
        );
        nextState = res.applied
          ? { ...res.state, phase: getPostDestinationPhase(res.state) }
          : res.state;
      } else {
        nextState = { ...cleared, phase: getPostDestinationPhase(cleared) };
      }
      break;
    }
    case "USE_PUNGLI_EXEMPTION": {
      requirePhase(state, "resolving_destination");
      if (
        !state.pendingDecision ||
        state.pendingDecision.kind !== "use_pungli_exemption"
      ) {
        throw new Error("Tidak ada keputusan Bebas Parkir yang aktif.");
      }
      const player = state.players.find(
        (p) => p.id === state.pendingDecision?.actorId,
      );
      if (!player) throw new Error("Pemain tidak ditemukan.");
      const idx = player.inventory.indexOf("41");
      if (idx < 0) throw new Error("Kartu Bebas Parkir tidak dimiliki.");
      const nextInv = [...player.inventory];
      nextInv.splice(idx, 1);
      nextState = {
        ...state,
        pendingDecision: null,
        players: state.players.map((p) =>
          p.id === player.id ? { ...p, inventory: nextInv } : p,
        ),
        phase: getPostDestinationPhase(state),
        logs: [
          ...state.logs,
          createLog(
            state,
            `${player.name} menggunakan kartu Bebas Parkir dan bebas dari pungutan Rp${PUNGLI_FEE.toLocaleString("id-ID")}!`,
          ),
        ],
      };
      break;
    }
    case "SKIP_PUNGLI_EXEMPTION": {
      requirePhase(state, "resolving_destination");
      if (
        !state.pendingDecision ||
        state.pendingDecision.kind !== "use_pungli_exemption"
      ) {
        throw new Error("Tidak ada keputusan Bebas Parkir yang aktif.");
      }
      const player = state.players.find(
        (p) => p.id === state.pendingDecision?.actorId,
      );
      const cleared: GameState = { ...state, pendingDecision: null };
      if (!player) {
        nextState = { ...cleared, phase: getPostDestinationPhase(cleared) };
      } else {
        const res = applyChargeWithDistress(
          cleared,
          player.id,
          "state",
          PUNGLI_FEE,
          "pungli",
          action.id,
          `${player.name} membayar Parkiran Pungli Rp${PUNGLI_FEE.toLocaleString("id-ID")} ke negara.`,
          (sf) =>
            `${player.name} kekurangan dana Rp${sf.toLocaleString("id-ID")} untuk Parkiran Pungli Rp${PUNGLI_FEE.toLocaleString("id-ID")}.`,
        );
        nextState = res.applied
          ? { ...res.state, phase: getPostDestinationPhase(res.state) }
          : res.state;
      }
      break;
    }
    case "USE_JAIL_ESCAPE_CARD": {
      requirePhase(state, "awaiting_prison_turn");
      const player = state.players[state.currentPlayerIndex];
      if (!player || player.status !== "jailed") {
        throw new Error("Pemain tidak sedang berada di Penjara.");
      }
      const idx = player.inventory.indexOf("42");
      if (idx < 0) {
        throw new Error("Kartu Surat Bebas Penjara tidak dimiliki.");
      }
      const nextInv = [...player.inventory];
      nextInv.splice(idx, 1);
      nextState = {
        ...state,
        players: state.players.map((p) =>
          p.id === player.id
            ? {
                ...p,
                status: "active" as const,
                prison: { turnsRemaining: 0 },
                inventory: nextInv,
              }
            : p,
        ),
        phase: "awaiting_roll",
        logs: [
          ...state.logs,
          createLog(
            state,
            `${player.name} menggunakan Surat Bebas Penjara dan langsung bebas!`,
          ),
        ],
      };
      break;
    }
    default: {
      const exhaustive: never = action;
      throw new Error(`Aksi tidak didukung: ${String(exhaustive)}`);
    }
  }
  return finalizeAction(nextState, action.id);
}

function actionId(state: GameState, suffix: string): string {
  return `compat-${state.revision}-${suffix}`;
}

export function applyRoll(
  state: GameState,
  dice: [number, number],
  random: RandomSource = Math.random,
): GameState {
  let nextState = dispatchGameAction(
    state,
    {
      id: actionId(state, "roll"),
      type: "ROLL_DICE",
      dice,
    },
    random,
  );
  nextState = dispatchGameAction(
    nextState,
    {
      id: actionId(nextState, "move"),
      type: "RESOLVE_MOVEMENT",
    },
    random,
  );
  while (
    nextState.phase !== "awaiting_end_turn" &&
    nextState.phase !== "finished" &&
    !nextState.pendingPayment
  ) {
    if (nextState.pendingDecision) {
      if (nextState.pendingDecision.kind === "draw_card") {
        nextState = dispatchGameAction(
          nextState,
          {
            id: actionId(nextState, "draw"),
            type: "DRAW_CARD",
          },
          random,
        );
        continue;
      }
      if (nextState.pendingDecision.kind === "roll_disaster_die") {
        nextState = dispatchGameAction(
          nextState,
          {
            id: actionId(nextState, "disaster-die"),
            type: "ROLL_DISASTER_DIE",
          },
          random,
        );
        continue;
      }
      if (nextState.pendingDecision.kind === "roll_destiny_die") {
        nextState = dispatchGameAction(
          nextState,
          {
            id: actionId(nextState, "destiny-die"),
            type: "ROLL_DESTINY_DIE",
          },
          random,
        );
        continue;
      }
      break;
    }
    if (nextState.phase === "resolving_housing") {
      const activePlayer = nextState.players[nextState.currentPlayerIndex];
      if (
        nextState.startBuildAvailable &&
        activePlayer &&
        getBuildablePropertyIds(nextState, activePlayer).length > 0
      ) {
        break;
      }
    }
    nextState = dispatchGameAction(
      nextState,
      {
        id: actionId(nextState, "advance"),
        type: "ADVANCE_RESOLUTION",
      },
      random,
    );
  }
  return nextState;
}

/** Compatibility wrapper untuk alur UI P0. */
export function endTurn(state: GameState): GameState {
  let nextState = dispatchGameAction(state, {
    id: actionId(state, "end"),
    type: "END_TURN",
  });
  nextState = dispatchGameAction(nextState, {
    id: actionId(nextState, "check"),
    type: "ADVANCE_RESOLUTION",
  });
  return nextState;
}

/** Mengakhiri prison turn tanpa mengasumsikan aturan pembebasan. */
export function endPrisonTurn(state: GameState): GameState {
  let nextState = dispatchGameAction(state, {
    id: actionId(state, "end-prison"),
    type: "END_PRISON_TURN",
  });
  nextState = dispatchGameAction(nextState, {
    id: actionId(nextState, "check-prison"),
    type: "ADVANCE_RESOLUTION",
  });
  return nextState;
}
