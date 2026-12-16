export type TileType =
  | "start"
  | "property"
  | "jail"
  | "tax"
  | "court"
  | "extortion"
  | "toll"
  | "ticket"
  | "disaster"
  | "unknown"
  | "pungli"
  | "destiny";

export type PlayerId = string;
export type StateId = "state";
export type AccountId = PlayerId | StateId;
export type RandomSource = () => number;
export type RuntimeIdFactory = (scope: string) => string;
export interface RuntimeServices {
  random: RandomSource;
  createId: RuntimeIdFactory;
}
export type PlayerStatus = "active" | "jailed" | "bankrupt";

export type GamePhase =
  | "setup"
  | "awaiting_roll"
  | "awaiting_prison_turn"
  | "moving"
  | "resolving_start"
  | "resolving_housing"
  | "resolving_destination"
  | "resolving_doubles_destiny"
  | "awaiting_end_turn"
  | "checking_game_over"
  | "finished";


export interface BoardTile {
  id: string;
  index: number;
  name: string;
  type: TileType;
  verified: boolean;
  landmark?: string;
  symbol?: string;
  island?: string;
  side: number;
  sidePosition: number;
  isCorner: boolean;
}

export type PropertyOwner =
  | { kind: "unowned" }
  | { kind: "player"; playerId: PlayerId }
  | { kind: "state" };

export interface PropertyState {
  propertyId: string;
  owner: PropertyOwner;
  housingLevel: number;
  builtSecondSubsidyAtLap?: number;
  isConvertedTol?: boolean;
}

export interface Player {
  id: PlayerId;
  name: string;
  color: string;
  avatarId?: string;
  cash: number;
  position: number;
  completedLaps: number;
  status: PlayerStatus;
  prison: { turnsRemaining: number };
  skippedTurns?: number;
  inventory: string[];
}

export interface CountryState {
  id: StateId;
  /** `null` berarti treasury negara belum dihitung sebagai saldo terbatas. */
  treasury: number | null;
}

export interface GameLogEntry {
  id: string;
  turn: number;
  message: string;
}

export interface PendingDecision {
  id: string;
  actorId: PlayerId;
  kind: string;
  optionIds: string[];
  source: string;
  propertyId?: string;
  tileIndex?: number;
  price?: number;
  tolDestinations?: number[];
  cardId?: string;
  cardTitle?: string;
  cardDescription?: string;
  cardDeck?: "destiny" | "disaster";
}

export type DrawnCardVariant =
  | "good"
  | "bad"
  | "conditional"
  | "probability"
  | "item"
  | "instant"
  | "disaster-pending"
  | "disaster-light"
  | "disaster-medium"
  | "disaster-brutal";

export interface DrawnCardSnapshot {
  id: string;
  deck: "destiny" | "disaster";
  cardId: string;
  title: string;
  subtypeLabel: string;
  variant: DrawnCardVariant;
  description: string;
  playerId: PlayerId;
  playerName: string;
  dieRoll?: number;
  awaitingDieRoll?: boolean;
  disasterTiers?: {
    light: string;
    medium: string;
    brutal: string;
  };
  destinyTiers?: {
    even: string;
    odd: string;
  };
  revision: number;
}

export interface PendingPayment {
  id: string;
  payerId: AccountId;
  payeeId: AccountId;
  amount: number;
  reason: string;
  source: string;
  shortfall: number;
}

export type MovementCause = "dice" | "card" | "toll_teleport";

export interface PendingMovement {
  playerId: PlayerId;
  cause: MovementCause;
  steps?: number;
  destination?: number;
}

export interface FinancialTransaction {
  id: string;
  payerId: AccountId;
  payeeId: AccountId;
  amount: number;
  reason: string;
  source: string;
  turn: number;
}

export interface DeckState {
  drawPile: string[];
  discardPile: string[];
}

export type GameEndReason = "all_players_bankrupt";

export type GlobalEventId =
  | "danantara_rungkat"
  | "rupiah_melemah"
  | "konflik_papua"
  | "nikel_sulawesi"
  | "karhutla_kalimantan"
  | "sawit_sumatra"
  | "banjir_jawa";

export interface GlobalEventSnapshot {
  id: string;
  eventId: GlobalEventId;
  title: string;
  description: string;
  allPlayerLap: number;
  impacts: { playerId: PlayerId; playerName: string; amount: number }[];
}

export interface GameState {
  schemaVersion: 1;
  boardVersion: string;
  economyVersion: string;
  revision: number;
  players: Player[];
  country: CountryState;
  propertyStates: Record<string, PropertyState>;
  currentPlayerIndex: number;
  turnNumber: number;
  dice: [number, number] | null;
  startBuildAvailable: boolean;
  pendingMovement: PendingMovement | null;
  pendingDecision: PendingDecision | null;
  pendingPayment: PendingPayment | null;
  transactions: FinancialTransaction[];
  decks: { disaster: DeckState; destiny: DeckState };
  lastDrawnCard: DrawnCardSnapshot | null;
  lastGlobalEventLap: number;
  globalEventHistory: Partial<Record<GlobalEventId, number>>;
  lastGlobalEvent: GlobalEventSnapshot | null;
  processedActionIds: string[];
  logs: GameLogEntry[];
  phase: GamePhase;
  eliminatedOrder: PlayerId[];
  winnerId: AccountId | null;
  runnerUpId: PlayerId | null;
  endReason: GameEndReason | null;
}

interface GameActionBase {
  id: string;
}

export type GameAction =
  | (GameActionBase & {
      type: "ROLL_DICE";
      dice: [number, number];
    })
  | (GameActionBase & { type: "RESOLVE_MOVEMENT" })
  | (GameActionBase & { type: "ADVANCE_RESOLUTION" })
  | (GameActionBase & { type: "END_TURN" })
  | (GameActionBase & { type: "END_PRISON_TURN" })
  | (GameActionBase & { type: "BUY_PROPERTY"; propertyId: string })
  | (GameActionBase & { type: "SKIP_PROPERTY"; propertyId: string })
  | (GameActionBase & {
      type: "TELEPORT_PLAYER";
      playerId: PlayerId;
      destination: number;
      source: string;
    })
  | (GameActionBase & { type: "BUILD_HOUSE"; propertyId: string })
  | (GameActionBase & { type: "FINISH_HOUSING" })
  | (GameActionBase & { type: "USE_TOLL"; destination: number })
  | (GameActionBase & { type: "SKIP_TOLL" })
  | (GameActionBase & { type: "USE_PROTECTION_ITEM"; cardId: string })
  | (GameActionBase & { type: "SKIP_PROTECTION_ITEM" })
  | (GameActionBase & {
      type: "LIQUIDATE_ASSET";
      propertyId: string;
      mode: "house" | "property";
    })
  | (GameActionBase & { type: "DECLARE_BANKRUPTCY" })
  | (GameActionBase & { type: "PAY_PRISON_BAIL" })
  | (GameActionBase & {
      type: "ROLL_PRISON_ESCAPE";
      dice: [number, number];
    })
  | (GameActionBase & { type: "DRAW_CARD" })
  | (GameActionBase & { type: "ROLL_DISASTER_DIE"; die?: number })
  | (GameActionBase & { type: "ROLL_DESTINY_DIE"; die?: number })
  | (GameActionBase & { type: "USE_SHORTCUT_TICKET"; destination: number })
  | (GameActionBase & { type: "SKIP_SHORTCUT_TICKET" })
  | (GameActionBase & { type: "USE_PUNGLI_EXEMPTION" })
  | (GameActionBase & { type: "SKIP_PUNGLI_EXEMPTION" })
  | (GameActionBase & { type: "USE_JAIL_ESCAPE_CARD" });

export interface TransactionRequest {
  id: string;
  payerId: AccountId;
  payeeId: AccountId;
  amount: number;
  reason: string;
  source: string;
}

export type TransactionResult =
  | { status: "applied"; state: GameState }
  | {
      status: "insufficient_funds";
      state: GameState;
      shortfall: number;
    };
