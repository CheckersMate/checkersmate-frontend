import { expect, test } from "@playwright/test";
import { DARK, LIGHT, mockAll } from "./mocks";

// Local e2e with mocked Freighter, Soroban RPC, Horizon, and
// backend. Testnet e2e with funded accounts waits for deployment.

test("connect wallet shows balance and rating", async ({ page }) => {
  await mockAll(page, LIGHT.publicKey());
  await page.goto("/");
  await page.getByRole("button", { name: "Connect Freighter" }).click();
  await expect(page.getByText(/50 USDC/)).toBeVisible();
  await expect(page.getByText(/rating 1000/)).toBeVisible();
  await expect(page.getByText("Stellar testnet")).toBeVisible();
});

test("create a challenge and land on the match page", async ({ page }) => {
  const rpc = await mockAll(page, LIGHT.publicKey());
  await page.goto("/create");
  await page.getByRole("button", { name: "Connect Freighter" }).click();
  await expect(page.getByText(/50 USDC/)).toBeVisible();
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
  await page.goto("/challenges");
  await page.getByRole("button", { name: "Connect Freighter" }).click();
  await expect(page.getByText(/50 USDC/)).toBeVisible();
  await page.getByRole("button", { name: "Accept challenge" }).click();
  await expect(page).toHaveURL(/\/play\/7$/);
  await expect(page.getByText("Your move.")).toBeVisible();
  // English: dark moves first. Dark man on square 17 to square 24.
  await page.getByLabel(/^square 17,/).click();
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
  await page.goto("/play/7");
  await page.getByRole("button", { name: "Connect Freighter" }).click();
  await page.getByRole("button", { name: "Offer draw" }).click();
  await expect(page.getByText(/Draw offered by you/)).toBeVisible();
  expect(rpc.writeMethods).toContain("offer_draw");

  // Opponent's offer arriving: banner offers acceptance.
  rpc.state.drawOfferedBy = DARK.publicKey();
  rpc.state.drawOfferedAtMove = rpc.state.moveCount;
  await page.reload();
  await page.getByRole("button", { name: "Connect Freighter" }).click();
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
  await page.goto("/play/7");
  await page.getByRole("button", { name: "Connect Freighter" }).click();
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
  await page.goto("/play/7");
  await page.getByRole("button", { name: "Connect Freighter" }).click();
  await expect(page.getByText("Time up")).toBeVisible();
  const claim = page.getByRole("button", { name: "Claim timeout" });
  await expect(claim).toBeEnabled();
  await claim.click();
  await expect(page.getByText(/won.*took the pot/)).toBeVisible();
  expect(rpc.writeMethods).toContain("claim_timeout");
});

test("play a bot game with no wallet", async ({ page }) => {
  await mockAll(page, LIGHT.publicKey());
  await page.goto("/bots");
  await expect(
    page.getByText(/Practice — free, unrated, no stakes/).first(),
  ).toBeVisible();
  await page.getByRole("radio", { name: /^Brazilian/ }).click();
  await page.getByRole("button", { name: "Start practice game" }).click();
  await expect(page.getByText(/Your move/)).toBeVisible();
  await page.getByLabel(/^square 42,/).click();
  await page.getByLabel(/^square 33,.*legal destination/).click();
  await expect(page.getByText("You won the practice game.")).toBeVisible();
});
