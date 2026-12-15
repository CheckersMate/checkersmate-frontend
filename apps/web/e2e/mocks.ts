// E2E mocks: Freighter (postMessage protocol), Soroban RPC
// (JSON-RPC), Horizon balance, and the backend API. Nothing here
// touches a real network, wallet, or contract.

import {
  Address,
  Keypair,
  TransactionBuilder,
  nativeToScVal,
  xdr,
} from "@stellar/stellar-sdk";
import type { Page, Route } from "@playwright/test";

export const TESTNET_PASSPHRASE = "Test SDF Network ; September 2015";

// The app runs on http://127.0.0.1:3100 and every mocked API is
// cross-origin, so the browser sends CORS preflights for the
// JSON POSTs and rejects fulfilled responses without an
// Access-Control-Allow-Origin header. Answer preflights and put
// CORS headers on every mocked response, like the real APIs do.
const CORS_HEADERS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "content-type",
};

async function fulfillJson(route: Route, body: unknown): Promise<void> {
  if (route.request().method() === "OPTIONS") {
    await route.fulfill({ status: 204, headers: CORS_HEADERS });
    return;
  }
  await route.fulfill({
    contentType: "application/json",
    headers: CORS_HEADERS,
    body: JSON.stringify(body),
  });
}
export const LIGHT = Keypair.random();
export const DARK = Keypair.random();

export interface MockMatchState {
  status: "Open" | "Active" | "Finished" | "Cancelled";
  playerDark: string | null;
  turn: string;
  board: number[];
  moveCount: number;
  drawOfferedBy: string | null;
  drawOfferedAtMove: number;
  moveDeadline: number;
  winner: string | null;
}

export function initialEnglishBoard(): number[] {
  const board = new Array<number>(64).fill(0);
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      if ((row + col) % 2 === 1) {
        if (row < 3) board[row * 8 + col] = 3;
        else if (row >= 5) board[row * 8 + col] = 1;
      }
    }
  }
  return board;
}

export function defaultMatch(): MockMatchState {
  return {
    status: "Open",
    playerDark: null,
    turn: LIGHT.publicKey(),
    board: initialEnglishBoard(),
    moveCount: 0,
    drawOfferedBy: null,
    drawOfferedAtMove: 0,
    moveDeadline: 0,
    winner: null,
  };
}

/** Freighter extension mock over its postMessage protocol. */
export async function mockFreighter(
  page: Page,
  address: string,
): Promise<void> {
  await page.addInitScript(
    ({ addr, passphrase }) => {
      window.addEventListener("message", (event) => {
        const data = event.data as {
          source?: string;
          messageId?: number;
          type?: string;
          transactionXdr?: string;
        } | null;
        if (!data || data.source !== "FREIGHTER_EXTERNAL_MSG_REQUEST") {
          return;
        }
        const respond = (fields: Record<string, unknown>) => {
          window.postMessage(
            {
              source: "FREIGHTER_EXTERNAL_MSG_RESPONSE",
              messagedId: data.messageId,
              ...fields,
            },
            window.location.origin,
          );
        };
        switch (data.type) {
          case "REQUEST_CONNECTION_STATUS":
            respond({ isConnected: true });
            break;
          case "REQUEST_ACCESS":
          case "REQUEST_PUBLIC_KEY":
            respond({ publicKey: addr });
            break;
          case "REQUEST_NETWORK_DETAILS":
            respond({
              networkDetails: {
                network: "TESTNET",
                networkName: "Test Net",
                networkUrl: "https://horizon-testnet.stellar.org",
                networkPassphrase: passphrase,
                sorobanRpcUrl: "https://soroban-testnet.stellar.org",
              },
            });
            break;
          case "SUBMIT_TRANSACTION":
            respond({
              signedTransaction: data.transactionXdr,
              signerAddress: addr,
            });
            break;
          default:
            respond({});
        }
      });
    },
    { addr: address, passphrase: TESTNET_PASSPHRASE },
  );
}

function sym(name: string): xdr.ScVal {
  return xdr.ScVal.scvSymbol(name);
}
function entry(key: string, val: xdr.ScVal): xdr.ScMapEntry {
  return new xdr.ScMapEntry({ key: sym(key), val });
}

function matchScVal(state: MockMatchState): xdr.ScVal {
  return xdr.ScVal.scvMap([
    entry("board", xdr.ScVal.scvBytes(Buffer.from(state.board))),
    entry(
      "draw_offered_at_move",
      nativeToScVal(state.drawOfferedAtMove, { type: "u32" }),
    ),
    entry(
      "draw_offered_by",
      state.drawOfferedBy
        ? new Address(state.drawOfferedBy).toScVal()
        : xdr.ScVal.scvVoid(),
    ),
    entry("id", nativeToScVal(7n, { type: "u64" })),
    entry("move_count", nativeToScVal(state.moveCount, { type: "u32" })),
    entry(
      "move_deadline",
      nativeToScVal(BigInt(state.moveDeadline), { type: "u64" }),
    ),
    entry(
      "player_dark",
      state.playerDark
        ? new Address(state.playerDark).toScVal()
        : xdr.ScVal.scvVoid(),
    ),
    entry("player_light", new Address(LIGHT.publicKey()).toScVal()),
    entry("seconds_per_move", nativeToScVal(300n, { type: "u64" })),
    entry("stake", nativeToScVal(20_000_000n, { type: "i128" })),
    entry("status", xdr.ScVal.scvVec([sym(state.status)])),
    entry("turn", new Address(state.turn).toScVal()),
    entry("variant", xdr.ScVal.scvVec([sym("English")])),
    entry(
      "winner",
      state.winner
        ? new Address(state.winner).toScVal()
        : xdr.ScVal.scvVoid(),
    ),
  ]);
}

function sorobanDataXdr(): string {
  return new xdr.SorobanTransactionData({
    ext: xdr.SorobanTransactionDataExt.v0(),
    resources: new xdr.SorobanResources({
      footprint: new xdr.LedgerFootprint({ readOnly: [], readWrite: [] }),
      instructions: 0,
      diskReadBytes: 0,
      writeBytes: 0,
    }),
    resourceFee: 100n,
  }).toXDR("base64");
}

function accountEntryXdr(address: string): string {
  const account = new xdr.AccountEntry({
    accountId: Keypair.fromPublicKey(address).xdrAccountId(),
    balance: 100_000_000n,
    seqNum: 100n,
    numSubEntries: 0,
    inflationDest: null,
    flags: 0,
    homeDomain: "",
    thresholds: Buffer.from([1, 0, 0, 0]),
    signers: [],
    ext: xdr.AccountEntryExt.v0(),
  });
  return xdr.LedgerEntryData.account(account).toXDR("base64");
}

function transactionResultXdr(): string {
  return new xdr.TransactionResult({
    feeCharged: 100n,
    result: xdr.TransactionResultResult.txSuccess([
      xdr.OperationResult.opInner(
        xdr.OperationResultTr.invokeHostFunction(
          xdr.InvokeHostFunctionResult.invokeHostFunctionSuccess(
            Buffer.alloc(32),
          ),
        ),
      ),
    ]),
    ext: xdr.TransactionResultExt.v0(),
  }).toXDR("base64");
}

function transactionMetaXdr(returnValue: xdr.ScVal): string {
  return xdr.TransactionMeta.v3(
    new xdr.TransactionMetaV3({
      ext: xdr.ExtensionPoint.v0(),
      txChangesBefore: [],
      operations: [],
      txChangesAfter: [],
      sorobanMeta: new xdr.SorobanTransactionMeta({
        ext: xdr.SorobanTransactionMetaExt.v0(),
        events: [],
        returnValue,
        diagnosticEvents: [],
      }),
    }),
  ).toXDR("base64");
}

function invocationMethod(txXdr: string): string {
  const tx = TransactionBuilder.fromXDR(txXdr, TESTNET_PASSPHRASE);
  if (!("operations" in tx)) return "";
  const op = tx.operations[0];
  if (!op || op.type !== "invokeHostFunction") return "";
  const hostFn = op.func as unknown as {
    invokeContract?: { functionName: { toString(): string } };
  };
  return hostFn.invokeContract?.functionName.toString() ?? "";
}

export interface MockRpc {
  state: MockMatchState;
  writeMethods: string[];
}

/**
 * Soroban RPC mock. Reads serve the shared match state; writes
 * mutate it the way the contract would, so flows can chain
 * (create -> accept -> move -> draw -> resign -> timeout).
 */
export async function mockRpc(page: Page): Promise<MockRpc> {
  const mock: MockRpc = { state: defaultMatch(), writeMethods: [] };
  let lastEnvelope = "";
  await page.route(
    /^https:\/\/soroban-testnet\.stellar\.org(\/.*)?$/,
    async (route: Route) => {
    if (route.request().method() === "OPTIONS") {
      await route.fulfill({ status: 204, headers: CORS_HEADERS });
      return;
    }
    const body = route.request().postDataJSON() as {
      id: number;
      method: string;
      params: Record<string, unknown>;
    };
    const reply = (result: unknown) =>
      fulfillJson(route, { jsonrpc: "2.0", id: body.id, result });
    switch (body.method) {
      case "getLedgerEntries": {
        return reply({
          entries: [
            {
              key: String(
                (body.params["keys"] as string[] | undefined)?.[0] ?? "",
              ),
              xdr: accountEntryXdr(LIGHT.publicKey()),
              lastModifiedLedgerSeq: 999,
            },
          ],
          latestLedger: 1000,
        });
      }
      case "simulateTransaction": {
        const method = invocationMethod(
          String(body.params["transaction"] ?? ""),
        );
        let returnValue: xdr.ScVal;
        if (method === "get_match") returnValue = matchScVal(mock.state);
        else if (method === "get_rating") {
          returnValue = nativeToScVal(1000, { type: "u32" });
        } else if (method === "get_stats") {
          returnValue = xdr.ScVal.scvMap([
            entry("draws", nativeToScVal(0, { type: "u32" })),
            entry("losses", nativeToScVal(0, { type: "u32" })),
            entry("matches_played", nativeToScVal(0, { type: "u32" })),
            entry("rating", nativeToScVal(1000, { type: "u32" })),
            entry("wins", nativeToScVal(0, { type: "u32" })),
          ]);
        } else {
          returnValue = nativeToScVal(7n, { type: "u64" });
        }
        return reply({
          transactionData: sorobanDataXdr(),
          minResourceFee: "100",
          results: [{ auth: [], xdr: returnValue.toXDR("base64") }],
          latestLedger: 1000,
          events: [],
        });
      }
      case "sendTransaction": {
        lastEnvelope = String(body.params["transaction"] ?? "");
        const method = invocationMethod(lastEnvelope);
        mock.writeMethods.push(method);
        const now = Math.floor(Date.now() / 1000);
        if (method === "create_match") {
          mock.state = defaultMatch();
        } else if (method === "accept_match") {
          mock.state.status = "Active";
          mock.state.playerDark = DARK.publicKey();
          mock.state.turn = DARK.publicKey();
          mock.state.moveDeadline = now + 300;
        } else if (method === "make_move") {
          mock.state.moveCount += 1;
          mock.state.turn =
            mock.state.turn === LIGHT.publicKey()
              ? DARK.publicKey()
              : LIGHT.publicKey();
          mock.state.moveDeadline = now + 300;
          if (
            mock.state.drawOfferedBy !== null &&
            mock.state.moveCount - mock.state.drawOfferedAtMove >= 2
          ) {
            mock.state.drawOfferedBy = null;
          }
        } else if (method === "offer_draw") {
          mock.state.drawOfferedBy = LIGHT.publicKey();
          mock.state.drawOfferedAtMove = mock.state.moveCount;
        } else if (method === "accept_draw") {
          mock.state.status = "Finished";
          mock.state.winner = null;
        } else if (method === "resign") {
          mock.state.status = "Finished";
          mock.state.winner = DARK.publicKey();
        } else if (method === "claim_timeout") {
          mock.state.status = "Finished";
          mock.state.winner = LIGHT.publicKey();
        } else if (method === "cancel_match") {
          mock.state.status = "Cancelled";
        }
        return reply({
          hash: "a".repeat(64),
          status: "PENDING",
          latestLedger: 1000,
          latestLedgerCloseTime: now,
        });
      }
      case "getTransaction": {
        return reply({
          status: "SUCCESS",
          ledger: 1001,
          createdAt: Math.floor(Date.now() / 1000),
          applicationOrder: 1,
          feeBump: false,
          txHash: "a".repeat(64),
          envelopeXdr: lastEnvelope,
          resultXdr: transactionResultXdr(),
          resultMetaXdr: transactionMetaXdr(
            nativeToScVal(7n, { type: "u64" }),
          ),
        });
      }
      case "getEvents": {
        return reply({
          events: [],
          latestLedger: 1000,
          oldestLedger: 1,
          latestLedgerCloseTime: new Date().toISOString(),
          cursor: "cursor-1",
        });
      }
      default:
        return reply({});
    }
    },
  );
  return mock;
}

export async function mockHorizon(page: Page): Promise<void> {
  await page.route(
    /^https:\/\/horizon-testnet\.stellar\.org(\/.*)?$/,
    async (route: Route) => {
      await fulfillJson(route, {
        balances: [
          {
            asset_type: "credit_alphanum4",
            asset_code: "USDC",
            asset_issuer:
              "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
            balance: "50.0000000",
          },
        ],
      });
    },
  );
}

export async function mockBackend(page: Page): Promise<void> {
  await page.route(
    /^https:\/\/api\.checkersmate\.test(\/.*)?$/,
    async (route: Route) => {
      const url = new URL(route.request().url());
      const method = route.request().method();
      const json = (body: unknown) => fulfillJson(route, body);
      if (url.pathname === "/health") {
        return json({ latestLedger: 1000, lag: 0, gap: null });
      }
      if (url.pathname === "/matches/open") {
        return json({
          challenges: [
            {
              matchId: "7",
              creator: LIGHT.publicKey(),
              opponent: null,
              variant: "English",
              stakeStroops: "20000000",
              secondsPerMove: 300,
              creatorRating: 1000,
              createdLedger: 990,
            },
          ],
        });
      }
      if (url.pathname === "/matches/7") {
        return json({
          matchId: "7",
          creator: LIGHT.publicKey(),
          opponent: DARK.publicKey(),
          variant: "English",
          stakeStroops: "20000000",
          secondsPerMove: 300,
          status: "Active",
          winner: null,
          finishReason: null,
          board: initialEnglishBoard(),
          moves: [],
          ratingChanges: null,
        });
      }
      if (url.pathname === "/bot-games" && method === "POST") {
        return json({
          id: "bot-1",
          variant: "Brazilian",
          band: 1200,
          board: initialEnglishBoard(),
          turn: "light",
          status: "active",
          winner: null,
          lastBotMove: null,
        });
      }
      if (url.pathname === "/bot-games/bot-1/move" && method === "POST") {
        return json({
          id: "bot-1",
          variant: "Brazilian",
          band: 1200,
          board: initialEnglishBoard(),
          turn: "dark",
          status: "finished",
          winner: "light",
          lastBotMove: null,
        });
      }
      if (url.pathname === "/leaderboard") {
        return json({ players: [] });
      }
      if (url.pathname.endsWith("/matches")) {
        return json({ matches: [] });
      }
      return json({});
    },
  );
}

export async function mockAll(page: Page, address: string): Promise<MockRpc> {
  await mockFreighter(page, address);
  const rpc = await mockRpc(page);
  await mockHorizon(page);
  await mockBackend(page);
  return rpc;
}
