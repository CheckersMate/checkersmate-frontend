"use client";

import {
  isCompleteMove,
  legalNextSquares,
  mustCapture,
  type Side,
  type Variant,
} from "@checkersmate/sdk";
import { useEffect, useMemo, useRef, useState } from "react";
import { Board } from "./Board";

export interface PlayableBoardProps {
  board: Uint8Array;
  variant: Variant;
  /** Side to move; input is enabled only when it is the player's. */
  side: Side;
  enabled: boolean;
  orientation?: Side | undefined;
  lastMove?: number[] | undefined;
  onMove: (path: number[]) => void;
}

/**
 * Click-to-move input: click a piece to see its legal
 * destinations (SDK rules module), click a destination to move.
 * A multi-jump is built click by click and submitted as one move.
 * Illegal destinations are never clickable.
 */
export function PlayableBoard({
  board,
  variant,
  side,
  enabled,
  orientation,
  lastMove,
  onMove,
}: PlayableBoardProps) {
  const [path, setPath] = useState<number[]>([]);

  // A changed board (opponent moved, or our move landed) clears
  // any half-built path. Compare contents, not identity: the
  // match page polls get_match every 5 seconds and hands down a
  // fresh Uint8Array each time, and clearing the selection on
  // every poll would eat clicks mid-move.
  const previousBoard = useRef<Uint8Array | null>(null);
  useEffect(() => {
    const previous = previousBoard.current;
    previousBoard.current = new Uint8Array(board);
    if (
      previous !== null &&
      previous.length === board.length &&
      previous.every((piece, square) => piece === board[square])
    ) {
      return;
    }
    setPath([]);
  }, [board]);

  const destinations = useMemo(
    () => (enabled ? legalNextSquares(board, variant, side, path) : []),
    [board, variant, side, path, enabled],
  );
  const captureRequired = useMemo(
    () => enabled && mustCapture(board, variant, side),
    [board, variant, side, enabled],
  );

  function handleSquareClick(square: number) {
    if (!enabled) return;
    if (destinations.includes(square)) {
      const nextPath = [...path, square];
      if (path.length >= 1 && isCompleteMove(board, variant, side, nextPath)) {
        setPath([]);
        onMove(nextPath);
      } else {
        setPath(nextPath);
      }
      return;
    }
    // Clicking another movable piece restarts the selection;
    // anything else is illegal and ignored.
    if (path.length <= 1) {
      const starts = legalNextSquares(board, variant, side, []);
      if (starts.includes(square)) setPath([square]);
    }
  }

  return (
    <div className="space-y-2">
      {captureRequired ? (
        <p role="status" className="font-semibold text-gold">
          You must capture.
        </p>
      ) : null}
      <Board
        board={board}
        variant={variant}
        orientation={orientation ?? side}
        lastMove={lastMove}
        selected={path[0] ?? null}
        legalDestinations={destinations}
        pathSquares={path}
        onSquareClick={enabled ? handleSquareClick : undefined}
      />
      {path.length > 1 ? (
        <p className="text-sm text-cream/80">
          Jump chain so far: {path.join(" → ")} — keep clicking the
          highlighted landing squares to finish the capture.{" "}
          <button
            type="button"
            className="underline"
            onClick={() => setPath([])}
          >
            Start over
          </button>
        </p>
      ) : null}
    </div>
  );
}
