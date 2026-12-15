// Contract types, mirroring contracts/checkers-game/src/types.rs
// in the checkersmate-contract repo exactly. The contract is the
// source of truth; any disagreement here is a bug in this file.

export const VARIANTS = [
  "English",
  "International",
  "Brazilian",
  "Russian",
  "Pool",
  "Italian",
  "Spanish",
  "Turkish",
] as const;

export type Variant = (typeof VARIANTS)[number];

export const MATCH_STATUSES = [
  "Open",
  "Active",
  "Finished",
  "Cancelled",
] as const;

export type MatchStatus = (typeof MATCH_STATUSES)[number];

/** Which colour a player holds. The creator is always light. */
export type Side = "light" | "dark";

/** Square values in the contract board bytes. */
export const EMPTY = 0;
export const LIGHT_MAN = 1;
export const LIGHT_KING = 2;
export const DARK_MAN = 3;
export const DARK_KING = 4;

export interface Match {
  id: bigint;
  playerLight: string;
  /** Null until accepted; the named opponent on a direct challenge. */
  playerDark: string | null;
  /** 64 squares (8x8 variants) or 100 (International). */
  board: Uint8Array;
  turn: string;
  /** Stake per player, in USDC stroops (7 decimals). */
  stake: bigint;
  status: MatchStatus;
  winner: string | null;
  secondsPerMove: bigint;
  /** Unix seconds; 0 while the challenge is Open. */
  moveDeadline: bigint;
  moveCount: number;
  drawOfferedBy: string | null;
  drawOfferedAtMove: number;
  variant: Variant;
}

export interface PlayerStats {
  rating: number;
  wins: number;
  losses: number;
  draws: number;
  matchesPlayed: number;
}

export type FinishReason = "win" | "draw" | "resign" | "timeout";

interface EventBase {
  ledger: number;
  txHash: string;
}

export interface MatchCreatedEvent extends EventBase {
  type: "match_created";
  matchId: bigint;
  creator: string;
  opponent: string | null;
  stake: bigint;
  secondsPerMove: bigint;
}

export interface MatchAcceptedEvent extends EventBase {
  type: "match_accepted";
  matchId: bigint;
  opponent: string;
}

export interface MatchCancelledEvent extends EventBase {
  type: "match_cancelled";
  matchId: bigint;
}

export interface MoveMadeEvent extends EventBase {
  type: "move_made";
  matchId: bigint;
  player: string;
  path: number[];
}

export interface MatchFinishedEvent extends EventBase {
  type: "match_finished";
  matchId: bigint;
  winner: string | null;
  reason: FinishReason;
}

export interface RatingUpdatedEvent extends EventBase {
  type: "rating_updated";
  player: string;
  oldRating: number;
  newRating: number;
}

export interface DrawOfferedEvent extends EventBase {
  type: "draw_offered";
  matchId: bigint;
  player: string;
}

export interface DrawAcceptedEvent extends EventBase {
  type: "draw_accepted";
  matchId: bigint;
}

export type ContractEvent =
  | MatchCreatedEvent
  | MatchAcceptedEvent
  | MatchCancelledEvent
  | MoveMadeEvent
  | MatchFinishedEvent
  | RatingUpdatedEvent
  | DrawOfferedEvent
  | DrawAcceptedEvent;

export function isVariant(value: string): value is Variant {
  return (VARIANTS as readonly string[]).includes(value);
}

export function isMatchStatus(value: string): value is MatchStatus {
  return (MATCH_STATUSES as readonly string[]).includes(value);
}
