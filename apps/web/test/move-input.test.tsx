import { initialBoard, legalMoves, VARIANTS } from "@checkersmate/sdk";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { PlayableBoard } from "@/components/PlayableBoard";

function board8(pieces: Array<[number, number, number]>): Uint8Array {
  const board = new Uint8Array(64);
  for (const [row, col, piece] of pieces) board[row * 8 + col] = piece;
  return board;
}

describe("PlayableBoard move input", () => {
  it("plays a full legal move in each variant by clicking", async () => {
    const user = userEvent.setup();
    for (const variant of VARIANTS) {
      const board = initialBoard(variant);
      const side = variant === "English" || variant === "Pool" ? "dark" : "light";
      const move = legalMoves(board, variant, side)[0] as number[];
      const onMove = vi.fn();
      const { unmount } = render(
        <PlayableBoard
          board={board}
          variant={variant}
          side={side}
          enabled
          onMove={onMove}
        />,
      );
      for (const square of move) {
        await user.click(
          screen.getByLabelText(new RegExp(`^square ${square},`)),
        );
      }
      expect(onMove).toHaveBeenCalledWith(move);
      unmount();
    }
  });

  it("builds a multi-jump click by click and submits once", async () => {
    const user = userEvent.setup();
    // Light man double-jumps two dark men in English.
    const board = board8([
      [6, 1, 1],
      [5, 2, 3],
      [3, 4, 3],
    ]);
    const onMove = vi.fn();
    render(
      <PlayableBoard
        board={board}
        variant="English"
        side="light"
        enabled
        onMove={onMove}
      />,
    );
    expect(screen.getByText("You must capture.")).toBeInTheDocument();
    await user.click(screen.getByLabelText(/^square 49,/));
    await user.click(screen.getByLabelText(/^square 35,.*legal destination/));
    expect(onMove).not.toHaveBeenCalled();
    expect(screen.getByText(/Jump chain so far/)).toBeInTheDocument();
    await user.click(screen.getByLabelText(/^square 21,.*legal destination/));
    expect(onMove).toHaveBeenCalledTimes(1);
    expect(onMove).toHaveBeenCalledWith([49, 35, 21]);
  });

  it("illegal destinations are unclickable and rejected", async () => {
    const user = userEvent.setup();
    const board = board8([
      [5, 2, 1],
      [0, 7, 3],
    ]);
    const onMove = vi.fn();
    render(
      <PlayableBoard
        board={board}
        variant="English"
        side="light"
        enabled
        onMove={onMove}
      />,
    );
    await user.click(screen.getByLabelText(/^square 42,/));
    // Backward square 49 is not a legal destination: it is not a
    // button and clicking it does nothing.
    const backward = screen.getByLabelText(/^square 49,/);
    expect(backward.tagName).not.toBe("BUTTON");
    await user.click(backward);
    expect(onMove).not.toHaveBeenCalled();
    // Forward destinations are highlighted.
    expect(
      screen.getByLabelText(/^square 33,.*legal destination/),
    ).toBeInTheDocument();
    await user.click(screen.getByLabelText(/^square 33,/));
    expect(onMove).toHaveBeenCalledWith([42, 33]);
  });

  it("keeps the selection when a poll returns the same board", async () => {
    const user = userEvent.setup();
    const board = board8([
      [5, 2, 1],
      [0, 7, 3],
    ]);
    const onMove = vi.fn();
    const { rerender } = render(
      <PlayableBoard
        board={board}
        variant="English"
        side="light"
        enabled
        onMove={onMove}
      />,
    );
    await user.click(screen.getByLabelText(/^square 42,/));
    // The match page polls and passes a fresh array with the
    // same contents; the half-built move must survive it.
    rerender(
      <PlayableBoard
        board={new Uint8Array(board)}
        variant="English"
        side="light"
        enabled
        onMove={onMove}
      />,
    );
    await user.click(
      screen.getByLabelText(/^square 33,.*legal destination/),
    );
    expect(onMove).toHaveBeenCalledWith([42, 33]);
  });

  it("disabled board takes no input", async () => {
    const user = userEvent.setup();
    const board = initialBoard("English");
    const onMove = vi.fn();
    render(
      <PlayableBoard
        board={board}
        variant="English"
        side="dark"
        enabled={false}
        onMove={onMove}
      />,
    );
    await user.click(screen.getByLabelText(/^square 17,/));
    expect(onMove).not.toHaveBeenCalled();
    expect(screen.queryByText("You must capture.")).not.toBeInTheDocument();
  });
});
