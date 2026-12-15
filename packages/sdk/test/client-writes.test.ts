import {
  Address,
  Keypair,
  TransactionBuilder,
  nativeToScVal,
  xdr,
} from "@stellar/stellar-sdk";
import { describe, expect, it, vi } from "vitest";
import {
  CheckersMateClient,
  TESTNET_PASSPHRASE,
  TESTNET_RPC_URL,
  type RpcTransport,
  type SimulateResult,
  type WriteOptions,
} from "../src/client";

const CONTRACT_ID =
  "CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD2KM";
const LIGHT = Keypair.random().publicKey();
const DARK = Keypair.random().publicKey();
const OUTSIDER = Keypair.random().publicKey();

function sym(name: string): xdr.ScVal {
  return xdr.ScVal.scvSymbol(name);
}
function entry(key: string, val: xdr.ScVal): xdr.ScMapEntry {
  return new xdr.ScMapEntry({ key: sym(key), val });
}

interface MatchOverrides {
  status?: string;
  playerDark?: string | null;
  turn?: string;
  stake?: bigint;
  moveDeadline?: bigint;
  drawOfferedBy?: string | null;
  moveCount?: number;
  drawOfferedAtMove?: number;
}

function matchScVal(over: MatchOverrides = {}): xdr.ScVal {
  const dark = over.playerDark === undefined ? DARK : over.playerDark;
  const offeredBy =
    over.drawOfferedBy === undefined ? null : over.drawOfferedBy;
  return xdr.ScVal.scvMap([
    entry(
      "board",
      xdr.ScVal.scvBytes(
        Buffer.from(
          (() => {
            const board = new Uint8Array(64);
            board[40] = 1; // light man, row 5 col 0
            board[7] = 3; // dark man far away, no capture available
            return board;
          })(),
        ),
      ),
    ),
    entry(
      "draw_offered_at_move",
      nativeToScVal(over.drawOfferedAtMove ?? 0, { type: "u32" }),
    ),
    entry(
      "draw_offered_by",
      offeredBy ? new Address(offeredBy).toScVal() : xdr.ScVal.scvVoid(),
    ),
    entry("id", nativeToScVal(7n, { type: "u64" })),
    entry("move_count", nativeToScVal(over.moveCount ?? 0, { type: "u32" })),
    entry(
      "move_deadline",
      nativeToScVal(over.moveDeadline ?? 1_800_000_000n, { type: "u64" }),
    ),
    entry(
      "player_dark",
      dark ? new Address(dark).toScVal() : xdr.ScVal.scvVoid(),
    ),
    entry("player_light", new Address(LIGHT).toScVal()),
    entry("seconds_per_move", nativeToScVal(300n, { type: "u64" })),
    entry("stake", nativeToScVal(over.stake ?? 25_000_000n, { type: "i128" })),
    entry("status", xdr.ScVal.scvVec([sym(over.status ?? "Active")])),
    entry("turn", new Address(over.turn ?? LIGHT).toScVal()),
    entry("variant", xdr.ScVal.scvVec([sym("English")])),
    entry("winner", xdr.ScVal.scvVoid()),
  ]);
}

function methodOf(txXdr: string): string {
  const tx = TransactionBuilder.fromXDR(txXdr, TESTNET_PASSPHRASE);
  if (!("operations" in tx)) throw new Error("not a transaction");
  const op = tx.operations[0];
  if (!op || op.type !== "invokeHostFunction") throw new Error("bad op");
  const hostFn = op.func as unknown as {
    invokeContract?: { functionName: { toString(): string } };
  };
  if (!hostFn.invokeContract) throw new Error("not an invocation");
  return hostFn.invokeContract.functionName.toString();
}

interface MockState {
  match: MatchOverrides;
  ratings: Record<string, number>;
  writeSimError?: string;
  sendStatus?: "PENDING" | "ERROR" | "TRY_AGAIN_LATER";
  txStatus?: "SUCCESS" | "FAILED" | "NOT_FOUND";
  signed: string[];
  sent: string[];
  writeMethods: string[];
}

function mockTransport(state: MockState): RpcTransport {
  return {
    getAccountSequence: vi.fn(async () => "100"),
    simulate: vi.fn(async (txXdr: string): Promise<SimulateResult> => {
      const method = methodOf(txXdr);
      if (method === "get_match") {
        return { returnValue: matchScVal(state.match), latestLedger: 10 };
      }
      if (method === "get_rating") {
        // Rating keyed by call order is brittle; tests set a
        // single rating for everyone unless they override simulate.
        const rating = state.ratings["*"] ?? 1000;
        return {
          returnValue: nativeToScVal(rating, { type: "u32" }),
          latestLedger: 10,
        };
      }
      state.writeMethods.push(method);
      if (state.writeSimError) {
        return { error: state.writeSimError, latestLedger: 10 };
      }
      return { assembledXdr: txXdr, latestLedger: 10 };
    }),
    send: vi.fn(async (txXdr: string) => {
      state.sent.push(txXdr);
      return { hash: "deadbeef", status: state.sendStatus ?? "PENDING" };
    }),
    getTransaction: vi.fn(async () => ({
      status: state.txStatus ?? "SUCCESS",
      returnValue: nativeToScVal(7n, { type: "u64" }),
      ledger: 11,
    })),
    getEvents: vi.fn(async () => ({
      events: [],
      latestLedger: 10,
      cursor: "c",
    })),
  };
}

function freshState(over: Partial<MockState> = {}): MockState {
  return {
    match: {},
    ratings: {},
    signed: [],
    sent: [],
    writeMethods: [],
    ...over,
  };
}

function client(state: MockState): CheckersMateClient {
  return new CheckersMateClient(
    {
      contractId: CONTRACT_ID,
      rpcUrl: TESTNET_RPC_URL,
      networkPassphrase: TESTNET_PASSPHRASE,
      minStake: 10_000_000n,
      maxStake: 100_000_000n,
    },
    mockTransport(state),
  );
}

function options(state: MockState): WriteOptions {
  return {
    sign: async (xdrText: string) => {
      state.signed.push(xdrText);
      return xdrText;
    },
    sleep: async () => undefined,
    pollAttempts: 3,
    pollIntervalMs: 0,
  };
}

describe("write client", () => {
  it("createMatch validates, simulates, signs, submits, returns id", async () => {
    const state = freshState();
    const created = await client(state).createMatch(
      LIGHT,
      null,
      20_000_000n,
      300,
      "English",
      options(state),
    );
    expect(created.matchId).toBe(7n);
    expect(created.hash).toBe("deadbeef");
    expect(state.writeMethods).toEqual(["create_match"]);
    expect(state.signed).toHaveLength(1);
    expect(state.sent).toHaveLength(1);
  });

  it("createMatch rejects stake outside global range", async () => {
    const state = freshState();
    await expect(
      client(state).createMatch(LIGHT, null, 5_000_000n, 300, "English", options(state)),
    ).rejects.toThrow(/between 1 USDC and 10 USDC/);
    await expect(
      client(state).createMatch(LIGHT, null, 110_000_000n, 300, "English", options(state)),
    ).rejects.toThrow(/between 1 USDC and 10 USDC/);
    expect(state.sent).toHaveLength(0);
  });

  it("createMatch rejects stake above the creator bracket cap", async () => {
    // Rating 1000 caps at 25% of 10 USDC = 2.5 USDC.
    const state = freshState();
    await expect(
      client(state).createMatch(LIGHT, null, 30_000_000n, 300, "English", options(state)),
    ).rejects.toThrow(/bracket's cap of 2.5 USDC/);
  });

  it("createMatch rejects bad time control and self-challenge", async () => {
    const state = freshState();
    await expect(
      client(state).createMatch(LIGHT, null, 20_000_000n, 30, "English", options(state)),
    ).rejects.toThrow(/60 seconds and 7 days/);
    await expect(
      client(state).createMatch(LIGHT, null, 20_000_000n, 604_801, "English", options(state)),
    ).rejects.toThrow(/60 seconds and 7 days/);
    await expect(
      client(state).createMatch(LIGHT, LIGHT, 20_000_000n, 300, "English", options(state)),
    ).rejects.toThrow(/cannot challenge yourself/);
  });

  it("simulation failure surfaces the contract error by name and sends nothing", async () => {
    const state = freshState({
      writeSimError: "HostError: Error(Contract, #12)",
    });
    await expect(
      client(state).createMatch(LIGHT, null, 20_000_000n, 300, "English", options(state)),
    ).rejects.toMatchObject({ contractErrorName: "StakeOutOfRange" });
    expect(state.signed).toHaveLength(0);
    expect(state.sent).toHaveLength(0);
  });

  it("acceptMatch happy path and blocked reasons", async () => {
    const open = freshState({ match: { status: "Open", playerDark: null } });
    const hash = await client(open).acceptMatch(DARK, 7n, options(open));
    expect(hash).toBe("deadbeef");
    expect(open.writeMethods).toEqual(["accept_match"]);

    const own = freshState({ match: { status: "Open", playerDark: null } });
    await expect(
      client(own).acceptMatch(LIGHT, 7n, options(own)),
    ).rejects.toThrow(/your own challenge/);

    const direct = freshState({
      match: { status: "Open", playerDark: DARK },
    });
    await expect(
      client(direct).acceptMatch(OUTSIDER, 7n, options(direct)),
    ).rejects.toThrow(/different opponent/);

    const closed = freshState({ match: { status: "Active" } });
    await expect(
      client(closed).acceptMatch(DARK, 7n, options(closed)),
    ).rejects.toThrow(/no longer open/);
  });

  it("acceptMatch blocks rating gap over 400 with exact numbers", async () => {
    const state = freshState({
      match: { status: "Open", playerDark: null },
    });
    const transport = mockTransport(state);
    let ratingCalls = 0;
    const baseSimulate = transport.simulate;
    transport.simulate = vi.fn(async (txXdr: string) => {
      if (methodOf(txXdr) === "get_rating") {
        ratingCalls++;
        return {
          returnValue: nativeToScVal(ratingCalls === 1 ? 1600 : 1000, {
            type: "u32",
          }),
          latestLedger: 10,
        };
      }
      return baseSimulate(txXdr);
    });
    const c = new CheckersMateClient(
      {
        contractId: CONTRACT_ID,
        rpcUrl: TESTNET_RPC_URL,
        networkPassphrase: TESTNET_PASSPHRASE,
        minStake: 10_000_000n,
        maxStake: 100_000_000n,
      },
      transport,
    );
    await expect(c.acceptMatch(DARK, 7n, options(state))).rejects.toThrow(
      /Rating gap 600 — the limit is 400/,
    );
    expect(state.sent).toHaveLength(0);
  });

  it("cancel, move, draw, resign, timeout each call their method", async () => {
    const cancel = freshState({
      match: { status: "Open", playerDark: null },
    });
    await client(cancel).cancelMatch(LIGHT, 7n, options(cancel));
    expect(cancel.writeMethods).toEqual(["cancel_match"]);

    const move = freshState();
    await client(move).makeMove(LIGHT, 7n, [40, 33], options(move));
    expect(move.writeMethods).toEqual(["make_move"]);

    const offer = freshState();
    await client(offer).offerDraw(DARK, 7n, options(offer));
    expect(offer.writeMethods).toEqual(["offer_draw"]);

    const acceptDraw = freshState({
      match: { drawOfferedBy: DARK, moveCount: 5, drawOfferedAtMove: 4 },
    });
    await client(acceptDraw).acceptDraw(LIGHT, 7n, options(acceptDraw));
    expect(acceptDraw.writeMethods).toEqual(["accept_draw"]);

    const resign = freshState();
    await client(resign).resign(DARK, 7n, options(resign));
    expect(resign.writeMethods).toEqual(["resign"]);

    const timeout = freshState({
      match: { moveDeadline: 1n },
    });
    await client(timeout).claimTimeout(OUTSIDER, 7n, options(timeout));
    expect(timeout.writeMethods).toEqual(["claim_timeout"]);
  });

  it("move, draw and timeout validation failures name the rule", async () => {
    const wrongTurn = freshState({ match: { turn: DARK } });
    await expect(
      client(wrongTurn).makeMove(LIGHT, 7n, [40, 33], options(wrongTurn)),
    ).rejects.toThrow(/not your turn/);

    const shortPath = freshState();
    await expect(
      client(shortPath).makeMove(LIGHT, 7n, [40], options(shortPath)),
    ).rejects.toThrow(/starting square/);

    const noOffer = freshState();
    await expect(
      client(noOffer).acceptDraw(LIGHT, 7n, options(noOffer)),
    ).rejects.toThrow(/No draw offer/);

    const ownOffer = freshState({ match: { drawOfferedBy: LIGHT } });
    await expect(
      client(ownOffer).acceptDraw(LIGHT, 7n, options(ownOffer)),
    ).rejects.toThrow(/your own draw offer/);

    const expired = freshState({
      match: { drawOfferedBy: DARK, moveCount: 6, drawOfferedAtMove: 4 },
    });
    await expect(
      client(expired).acceptDraw(LIGHT, 7n, options(expired)),
    ).rejects.toThrow(/expired/);

    const early = freshState({
      match: { moveDeadline: 4_102_444_800n },
    });
    await expect(
      client(early).claimTimeout(LIGHT, 7n, options(early)),
    ).rejects.toThrow(/deadline has not passed/);

    const outsider = freshState();
    await expect(
      client(outsider).resign(OUTSIDER, 7n, options(outsider)),
    ).rejects.toThrow(/not a player/);
  });

  it("send ERROR and poll FAILED and poll timeout surface plainly", async () => {
    const sendError = freshState({ sendStatus: "ERROR" });
    await expect(
      client(sendError).resign(LIGHT, 7n, options(sendError)),
    ).rejects.toThrow(/network rejected/);

    const busy = freshState({ sendStatus: "TRY_AGAIN_LATER" });
    await expect(
      client(busy).resign(LIGHT, 7n, options(busy)),
    ).rejects.toThrow(/busy/);

    const failed = freshState({ txStatus: "FAILED" });
    await expect(
      client(failed).resign(LIGHT, 7n, options(failed)),
    ).rejects.toThrow(/failed on chain/);

    const pending = freshState({ txStatus: "NOT_FOUND" });
    await expect(
      client(pending).resign(LIGHT, 7n, options(pending)),
    ).rejects.toThrow(/do not submit it twice/);
  });

  it("a declined signature propagates and nothing is sent", async () => {
    const state = freshState();
    const declining: WriteOptions = {
      sign: async () => {
        throw new Error("User declined access");
      },
      sleep: async () => undefined,
    };
    await expect(client(state).resign(LIGHT, 7n, declining)).rejects.toThrow(
      /declined/,
    );
    expect(state.sent).toHaveLength(0);
  });
});
