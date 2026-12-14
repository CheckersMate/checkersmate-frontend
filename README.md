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

Next.js 16.5.0, React 19.3.1, TypeScript 7.0.2, Tailwind 4.3.5,
@stellar/stellar-sdk 17.4.0, @stellar/freighter-api 6.0.1. The typed
contract client lives in `packages/sdk`; UI code never calls the
contract directly. Contract writes go to the Stellar RPC directly;
reads and history go through the backend API.

## Quick start

```sh
npm install
npm run dev
```

Copy `.env.local.example` to `.env.local` and set the contract address
and network after the testnet deploy. Node v24.22.1 or later.

## Contributing

See CONTRIBUTING.md. Security reports: see SECURITY.md.
