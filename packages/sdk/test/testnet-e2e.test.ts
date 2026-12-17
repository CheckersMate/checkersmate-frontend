// Gated testnet end-to-end test. Skipped unless TESTNET_E2E=1.
//
// Plays a full staked English match through the SDK against the
// deployed Stellar testnet contract: two fresh players are
// generated and funded in-test (friendbot XLM, USDC trustline,
// testnet USDC bought on the Stellar DEX), so no secrets are
// needed or stored. Asserts escrow movements, negative
// rejections, board state after every ply, exact settlement and
// the ELO rating update. Testnet only; never mainnet.
//
// Run it with:
//   TESTNET_E2E=1 pnpm --filter @checkersmate/sdk exec vitest run test/testnet-e2e.test.ts
// Optional overrides: TESTNET_E2E_CONTRACT_ID, TESTNET_E2E_RPC_URL,
// TESTNET_E2E_HORIZON_URL.
import {
  Account,
  Address,
  Asset,
  BASE_FEE,
  Contract,
  Horizon,
  Keypair,
  Networks,
  Operation,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  scValToNative,
} from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import {
  CheckersMateClient,
  TESTNET_RPC_URL,
  pathArg,
} from "../src/client";
import { applyMove, initialBoard } from "../src/rules";

const ENABLED = process.env.TESTNET_E2E === "1";
const CONTRACT_ID =
  process.env.TESTNET_E2E_CONTRACT_ID ??
  "CBQRX6MMPKQSMIPJA27UO7D2CFYBXKMTD2J7XF6O2SUKSJAJ6RBL2RPR";
const RPC_URL = process.env.TESTNET_E2E_RPC_URL ?? TESTNET_RPC_URL;
const HORIZON_URL =
  process.env.TESTNET_E2E_HORIZON_URL ??
  "https://horizon-testnet.stellar.org";
const PASSPHRASE = Networks.TESTNET;
const USDC = new Asset(
  "USDC",
  "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
);
const STAKE = 10_000_000n; // 1 USDC, the contract minimum
const FUNDING_USDC = "5";

// Cooperative English line: dark moves first, light captures all
// 12 dark pieces in 22 plies (includes multi-jumps).
const LINE: number[][] = [
  [19, 26], [44, 37], [23, 30], [37, 23], [12, 19], [51, 44],
  [26, 33], [40, 26, 12], [5, 19], [23, 5], [17, 26], [5, 14],
  [10, 17], [14, 28, 10, 24], [1, 10], [42, 35], [3, 12],
  [35, 17, 3], [7, 14], [3, 21, 7], [8, 17], [24, 10],
];

const horizon = new Horizon.Server(HORIZON_URL);
const rpcServer = new rpc.Server(RPC_URL);

async function friendbot(address: string): Promise<void> {
  const res = await fetch(`https://friendbot.stellar.org/?addr=${address}`);
  if (!res.ok) throw new Error(`friendbot failed: ${res.status}`);
}

async function classicTx(
  kp: Keypair,
  ops: ReturnType<typeof Operation.changeTrust>[],
): Promise<void> {
  const account = await horizon.loadAccount(kp.publicKey());
  const builder = new TransactionBuilder(account, {
    fee: "100000",
    networkPassphrase: PASSPHRASE,
  });
  for (const op of ops) builder.addOperation(op);
  const tx = builder.setTimeout(180).build();
  tx.sign(kp);
  await horizon.submitTransaction(tx);
}

/** USDC balance in stroops, via Horizon. */
async function usdcStroops(address: string): Promise<bigint> {
  const account = await horizon.loadAccount(address);
  const line = account.balances.find(
    (b) =>
      b.asset_type !== "native" &&
      "asset_code" in b &&
      b.asset_code === "USDC",
  );
  if (!line) return 0n;
  const [whole = "0", frac = ""] = line.balance.split(".");
  return BigInt(whole) * 10_000_000n + BigInt(frac.padEnd(7, "0"));
}

/** Contract escrow balance in stroops, via the USDC SAC. */
async function escrowStroops(): Promise<bigint> {
  const sac = USDC.contractId(PASSPHRASE);
  const tx = new TransactionBuilder(
    new Account(
      "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF",
      "0",
    ),
    { fee: BASE_FEE, networkPassphrase: PASSPHRASE },
  )
    .addOperation(
      new Contract(sac).call(
        "balance",
        new Address(CONTRACT_ID).toScVal(),
      ),
    )
    .setTimeout(180)
    .build();
  const sim = await rpcServer.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim))
    throw new Error(`escrow balance simulation failed: ${sim.error}`);
  return BigInt(scValToNative(sim.result!.retval) as bigint);
}

function signer(kp: Keypair) {
  return async (unsignedXdr: string): Promise<string> => {
    const tx = TransactionBuilder.fromXDR(unsignedXdr, PASSPHRASE);
    tx.sign(kp);
    return tx.toXDR();
  };
}

async function fundedPlayer(): Promise<Keypair> {
  const kp = Keypair.random();
  await friendbot(kp.publicKey());
  await classicTx(kp, [Operation.changeTrust({ asset: USDC })]);
  // Buy testnet USDC on the Stellar DEX with friendbot XLM.
  await classicTx(kp, [
    Operation.pathPaymentStrictReceive({
      sendAsset: Asset.native(),
      sendMax: "500",
      destination: kp.publicKey(),
      destAsset: USDC,
      destAmount: FUNDING_USDC,
      path: [],
    }) as never,
  ]);
  return kp;
}

describe.skipIf(!ENABLED)("testnet e2e (TESTNET_E2E=1)", () => {
  it(
    "plays a staked match to settlement with exact ratings",
    async () => {
      const light = await fundedPlayer();
      const dark = await fundedPlayer();
      const client = new CheckersMateClient({
        contractId: CONTRACT_ID,
        rpcUrl: RPC_URL,
        networkPassphrase: PASSPHRASE,
        minStake: 10_000_000n,
        maxStake: 100_000_000n,
      });

      expect(await client.getRating(light.publicKey())).toBe(1000);
      expect(await client.getRating(dark.publicKey())).toBe(1000);
      const lightBefore = await usdcStroops(light.publicKey());
      const darkBefore = await usdcStroops(dark.publicKey());
      const escrowBefore = await escrowStroops();
      expect(lightBefore).toBe(50_000_000n);
      expect(darkBefore).toBe(50_000_000n);

      const { matchId } = await client.createMatch(
        light.publicKey(),
        dark.publicKey(),
        STAKE,
        86_400,
        "English",
        { sign: signer(light) },
      );
      let match = await client.getMatch(matchId);
      expect(match.status).toBe("Open");
      expect(await usdcStroops(light.publicKey())).toBe(
        lightBefore - STAKE,
      );
      expect(await escrowStroops()).toBe(escrowBefore + STAKE);

      // Creator cannot accept their own challenge.
      await expect(
        client.acceptMatch(light.publicKey(), matchId, {
          sign: signer(light),
        }),
      ).rejects.toThrow();

      await client.acceptMatch(dark.publicKey(), matchId, {
        sign: signer(dark),
      });
      match = await client.getMatch(matchId);
      expect(match.status).toBe("Active");
      expect(match.turn).toBe(dark.publicKey());
      expect(await usdcStroops(dark.publicKey())).toBe(
        darkBefore - STAKE,
      );
      expect(await escrowStroops()).toBe(escrowBefore + 2n * STAKE);

      // Double-accept and wrong-turn move are rejected.
      await expect(
        client.acceptMatch(dark.publicKey(), matchId, {
          sign: signer(dark),
        }),
      ).rejects.toThrow();
      await expect(
        client.makeMove(light.publicKey(), matchId, [44, 37], {
          sign: signer(light),
        }),
      ).rejects.toThrow();
      // Contract-level wrong-turn, bypassing SDK guards.
      const account = await rpcServer.getAccount(light.publicKey());
      const wrongTurn = new TransactionBuilder(account, {
        fee: BASE_FEE,
        networkPassphrase: PASSPHRASE,
      })
        .addOperation(
          new Contract(CONTRACT_ID).call(
            "make_move",
            new Address(light.publicKey()).toScVal(),
            nativeToScVal(matchId, { type: "u64" }),
            pathArg([44, 37]),
          ),
        )
        .setTimeout(180)
        .build();
      const sim = await rpcServer.simulateTransaction(wrongTurn);
      expect(rpc.Api.isSimulationError(sim)).toBe(true);

      let board = initialBoard("English");
      for (let i = 0; i < LINE.length; i++) {
        const side = i % 2 === 0 ? "dark" : "light";
        const kp = side === "dark" ? dark : light;
        const path = LINE[i]!;
        await client.makeMove(kp.publicKey(), matchId, path, {
          sign: signer(kp),
        });
        board = applyMove(board, "English", side, path).board;
        match = await client.getMatch(matchId);
        expect([...match.board]).toEqual([...board]);
      }

      match = await client.getMatch(matchId);
      expect(match.status).toBe("Finished");
      expect(match.winner).toBe(light.publicKey());
      // Settlement: winner nets +1 stake, loser -1, escrow restored.
      expect(await usdcStroops(light.publicKey())).toBe(
        lightBefore + STAKE,
      );
      expect(await usdcStroops(dark.publicKey())).toBe(
        darkBefore - STAKE,
      );
      expect(await escrowStroops()).toBe(escrowBefore);
      // ELO K=32 at 1000 vs 1000: +16 / -16.
      expect(await client.getRating(light.publicKey())).toBe(1016);
      expect(await client.getRating(dark.publicKey())).toBe(984);
      const lightStats = await client.getStats(light.publicKey());
      const darkStats = await client.getStats(dark.publicKey());
      expect(lightStats.wins).toBe(1);
      expect(darkStats.losses).toBe(1);
      expect(lightStats.matchesPlayed).toBe(1);
      expect(darkStats.matchesPlayed).toBe(1);
    },
    600_000,
  );
});
