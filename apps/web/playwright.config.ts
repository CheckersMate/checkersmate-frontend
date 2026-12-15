import { defineConfig } from "@playwright/test";

// E2E runs against a local production build with mocked Freighter,
// mocked Soroban RPC, and a mocked backend (see e2e/mocks.ts).
// The prompt's testnet e2e with funded accounts is deferred until
// the contract is deployed; it never runs against mainnet.
const PORT = 3100;
// Bind and browse 127.0.0.1 explicitly: "localhost" can resolve
// to ::1 first on CI runners while the server listens on IPv4.
const HOST = "127.0.0.1";

export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  // Assertions wait up to 10s: CI runners are slower than a dev
  // machine, and several flows chain a wallet round-trip, a
  // mocked write, and a route change before text appears.
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  // The github reporter turns failures into workflow annotations,
  // readable through the API without downloading job logs.
  reporter: process.env.CI ? [["github"], ["list"]] : [["list"]],
  use: {
    baseURL: `http://${HOST}:${PORT}`,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    launchOptions: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
      ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH }
      : {},
  },
  webServer: {
    command: `pnpm build && pnpm exec next start -H ${HOST} -p ${PORT}`,
    url: `http://${HOST}:${PORT}`,
    timeout: 240_000,
    reuseExistingServer: false,
    stdout: "pipe",
    stderr: "pipe",
    env: {
      NEXT_PUBLIC_STELLAR_NETWORK: "testnet",
      NEXT_PUBLIC_CONTRACT_ID:
        "CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD2KM",
      NEXT_PUBLIC_MIN_STAKE_USDC: "1",
      NEXT_PUBLIC_MAX_STAKE_USDC: "10",
      NEXT_PUBLIC_STELLAR_RPC_URL: "https://soroban-testnet.stellar.org",
      NEXT_PUBLIC_BACKEND_API_URL: "https://api.checkersmate.test",
    },
  },
});
