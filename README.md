# CheckersMate Frontend

![CheckersMate](assets/banner.png)

The CheckersMate web app. Play rated P2P checkers for USDC stakes
(1–10 USDC, capped by rating bracket), or free unrated games against
ELO-banded bots. Wallet is Freighter only.

## Maintainers

| Name | Contact |
| --- | --- |
| amutacharity6-cloud | [@amutacharity6-cloud](https://github.com/amutacharity6-cloud) on GitHub |

## Community

GitHub Issues in this repo.

## How it works

- Home and challenges: open challenges anyone can accept, direct
  challenges to a named opponent only.
- Create a challenge: pick a variant, a stake, and a time control
  (60 seconds to 7 days per move). The contract enforces the rating
  bracket and stake cap.
- Playing a match: board, clock, draw offers (valid 2 moves), resign,
  timeout claims. Settlement and rating update happen on-chain in the
  same call.
- Ratings, history and profile: ELO from 1000, wins/losses/draws.
- Bot games: free, unrated, off-chain. Bots sit in ELO bands so you
  play at your strength.

## Architecture

pnpm workspace, two packages:

- `packages/sdk` (`@checkersmate/sdk`) — typed contract client:
  contract types and error mapping, USDC and rating helpers, read and
  write clients over Soroban RPC, contract-event subscription, and a
  client-side rules module mirroring the contract for all 8 variants.
  No React or browser imports. The SDK never signs; the caller signs
  the unsigned XDR it returns a callback for.
- `apps/web` (`@checkersmate/web`) — Next.js app: Freighter connect,
  variant picker and challenge creation, open challenges, the board,
  match page, history, profile, leaderboard, and bot practice.

Contract writes go to the Stellar RPC directly; indexed reads
(challenges, history, leaderboard) and bot games go through the
backend API. The match page reads the contract as the source of
truth and polls plus subscribes to contract events.

Versions: Next.js 16.5.0, React 19.3.1, TypeScript 7.0.2,
Tailwind CSS 4.3.5, @stellar/stellar-sdk 17.4.0,
@stellar/freighter-api 6.0.1, Node v24.22.1, pnpm 10.28.0.
Test tooling: Vitest 5.1.2, Playwright 1.66.0, ESLint 10.17.0.
The root `typescript` package is `@typescript/typescript6` 6.0.2 for
ESLint tooling only (typescript-eslint does not support TypeScript
7's API yet); both packages typecheck with TypeScript 7.0.2.

## Quick start

```sh
pnpm install
cp .env.example apps/web/.env.local
pnpm dev
```

## Configuration

All configuration is environment variables; see `.env.example`,
which records the live testnet deployment. Empty values are honest
states, not errors:

Testnet contract (deployed 2026-12-17):
[`CBQRX6MMPKQSMIPJA27UO7D2CFYBXKMTD2J7XF6O2SUKSJAJ6RBL2RPR`](https://stellar.expert/explorer/testnet/contract/CBQRX6MMPKQSMIPJA27UO7D2CFYBXKMTD2J7XF6O2SUKSJAJ6RBL2RPR) — stakes 1–10 USDC, K-factor 32, admin
`GCAI7AQFPU5BGS7RCYYE7OS7SEI3PGS4HUNVN2J2X2LXXAVZRWHEYLR6`. The frontend and backend are not hosted yet; run them
locally with the values in `.env.example`.

| Variable | Meaning |
| --- | --- |
| `NEXT_PUBLIC_STELLAR_NETWORK` | `testnet` (default) or `mainnet` |
| `NEXT_PUBLIC_CONTRACT_ID` | Deployed contract ID (testnet value in `.env.example`). Empty disables contract actions and the UI says so |
| `NEXT_PUBLIC_MIN_STAKE_USDC` / `NEXT_PUBLIC_MAX_STAKE_USDC` | Stake bounds matching the deployed contract (1 and 10) |
| `NEXT_PUBLIC_STELLAR_RPC_URL` | Soroban RPC endpoint. Testnet defaults to `https://soroban-testnet.stellar.org`; mainnet has no public SDF RPC, so this must be set there |
| `NEXT_PUBLIC_BACKEND_API_URL` | Backend API base URL. Empty shows honest empty states for indexed data and bot games |

## Scripts

```sh
pnpm typecheck   # both packages, strict TypeScript
pnpm lint        # ESLint, zero warnings
pnpm test        # SDK and app unit/component tests (Vitest)
pnpm build       # Next.js production build
pnpm --filter @checkersmate/web test:e2e
```

The Playwright suite runs against a local production build with
mocked Freighter, Soroban RPC, Horizon, and backend.

A gated testnet e2e plays a full staked match through the SDK
against the deployed testnet contract. It is skipped unless
explicitly enabled, generates and funds its own throwaway players
(friendbot + DEX testnet USDC, no secrets needed), and never runs
against mainnet:

```sh
TESTNET_E2E=1 pnpm --filter @checkersmate/sdk exec vitest run test/testnet-e2e.test.ts
```

Optional overrides: `TESTNET_E2E_CONTRACT_ID`,
`TESTNET_E2E_RPC_URL`, `TESTNET_E2E_HORIZON_URL`.

## Contributing

See CONTRIBUTING.md. Security reports: see SECURITY.md.
