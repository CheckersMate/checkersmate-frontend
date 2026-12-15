// Contract event decoding and polling subscription. Events are
// delivered in ledger order, exactly once per subscriber. A
// malformed event (including an undefined from scValToNative in
// stellar-sdk v17) is reported through onMalformed and skipped —
// never delivered as valid, never allowed to stop the stream.

import { scValToNative } from "@stellar/stellar-sdk";
import type { EventsRequest, RawContractEvent, RpcTransport } from "./client";
import type { ContractEvent, FinishReason } from "./types";

const FINISH_REASONS: readonly string[] = [
  "win",
  "draw",
  "resign",
  "timeout",
];

/**
 * Decode one raw RPC event. Returns null for anything malformed
 * or not a CheckersGame event.
 */
export function decodeEvent(raw: RawContractEvent): ContractEvent | null {
  try {
    const topic0 = raw.topic[0];
    if (!topic0) return null;
    const name = scValToNative(topic0) as unknown;
    if (typeof name !== "string") return null;
    const value = scValToNative(raw.value) as unknown;
    if (!Array.isArray(value)) return null;
    const base = { ledger: raw.ledger, txHash: raw.txHash };
    switch (name) {
      case "match_created": {
        const [matchId, creator, opponent, stake, secondsPerMove] = value;
        if (typeof creator !== "string") return null;
        return {
          ...base,
          type: "match_created",
          matchId: BigInt(matchId as bigint),
          creator,
          opponent:
            opponent === null || opponent === undefined
              ? null
              : String(opponent),
          stake: BigInt(stake as bigint),
          secondsPerMove: BigInt(secondsPerMove as bigint),
        };
      }
      case "match_accepted": {
        const [matchId, opponent] = value;
        if (typeof opponent !== "string") return null;
        return {
          ...base,
          type: "match_accepted",
          matchId: BigInt(matchId as bigint),
          opponent,
        };
      }
      case "match_cancelled":
        return {
          ...base,
          type: "match_cancelled",
          matchId: BigInt(value[0] as bigint),
        };
      case "move_made": {
        const [matchId, player, path] = value;
        if (typeof player !== "string" || !Array.isArray(path)) return null;
        return {
          ...base,
          type: "move_made",
          matchId: BigInt(matchId as bigint),
          player,
          path: path.map((square) => Number(square)),
        };
      }
      case "match_finished": {
        const [matchId, winner, reason] = value;
        if (typeof reason !== "string" || !FINISH_REASONS.includes(reason)) {
          return null;
        }
        return {
          ...base,
          type: "match_finished",
          matchId: BigInt(matchId as bigint),
          winner:
            winner === null || winner === undefined ? null : String(winner),
          reason: reason as FinishReason,
        };
      }
      case "rating_updated": {
        const [player, oldRating, newRating] = value;
        if (typeof player !== "string") return null;
        return {
          ...base,
          type: "rating_updated",
          player,
          oldRating: Number(oldRating),
          newRating: Number(newRating),
        };
      }
      case "draw_offered": {
        const [matchId, player] = value;
        if (typeof player !== "string") return null;
        return {
          ...base,
          type: "draw_offered",
          matchId: BigInt(matchId as bigint),
          player,
        };
      }
      case "draw_accepted":
        return {
          ...base,
          type: "draw_accepted",
          matchId: BigInt(value[0] as bigint),
        };
      default:
        return null;
    }
  } catch {
    return null;
  }
}

export interface SubscribeOptions {
  transport: RpcTransport;
  contractId: string;
  /** Ledger to start from when no cursor is given. */
  fromLedger?: number;
  /** Persisted cursor to resume from; wins over fromLedger. */
  cursor?: string;
  onEvent: (event: ContractEvent) => void;
  onError?: (error: unknown) => void;
  onMalformed?: (raw: RawContractEvent) => void;
  /** Called after every poll with the cursor to persist. */
  onCursor?: (cursor: string, latestLedger: number) => void;
  /**
   * Poll interval. Never poll the public testnet RPC faster than
   * 5 seconds; values below that are clamped unless a sleep
   * function is injected (tests).
   */
  pollIntervalMs?: number;
  sleep?: (ms: number) => Promise<void>;
}

export interface EventSubscription {
  stop: () => void;
  cursor: () => string | undefined;
  latestLedger: () => number;
}

export function subscribeEvents(
  options: SubscribeOptions,
): EventSubscription {
  const sleep =
    options.sleep ??
    ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const interval = options.sleep
    ? (options.pollIntervalMs ?? 5000)
    : Math.max(5000, options.pollIntervalMs ?? 5000);
  let stopped = false;
  let cursor: string | undefined = options.cursor;
  let latestLedger = options.fromLedger ?? 0;
  const seen = new Set<string>();

  async function pollLoop(): Promise<void> {
    while (!stopped) {
      try {
        const request: EventsRequest =
          cursor !== undefined
            ? { contractId: options.contractId, cursor, limit: 100 }
            : {
                contractId: options.contractId,
                startLedger: options.fromLedger ?? 1,
                limit: 100,
              };
        const page = await options.transport.getEvents(request);
        if (stopped) return;
        latestLedger = Math.max(latestLedger, page.latestLedger);
        const ordered = [...page.events].sort(
          (a, b) => a.ledger - b.ledger,
        );
        for (const raw of ordered) {
          if (seen.has(raw.id)) continue;
          seen.add(raw.id);
          const decoded = decodeEvent(raw);
          if (decoded === null) {
            options.onMalformed?.(raw);
            continue;
          }
          options.onEvent(decoded);
          if (stopped) return;
        }
        if (page.cursor) {
          cursor = page.cursor;
          options.onCursor?.(cursor, latestLedger);
        }
      } catch (cause) {
        if (stopped) return;
        options.onError?.(cause);
      }
      if (!stopped) await sleep(interval);
    }
  }

  void pollLoop();

  return {
    stop: () => {
      stopped = true;
    },
    cursor: () => cursor,
    latestLedger: () => latestLedger,
  };
}
