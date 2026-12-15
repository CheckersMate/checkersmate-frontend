// Typed CheckersGame contract client. The SDK is the only code
// that talks to the contract. It builds and simulates invocations,
// returns unsigned XDR for the wallet to sign, and never holds a
// key. Function names and parameters match the built contract
// exactly (contracts/checkers-game/src/lib.rs): every write takes
// the acting address first because Soroban has no msg.sender.

import {
  Account,
  Address,
  Contract,
  Networks,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  StrKey,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";
import {
  ContractNotDeployedError,
  RpcError,
  ValidationError,
  messageForContractError,
  parseContractError,
} from "./errors";
import { MAX_RATING_GAP, matchStakeCap, ratingGap, stakeCap } from "./ratings";
import { formatUsdc } from "./usdc";
import { RulesError, applyMove } from "./rules";
import {
  isMatchStatus,
  isVariant,
  type Match,
  type PlayerStats,
  type Variant,
} from "./types";

export const TESTNET_RPC_URL = "https://soroban-testnet.stellar.org";
export const TESTNET_PASSPHRASE = Networks.TESTNET;
export const MAINNET_PASSPHRASE = Networks.PUBLIC;

export interface SdkConfig {
  /** Deployed CheckersGame contract ID, or null before deployment. */
  contractId: string | null;
  rpcUrl: string;
  networkPassphrase: string;
  /** Global stake limits from the deployment record, in stroops. */
  minStake: bigint | null;
  maxStake: bigint | null;
}

export interface SimulateResult {
  /** Decoded return value on success. */
  returnValue?: xdr.ScVal;
  /** Simulation failure text; contract errors are parsed from it. */
  error?: string;
  /** Transaction XDR with simulation data attached, ready to sign. */
  assembledXdr?: string;
  latestLedger: number;
}

export interface SendResult {
  hash: string;
  status: "PENDING" | "DUPLICATE" | "TRY_AGAIN_LATER" | "ERROR";
  error?: string;
}

export interface TransactionResult {
  status: "SUCCESS" | "FAILED" | "NOT_FOUND";
  returnValue?: xdr.ScVal;
  ledger?: number;
}

export interface RawContractEvent {
  id: string;
  ledger: number;
  txHash: string;
  topic: xdr.ScVal[];
  value: xdr.ScVal;
}

export interface EventsPage {
  events: RawContractEvent[];
  latestLedger: number;
  cursor: string;
}

export interface EventsRequest {
  contractId: string;
  startLedger?: number;
  cursor?: string;
  limit?: number;
}

/**
 * The RPC surface the client needs. Tests inject a mocked
 * transport; the default transport talks JSON-RPC to a Soroban
 * RPC endpoint through @stellar/stellar-sdk.
 */
export interface RpcTransport {
  getAccountSequence(address: string): Promise<string>;
  simulate(txXdr: string): Promise<SimulateResult>;
  send(txXdr: string): Promise<SendResult>;
  getTransaction(hash: string): Promise<TransactionResult>;
  getEvents(request: EventsRequest): Promise<EventsPage>;
}

export function createRpcTransport(
  rpcUrl: string,
  networkPassphrase: string,
): RpcTransport {
  const server = new rpc.Server(rpcUrl);
  return {
    async getAccountSequence(address) {
      const account = await server.getAccount(address);
      return account.sequenceNumber();
    },
    async simulate(txXdr) {
      const tx = TransactionBuilder.fromXDR(txXdr, networkPassphrase);
      const sim = await server.simulateTransaction(tx);
      if (rpc.Api.isSimulationError(sim)) {
        return { error: sim.error, latestLedger: sim.latestLedger };
      }
      const assembled = rpc.assembleTransaction(tx, sim).build();
      const result: SimulateResult = {
        assembledXdr: assembled.toXDR(),
        latestLedger: sim.latestLedger,
      };
      if (sim.result) result.returnValue = sim.result.retval;
      return result;
    },
    async send(txXdr) {
      const tx = TransactionBuilder.fromXDR(txXdr, networkPassphrase);
      const sent = await server.sendTransaction(tx);
      const result: SendResult = { hash: sent.hash, status: sent.status };
      if (sent.errorResult) {
        result.error = sent.errorResult.toXDR("base64");
      }
      return result;
    },
    async getTransaction(hash) {
      const found = await server.getTransaction(hash);
      if (found.status === "NOT_FOUND") return { status: "NOT_FOUND" };
      const result: TransactionResult = {
        status: found.status,
        ledger: found.ledger,
      };
      if (found.status === "SUCCESS" && found.returnValue) {
        result.returnValue = found.returnValue;
      }
      return result;
    },
    async getEvents(request) {
      const filters = [
        { type: "contract" as const, contractIds: [request.contractId] },
      ];
      const page =
        request.cursor !== undefined
          ? await server.getEvents({
              filters,
              cursor: request.cursor,
              ...(request.limit !== undefined
                ? { limit: request.limit }
                : {}),
            })
          : await server.getEvents({
              filters,
              startLedger: request.startLedger ?? 1,
              ...(request.limit !== undefined
                ? { limit: request.limit }
                : {}),
            });
      return {
        events: page.events.map((event) => ({
          id: event.id,
          ledger: event.ledger,
          txHash: event.txHash,
          topic: event.topic,
          value: event.value,
        })),
        latestLedger: page.latestLedger,
        cursor: page.cursor,
      };
    },
  };
}

// Simulation source for read-only calls. Reads are never signed or
// submitted, so the source account only needs to be well-formed.
const READ_SOURCE =
  "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";

const BASE_FEE = "100000";
const TX_TIMEOUT_SECONDS = 180;

/** Signs an unsigned transaction XDR; the wallet owns the key. */
export type SignTransaction = (unsignedXdr: string) => Promise<string>;

export interface WriteOptions {
  sign: SignTransaction;
  pollIntervalMs?: number;
  pollAttempts?: number;
  sleep?: (ms: number) => Promise<void>;
}

export interface WriteResult {
  hash: string;
  returnValue?: xdr.ScVal;
  ledger?: number;
}

export class CheckersMateClient {
  readonly config: SdkConfig;
  private readonly transport: RpcTransport;

  constructor(config: SdkConfig, transport?: RpcTransport) {
    this.config = config;
    this.transport =
      transport ??
      createRpcTransport(config.rpcUrl, config.networkPassphrase);
  }

  get contractId(): string {
    if (!this.config.contractId) throw new ContractNotDeployedError();
    return this.config.contractId;
  }

  get isDeployed(): boolean {
    return this.config.contractId !== null;
  }

  /** Build an unsigned invocation transaction XDR. */
  buildInvocation(
    source: string,
    sequence: string,
    method: string,
    args: xdr.ScVal[],
  ): string {
    const contract = new Contract(this.contractId);
    const tx = new TransactionBuilder(new Account(source, sequence), {
      fee: BASE_FEE,
      networkPassphrase: this.config.networkPassphrase,
    })
      .addOperation(contract.call(method, ...args))
      .setTimeout(TX_TIMEOUT_SECONDS)
      .build();
    return tx.toXDR();
  }

  /**
   * Simulate an invocation. A simulation failure that the contract
   * named surfaces as a typed ContractError; anything else is an
   * RpcError carrying the failure text.
   */
  async simulate(txXdr: string): Promise<SimulateResult> {
    let result: SimulateResult;
    try {
      result = await this.transport.simulate(txXdr);
    } catch (cause) {
      throw new RpcError(
        `The Stellar RPC endpoint did not respond: ${describeCause(cause)}`,
      );
    }
    if (result.error !== undefined) {
      const contractError = parseContractError(result.error);
      if (contractError) throw contractError;
      throw new RpcError(`Simulation failed: ${result.error}`);
    }
    return result;
  }

  /** Read-only call through simulateTransaction, retried once. */
  private async read(
    method: string,
    args: xdr.ScVal[],
  ): Promise<xdr.ScVal> {
    const txXdr = this.buildInvocation(READ_SOURCE, "0", method, args);
    let lastError: unknown = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const result = await this.simulate(txXdr);
        if (!result.returnValue) {
          throw new RpcError(`Read ${method} returned no value.`);
        }
        return result.returnValue;
      } catch (cause) {
        // A named contract error is an answer, not a transient
        // failure; only transport failures retry.
        if (cause instanceof RpcError && attempt === 0) {
          lastError = cause;
          continue;
        }
        throw cause;
      }
    }
    throw lastError;
  }

  async getMatch(matchId: bigint): Promise<Match> {
    const value = await this.read("get_match", [
      nativeToScVal(matchId, { type: "u64" }),
    ]);
    return decodeMatch(scValToNative(value));
  }

  async getRating(player: string): Promise<number> {
    const value = await this.read("get_rating", [addressArg(player)]);
    return Number(scValToNative(value));
  }

  async getStats(player: string): Promise<PlayerStats> {
    const value = await this.read("get_stats", [addressArg(player)]);
    return decodeStats(scValToNative(value));
  }
  // ---- Writes -------------------------------------------------
  // Every write: validate client-side, build, simulate (refusing
  // to submit when simulation fails, with the contract error
  // named), hand the unsigned XDR to the wallet signer, submit,
  // then poll getTransaction. The SDK never signs and never holds
  // a key. The first contract argument is always the signer.

  private async write(
    signer: string,
    method: string,
    args: xdr.ScVal[],
    options: WriteOptions,
  ): Promise<WriteResult> {
    let sequence: string;
    try {
      sequence = await this.transport.getAccountSequence(signer);
    } catch (cause) {
      throw new RpcError(
        `Could not load your account from the Stellar RPC endpoint: ${describeCause(cause)}`,
      );
    }
    const txXdr = this.buildInvocation(signer, sequence, method, args);
    const simulated = await this.simulate(txXdr);
    const unsignedXdr = simulated.assembledXdr ?? txXdr;
    const signedXdr = await options.sign(unsignedXdr);
    let sent: SendResult;
    try {
      sent = await this.transport.send(signedXdr);
    } catch (cause) {
      throw new RpcError(
        `The Stellar RPC endpoint did not accept the transaction: ${describeCause(cause)}`,
      );
    }
    if (sent.status === "ERROR") {
      const contractError = sent.error
        ? parseContractError(sent.error)
        : null;
      if (contractError) throw contractError;
      throw new RpcError(
        "The network rejected the transaction. Nothing was charged beyond the fee.",
      );
    }
    if (sent.status === "TRY_AGAIN_LATER") {
      throw new RpcError(
        "The Stellar RPC endpoint is busy — try again in a few seconds.",
      );
    }
    const sleep =
      options.sleep ??
      ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
    const attempts = options.pollAttempts ?? 30;
    const interval = options.pollIntervalMs ?? 2000;
    for (let attempt = 0; attempt < attempts; attempt++) {
      const found = await this.transport.getTransaction(sent.hash);
      if (found.status === "SUCCESS") {
        const result: WriteResult = { hash: sent.hash };
        if (found.returnValue) result.returnValue = found.returnValue;
        if (found.ledger !== undefined) result.ledger = found.ledger;
        return result;
      }
      if (found.status === "FAILED") {
        throw new RpcError(
          "The transaction failed on chain. The match state is unchanged.",
        );
      }
      if (attempt < attempts - 1) await sleep(interval);
    }
    throw new RpcError(
      "The transaction was submitted but has not confirmed yet. Check the match page before retrying — do not submit it twice.",
    );
  }

  private stakeLimits(): { minStake: bigint; maxStake: bigint } {
    const { minStake, maxStake } = this.config;
    if (minStake === null || maxStake === null) {
      throw new ValidationError(
        "Stake limits are not configured for this deployment yet.",
      );
    }
    return { minStake, maxStake };
  }

  async createMatch(
    creator: string,
    opponent: string | null,
    stakeStroops: bigint,
    secondsPerMove: number,
    variant: Variant,
    options: WriteOptions,
  ): Promise<{ matchId: bigint; hash: string }> {
    const { minStake, maxStake } = this.stakeLimits();
    if (stakeStroops < minStake || stakeStroops > maxStake) {
      throw new ValidationError(
        `Stake must be between ${formatUsdc(minStake)} and ${formatUsdc(maxStake)}.`,
      );
    }
    if (
      !Number.isInteger(secondsPerMove) ||
      secondsPerMove < 60 ||
      secondsPerMove > 604_800
    ) {
      throw new ValidationError(
        "Time per move must be between 60 seconds and 7 days (604800 seconds).",
      );
    }
    if (opponent !== null && opponent === creator) {
      throw new ValidationError(
        "A direct challenge must name a different opponent — you cannot challenge yourself.",
      );
    }
    const creatorRating = await this.getRating(creator);
    const cap = stakeCap(maxStake, creatorRating);
    if (stakeStroops > cap) {
      throw new ValidationError(
        `That stake is above your bracket's cap of ${formatUsdc(cap)} at rating ${creatorRating}.`,
      );
    }
    const result = await this.write(
      creator,
      "create_match",
      [
        addressArg(creator),
        optionAddressArg(opponent),
        nativeToScVal(stakeStroops, { type: "i128" }),
        nativeToScVal(BigInt(secondsPerMove), { type: "u64" }),
        variantArg(variant),
      ],
      options,
    );
    if (!result.returnValue) {
      throw new RpcError(
        "The challenge was created but the match id could not be read back.",
      );
    }
    return {
      matchId: BigInt(scValToNative(result.returnValue) as bigint),
      hash: result.hash,
    };
  }

  async acceptMatch(
    acceptor: string,
    matchId: bigint,
    options: WriteOptions,
  ): Promise<string> {
    const match = await this.getMatch(matchId);
    if (match.status !== "Open") {
      throw new ValidationError(messageForContractError("MatchNotOpen"));
    }
    if (acceptor === match.playerLight) {
      throw new ValidationError(
        "You cannot accept your own challenge.",
      );
    }
    if (match.playerDark !== null && match.playerDark !== acceptor) {
      throw new ValidationError(
        messageForContractError("NotInvitedOpponent"),
      );
    }
    const [creatorRating, acceptorRating] = await Promise.all([
      this.getRating(match.playerLight),
      this.getRating(acceptor),
    ]);
    const gap = ratingGap(creatorRating, acceptorRating);
    if (gap > MAX_RATING_GAP) {
      throw new ValidationError(
        `Rating gap ${gap} — the limit is ${MAX_RATING_GAP}, so this match cannot start.`,
      );
    }
    const { maxStake } = this.stakeLimits();
    const cap = matchStakeCap(maxStake, creatorRating, acceptorRating);
    if (match.stake > cap) {
      throw new ValidationError(
        `Stake ${formatUsdc(match.stake)} is above the cap of ${formatUsdc(cap)} for your ratings.`,
      );
    }
    const result = await this.write(
      acceptor,
      "accept_match",
      [addressArg(acceptor), nativeToScVal(matchId, { type: "u64" })],
      options,
    );
    return result.hash;
  }

  async cancelMatch(
    creator: string,
    matchId: bigint,
    options: WriteOptions,
  ): Promise<string> {
    const match = await this.getMatch(matchId);
    if (match.status !== "Open") {
      throw new ValidationError(messageForContractError("MatchNotOpen"));
    }
    if (creator !== match.playerLight) {
      throw new ValidationError(messageForContractError("NotParticipant"));
    }
    const result = await this.write(
      creator,
      "cancel_match",
      [addressArg(creator), nativeToScVal(matchId, { type: "u64" })],
      options,
    );
    return result.hash;
  }

  async makeMove(
    player: string,
    matchId: bigint,
    path: number[],
    options: WriteOptions,
  ): Promise<string> {
    if (path.length < 2) {
      throw new ValidationError(
        "A move needs a starting square and a landing square.",
      );
    }
    const match = await this.getMatch(matchId);
    if (match.status !== "Active") {
      throw new ValidationError(messageForContractError("MatchNotActive"));
    }
    if (player !== match.turn) {
      throw new ValidationError(messageForContractError("NotYourTurn"));
    }
    // Reject an illegal move in the UI without spending a fee; the
    // contract remains the final authority.
    try {
      applyMove(
        match.board,
        match.variant,
        player === match.playerLight ? "light" : "dark",
        path,
      );
    } catch (cause) {
      if (cause instanceof RulesError) {
        throw new ValidationError(cause.message);
      }
      throw cause;
    }
    const result = await this.write(
      player,
      "make_move",
      [
        addressArg(player),
        nativeToScVal(matchId, { type: "u64" }),
        pathArg(path),
      ],
      options,
    );
    return result.hash;
  }

  async offerDraw(
    player: string,
    matchId: bigint,
    options: WriteOptions,
  ): Promise<string> {
    const match = await this.getMatch(matchId);
    this.requireActiveParticipant(match, player);
    const result = await this.write(
      player,
      "offer_draw",
      [addressArg(player), nativeToScVal(matchId, { type: "u64" })],
      options,
    );
    return result.hash;
  }

  async acceptDraw(
    player: string,
    matchId: bigint,
    options: WriteOptions,
  ): Promise<string> {
    const match = await this.getMatch(matchId);
    this.requireActiveParticipant(match, player);
    if (match.drawOfferedBy === null) {
      throw new ValidationError(messageForContractError("DrawNotOffered"));
    }
    if (match.drawOfferedBy === player) {
      throw new ValidationError(messageForContractError("NotDrawOffer"));
    }
    if (match.moveCount - match.drawOfferedAtMove >= 2) {
      throw new ValidationError(
        "That draw offer has expired — it was valid for 2 moves.",
      );
    }
    const result = await this.write(
      player,
      "accept_draw",
      [addressArg(player), nativeToScVal(matchId, { type: "u64" })],
      options,
    );
    return result.hash;
  }

  async resign(
    player: string,
    matchId: bigint,
    options: WriteOptions,
  ): Promise<string> {
    const match = await this.getMatch(matchId);
    this.requireActiveParticipant(match, player);
    const result = await this.write(
      player,
      "resign",
      [addressArg(player), nativeToScVal(matchId, { type: "u64" })],
      options,
    );
    return result.hash;
  }

  async claimTimeout(
    caller: string,
    matchId: bigint,
    options: WriteOptions,
  ): Promise<string> {
    const match = await this.getMatch(matchId);
    if (match.status !== "Active") {
      throw new ValidationError(messageForContractError("MatchNotActive"));
    }
    const nowSeconds = BigInt(Math.floor(Date.now() / 1000));
    if (nowSeconds <= match.moveDeadline) {
      throw new ValidationError(
        messageForContractError("DeadlineNotPassed"),
      );
    }
    const result = await this.write(
      caller,
      "claim_timeout",
      [addressArg(caller), nativeToScVal(matchId, { type: "u64" })],
      options,
    );
    return result.hash;
  }

  private requireActiveParticipant(match: Match, player: string): void {
    if (match.status !== "Active") {
      throw new ValidationError(messageForContractError("MatchNotActive"));
    }
    if (player !== match.playerLight && player !== match.playerDark) {
      throw new ValidationError(messageForContractError("NotParticipant"));
    }
  }
}

export function describeCause(cause: unknown): string {
  if (cause instanceof Error) return cause.message;
  return String(cause);
}

export function addressArg(address: string): xdr.ScVal {
  return new Address(address).toScVal();
}

export function optionAddressArg(address: string | null): xdr.ScVal {
  return address === null ? xdr.ScVal.scvVoid() : addressArg(address);
}

export function variantArg(variant: Variant): xdr.ScVal {
  return xdr.ScVal.scvVec([xdr.ScVal.scvSymbol(variant)]);
}

export function pathArg(path: number[]): xdr.ScVal {
  return xdr.ScVal.scvVec(
    path.map((square) => nativeToScVal(square, { type: "u32" })),
  );
}

function asRecord(value: unknown, what: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null) {
    throw new RpcError(`Malformed ${what} returned by the contract.`);
  }
  return value as Record<string, unknown>;
}

function enumName(value: unknown): string {
  // Soroban unit variants decode as [name]; tolerate a bare string.
  if (Array.isArray(value) && typeof value[0] === "string") return value[0];
  if (typeof value === "string") return value;
  throw new RpcError("Malformed enum returned by the contract.");
}

function optAddress(value: unknown): string | null {
  return value === null || value === undefined ? null : String(value);
}

export function decodeMatch(value: unknown): Match {
  const m = asRecord(value, "match");
  const status = enumName(m["status"]);
  const variant = enumName(m["variant"]);
  if (!isMatchStatus(status) || !isVariant(variant)) {
    throw new RpcError("Malformed match returned by the contract.");
  }
  const board = m["board"];
  return {
    id: BigInt(m["id"] as bigint),
    playerLight: String(m["player_light"]),
    playerDark: optAddress(m["player_dark"]),
    board:
      board instanceof Uint8Array
        ? new Uint8Array(board)
        : new Uint8Array(board as ArrayLike<number>),
    turn: String(m["turn"]),
    stake: BigInt(m["stake"] as bigint),
    status,
    winner: optAddress(m["winner"]),
    secondsPerMove: BigInt(m["seconds_per_move"] as bigint),
    moveDeadline: BigInt(m["move_deadline"] as bigint),
    moveCount: Number(m["move_count"]),
    drawOfferedBy: optAddress(m["draw_offered_by"]),
    drawOfferedAtMove: Number(m["draw_offered_at_move"]),
    variant,
  };
}

export function decodeStats(value: unknown): PlayerStats {
  const s = asRecord(value, "player stats");
  return {
    rating: Number(s["rating"]),
    wins: Number(s["wins"]),
    losses: Number(s["losses"]),
    draws: Number(s["draws"]),
    matchesPlayed: Number(s["matches_played"]),
  };
}


/** True for a well-formed Stellar account address (G...). */
export function isValidStellarAddress(address: string): boolean {
  return StrKey.isValidEd25519PublicKey(address);
}
