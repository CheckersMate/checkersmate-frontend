import { initialBoard, VARIANTS } from "@checkersmate/sdk";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Board } from "@/components/Board";

describe("Board rendering", () => {
  it("renders all 8 variants from contract board bytes", () => {
    for (const variant of VARIANTS) {
      const board = initialBoard(variant);
      const { container, unmount } = render(
        <Board board={board} variant={variant} />,
      );
      const cells = container.querySelectorAll("[data-square]");
      expect(cells).toHaveLength(board.length);
      const pieces = container.querySelectorAll("[data-piece]");
      const expected = variant === "International" ? 40 : variant === "Turkish" ? 32 : 24;
      expect(pieces).toHaveLength(expected);
      unmount();
    }
  });

  it("10x10 International and Turkish orthogonal are their own cases", () => {
    const intl = render(
      <Board board={initialBoard("International")} variant="International" />,
    );
    expect(
      screen.getByRole("grid", { name: "International board" }),
    ).toBeInTheDocument();
    expect(intl.container.querySelectorAll("[data-square]")).toHaveLength(100);
    intl.unmount();

    const turkish = render(
      <Board board={initialBoard("Turkish")} variant="Turkish" />,
    );
    // Turkish uses all 64 squares: light pieces fill rows 5 and 6,
    // including light squares a diagonal variant leaves empty.
    expect(
      screen.getByLabelText("square 40, light man"),
    ).toBeInTheDocument();
    expect(
      screen.getByLabelText("square 41, light man"),
    ).toBeInTheDocument();
    expect(turkish.container.querySelectorAll("[data-square]")).toHaveLength(64);
  });

  it("flips for the dark player", () => {
    const board = initialBoard("English");
    const { container } = render(
      <Board board={board} variant="English" orientation="dark" />,
    );
    const first = container.querySelector("[data-square]");
    // Dark at the bottom means square 63 renders first.
    expect(first?.getAttribute("data-square")).toBe("63");
  });

  it("kings are visually distinct and last move is highlighted", () => {
    const board = new Uint8Array(64);
    board[40] = 2; // light king
    board[17] = 3; // dark man
    const { container } = render(
      <Board board={board} variant="English" lastMove={[33, 40]} />,
    );
    expect(screen.getByLabelText("square 40, light king")).toBeInTheDocument();
    const king = container.querySelector('[data-piece="light king"]');
    expect(king?.querySelector("svg")).not.toBeNull();
    const man = container.querySelector('[data-piece="dark man"]');
    expect(man?.querySelector("svg")).toBeNull();
    expect(
      container
        .querySelector('[data-square="40"]')
        ?.className.includes("ring-gold"),
    ).toBe(true);
  });
});
