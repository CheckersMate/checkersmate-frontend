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
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";
import {
  ContractNotDeployedError,
  RpcError,
  parseContractError,
} from "./errors";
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

