import { expect, test, type Page } from "@playwright/test";
import { DARK, LIGHT, mockAll } from "./mocks";

// Local e2e with mocked Freighter, Soroban RPC, Horizon, and
// backend. Testnet e2e with funded accounts waits for deployment.

// The server-rendered page is clickable before React hydrates,
// and a click that lands before hydration is lost. WalletProvider
// stamps data-hydrated on <html> from an effect, which only runs
// after hydration; wait for it before touching anything.
async function gotoHydrated(page: Page, url: string): Promise<void> {
  await page.goto(url);
  await expect(page.locator("html")).toHaveAttribute(
    "data-hydrated",
    "true",
  );
}

async function reloadHydrated(page: Page): Promise<void> {
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute(
    "data-hydrated",
    "true",
  );
}

// Connect and wait until the wallet summary shows the mocked
// 50 USDC balance. Scoped by test id: the same figures also
// appear in challenge cards and the stake form, so a bare text
// search matches more than one element.
async function connectWallet(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Connect Freighter" }).click();
  await expect(page.getByTestId("wallet-summary")).toContainText(
    "50 USDC",
  );
}

test("connect wallet shows balance and rating", async ({ page }) => {
  await mockAll(page, LIGHT.publicKey());
  await gotoHydrated(page, "/");
  await connectWallet(page);
  await expect(page.getByTestId("wallet-summary")).toContainText(
    "rating 1000",
  );
  await expect(page.getByText("Stellar testnet")).toBeVisible();
});

test("create a challenge and land on the match page", async ({ page }) => {
  const rpc = await mockAll(page, LIGHT.publicKey());
  await gotoHydrated(page, "/create");
  await connectWallet(page);
  await page.getByLabel("Stake (USDC)").fill("2");
  await page.getByRole("button", { name: "Create challenge" }).click();
  await expect(page).toHaveURL(/\/play\/7$/);
  await expect(page.getByText(/Match 7 — English/)).toBeVisible();
  expect(rpc.writeMethods).toContain("create_match");
});

test("accept a challenge from a second wallet and play a move", async ({
  page,
}) => {
  const rpc = await mockAll(page, DARK.publicKey());
  await gotoHydrated(page, "/challenges");
  await connectWallet(page);
  await page.getByRole("button", { name: "Accept challenge" }).click();
  await expect(page).toHaveURL(/\/play\/7$/);
  await expect(page.getByText("Your move.")).toBeVisible();
  // English: dark moves first. Dark man on square 17 to square 24.
  await page.getByLabel(/^square 17,/).click();
  await expect(
    page.getByLabel(/^square 24,.*legal destination/),
  ).toBeVisible();
  await page.getByLabel(/^square 24,.*legal destination/).click();
  await expect
    .poll(() => rpc.writeMethods)
    .toEqual(expect.arrayContaining(["accept_match", "make_move"]));
});

test("offer and accept a draw", async ({ page }) => {
  const rpc = await mockAll(page, LIGHT.publicKey());
  rpc.state.status = "Active";
  rpc.state.playerDark = DARK.publicKey();
  rpc.state.turn = LIGHT.publicKey();
  rpc.state.moveDeadline = Math.floor(Date.now() / 1000) + 300;
  await gotoHydrated(page, "/play/7");
  await connectWallet(page);
  await page.getByRole("button", { name: "Offer draw" }).click();
  await expect(page.getByText(/Draw offered by you/)).toBeVisible();
  expect(rpc.writeMethods).toContain("offer_draw");

  // Opponent's offer arriving: banner offers acceptance.
  rpc.state.drawOfferedBy = DARK.publicKey();
  rpc.state.drawOfferedAtMove = rpc.state.moveCount;
  await reloadHydrated(page);
  await connectWallet(page);
  await expect(page.getByText(/valid for 2 more moves/)).toBeVisible();
  await page.getByRole("button", { name: "Accept draw" }).click();
  await expect(page.getByText(/Draw — the pot was split/)).toBeVisible();
  expect(rpc.writeMethods).toContain("accept_draw");
});

test("resign a match in two steps", async ({ page }) => {
  const rpc = await mockAll(page, LIGHT.publicKey());
  rpc.state.status = "Active";
  rpc.state.playerDark = DARK.publicKey();
  rpc.state.turn = DARK.publicKey();
  rpc.state.moveDeadline = Math.floor(Date.now() / 1000) + 300;
  await gotoHydrated(page, "/play/7");
  await connectWallet(page);
  await page.getByRole("button", { name: "Resign" }).click();
  await expect(page.getByText(/pays the whole pot/)).toBeVisible();
  await page.getByRole("button", { name: "Confirm resign" }).click();
  await expect(page.getByText(/won.*took the pot/)).toBeVisible();
  expect(rpc.writeMethods).toContain("resign");
});

test("claim a timeout after the deadline", async ({ page }) => {
  const rpc = await mockAll(page, LIGHT.publicKey());
  rpc.state.status = "Active";
  rpc.state.playerDark = DARK.publicKey();
  rpc.state.turn = DARK.publicKey();
  rpc.state.moveDeadline = Math.floor(Date.now() / 1000) - 10;
  await gotoHydrated(page, "/play/7");
  await connectWallet(page);
  await expect(page.getByText("Time up")).toBeVisible();
  const claim = page.getByRole("button", { name: "Claim timeout" });
  await expect(claim).toBeEnabled();
  await claim.click();
  await expect(page.getByText(/won.*took the pot/)).toBeVisible();
  expect(rpc.writeMethods).toContain("claim_timeout");
});

test("play a bot game with no wallet", async ({ page }) => {
  await mockAll(page, LIGHT.publicKey());
  await gotoHydrated(page, "/bots");
  await expect(
    page.getByText(/Practice — free, unrated, no stakes/).first(),
  ).toBeVisible();
  await page.getByRole("radio", { name: /^Brazilian/ }).click();
  await page.getByRole("button", { name: "Start practice game" }).click();
  await expect(page.getByText(/Your move/)).toBeVisible();
  await page.getByLabel(/^square 42,/).click();
  await expect(
    page.getByLabel(/^square 33,.*legal destination/),
  ).toBeVisible();
  await page.getByLabel(/^square 33,.*legal destination/).click();
  await expect(page.getByText("You won the practice game.")).toBeVisible();
});
