import { initialBoard, legalMoves } from "@checkersmate/sdk";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { BotGame } from "@/components/BotGame";
import { BackendClient, type BotSession } from "@/lib/backend";

describe("BotGame", () => {
  it("plays a full bot game against the mocked backend, no contract call", async () => {
    const user = userEvent.setup();
    const board = Array.from(initialBoard("Brazilian"));
    const move = legalMoves(initialBoard("Brazilian"), "Brazilian", "light")[0] as number[];
    const urls: string[] = [];
    const fetchFn = vi.fn(async (url: string, init?: RequestInit) => {
      urls.push(url);
      const session: BotSession =
        init?.method === "POST" && url.endsWith("/bot-games")
          ? {
              id: "bot-1",
              variant: "Brazilian",
              band: 1200,
              board,
              turn: "light",
              status: "active",
              winner: null,
              lastBotMove: null,
            }
          : {
              id: "bot-1",
              variant: "Brazilian",
              band: 1200,
              board,
              turn: "dark",
              status: "finished",
              winner: "light",
              lastBotMove: null,
            };
      return {
        ok: true,
        status: 200,
        json: async () => session,
      };
    }) as unknown as typeof fetch;

    render(
      <BotGame
        backend={new BackendClient("https://api.example.test", fetchFn)}
      />,
    );
    expect(
      screen.getAllByText(/Practice — free, unrated, no stakes/).length,
    ).toBeGreaterThan(0);
    expect(screen.getByText(/No wallet needed/)).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: /^Brazilian/ }));
    await user.click(
      screen.getByRole("button", { name: "Start practice game" }),
    );
    expect(await screen.findByText(/Your move/)).toBeInTheDocument();
    for (const square of move) {
      await user.click(screen.getByLabelText(new RegExp(`^square ${square},`)));
    }
    expect(
      await screen.findByText("You won the practice game."),
    ).toBeInTheDocument();
    // Only backend bot endpoints were called: no RPC, no history,
    // no leaderboard.
    expect(urls).toEqual([
      "https://api.example.test/bot-games",
      "https://api.example.test/bot-games/bot-1/move",
    ]);
    expect(
      screen.getByRole("button", { name: "New game" }),
    ).toBeInTheDocument();
  });

  it("backend down shows a plain error and keeps the picker", async () => {
    const user = userEvent.setup();
    const fetchFn = vi.fn(async () => {
      throw new Error("offline");
    }) as unknown as typeof fetch;
    render(
      <BotGame
        backend={new BackendClient("https://api.example.test", fetchFn)}
      />,
    );
    await user.click(
      screen.getByRole("button", { name: "Start practice game" }),
    );
    expect(
      await screen.findByText(/backend is not responding/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Start practice game" }),
    ).toBeInTheDocument();
  });
});
