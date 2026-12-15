import { Address, Keypair, nativeToScVal, xdr } from "@stellar/stellar-sdk";
import { describe, expect, it, vi } from "vitest";
import {
  CheckersMateClient,
  TESTNET_PASSPHRASE,
  TESTNET_RPC_URL,
  type RpcTransport,
  type SimulateResult,
} from "../src/client";
import { ContractError, ContractNotDeployedError } from "../src/errors";

const CONTRACT_ID =
  "CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD2KM";
const LIGHT = Keypair.random().publicKey();
const DARK = Keypair.random().publicKey();

function sym(name: string): xdr.ScVal {
  return xdr.ScVal.scvSymbol(name);
}

function entry(key: string, val: xdr.ScVal): xdr.ScMapEntry {
  return new xdr.ScMapEntry({ key: sym(key), val });
}

function matchScVal(): xdr.ScVal {
  const board = new Uint8Array(64);
  board[40] = 1;
  board[17] = 3;
  return xdr.ScVal.scvMap([
    entry("board", xdr.ScVal.scvBytes(Buffer.from(board))),
    entry("draw_offered_at_move", nativeToScVal(0, { type: "u32" })),
    entry("draw_offered_by", xdr.ScVal.scvVoid()),
    entry("id", nativeToScVal(7n, { type: "u64" })),
    entry("move_count", nativeToScVal(3, { type: "u32" })),
    entry("move_deadline", nativeToScVal(1_800_000_000n, { type: "u64" })),
    entry("player_dark", new Address(DARK).toScVal()),
    entry("player_light", new Address(LIGHT).toScVal()),
    entry("seconds_per_move", nativeToScVal(300n, { type: "u64" })),
    entry("stake", nativeToScVal(25_000_000n, { type: "i128" })),
    entry("status", xdr.ScVal.scvVec([sym("Active")])),
    entry("turn", new Address(LIGHT).toScVal()),
    entry("variant", xdr.ScVal.scvVec([sym("Brazilian")])),
    entry("winner", xdr.ScVal.scvVoid()),
  ]);
}

function statsScVal(): xdr.ScVal {
  return xdr.ScVal.scvMap([
    entry("draws", nativeToScVal(1, { type: "u32" })),
    entry("losses", nativeToScVal(2, { type: "u32" })),
    entry("matches_played", nativeToScVal(6, { type: "u32" })),
    entry("rating", nativeToScVal(1040, { type: "u32" })),
    entry("wins", nativeToScVal(3, { type: "u32" })),
  ]);
}

function transportReturning(result: SimulateResult): RpcTransport {
  return {
    getAccountSequence: vi.fn(async () => "100"),
    simulate: vi.fn(async () => result),
    send: vi.fn(async () => ({ hash: "abc", status: "PENDING" as const })),
    getTransaction: vi.fn(async () => ({ status: "SUCCESS" as const })),
    getEvents: vi.fn(async () => ({
      events: [],
      latestLedger: 1,
      cursor: "c",
    })),
  };
}

function client(transport: RpcTransport): CheckersMateClient {
  return new CheckersMateClient(
    {
      contractId: CONTRACT_ID,
      rpcUrl: TESTNET_RPC_URL,
      networkPassphrase: TESTNET_PASSPHRASE,
      minStake: 10_000_000n,
      maxStake: 100_000_000n,
    },
    transport,
  );
}

describe("read client", () => {
  it("getMatch decodes the contract Match struct", async () => {
    const c = client(
      transportReturning({ returnValue: matchScVal(), latestLedger: 10 }),
    );
    const match = await c.getMatch(7n);
    expect(match.id).toBe(7n);
    expect(match.playerLight).toBe(LIGHT);
    expect(match.playerDark).toBe(DARK);
    expect(match.board).toHaveLength(64);
    expect(match.board[40]).toBe(1);
    expect(match.stake).toBe(25_000_000n);
    expect(match.status).toBe("Active");
    expect(match.variant).toBe("Brazilian");
    expect(match.winner).toBeNull();
    expect(match.drawOfferedBy).toBeNull();
    expect(match.moveCount).toBe(3);
  });

  it("getRating and getStats decode", async () => {
    const rating = client(
      transportReturning({
        returnValue: nativeToScVal(1040, { type: "u32" }),
        latestLedger: 10,
      }),
    );
    expect(await rating.getRating(LIGHT)).toBe(1040);
    const stats = client(
      transportReturning({ returnValue: statsScVal(), latestLedger: 10 }),
    );
    expect(await stats.getStats(LIGHT)).toEqual({
      rating: 1040,
      wins: 3,
      losses: 2,
      draws: 1,
      matchesPlayed: 6,
    });
  });

  it("unknown match id surfaces MatchNotFound as a typed error", async () => {
    const transport = transportReturning({
      error: "HostError: Error(Contract, #3)",
      latestLedger: 10,
    });
    await expect(client(transport).getMatch(99n)).rejects.toMatchObject({
      contractErrorName: "MatchNotFound",
    });
    // A named contract error is an answer: no retry.
    expect(transport.simulate).toHaveBeenCalledTimes(1);
  });

  it("retries once on a transient RPC failure, then succeeds", async () => {
    const transport = transportReturning({
      returnValue: nativeToScVal(1000, { type: "u32" }),
      latestLedger: 10,
    });
    let calls = 0;
    transport.simulate = vi.fn(async () => {
      calls++;
      if (calls === 1) throw new Error("socket reset");
      return {
        returnValue: nativeToScVal(1000, { type: "u32" }),
        latestLedger: 10,
      };
    });
    expect(await client(transport).getRating(LIGHT)).toBe(1000);
    expect(calls).toBe(2);
  });

  it("surfaces the failure after the single retry", async () => {
    const transport = transportReturning({ latestLedger: 10 });
    transport.simulate = vi.fn(async () => {
      throw new Error("connection refused");
    });
    await expect(client(transport).getRating(LIGHT)).rejects.toThrow(
      /did not respond/,
    );
    expect(transport.simulate).toHaveBeenCalledTimes(2);
  });

  it("refuses every call when no contract ID is configured", async () => {
    const c = new CheckersMateClient(
      {
        contractId: null,
        rpcUrl: TESTNET_RPC_URL,
        networkPassphrase: TESTNET_PASSPHRASE,
        minStake: null,
        maxStake: null,
      },
      transportReturning({ latestLedger: 10 }),
    );
    expect(c.isDeployed).toBe(false);
    await expect(c.getMatch(1n)).rejects.toBeInstanceOf(
      ContractNotDeployedError,
    );
    await expect(c.getRating(LIGHT)).rejects.toBeInstanceOf(
      ContractNotDeployedError,
    );
  });

  it("ContractError carries the plain message", () => {
    const err = new ContractError("MatchNotFound");
    expect(err.message).toBe("That match does not exist.");
  });
});
