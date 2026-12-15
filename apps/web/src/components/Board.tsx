"use client";

import { boardSize, type Side, type Variant } from "@checkersmate/sdk";
import { Piece, pieceLabel } from "./Piece";

export interface BoardProps {
  /** Contract board bytes: 64 squares, or 100 for International. */
  board: Uint8Array | number[];
  variant: Variant;
  /** Which side sits at the bottom. The board flips for dark. */
  orientation?: Side | undefined;
  lastMove?: number[] | undefined;
  selected?: number | null | undefined;
  /** Squares the player may click next; others are unclickable. */
  legalDestinations?: number[] | undefined;
  /** Squares already chosen in a multi-jump path. */
  pathSquares?: number[] | undefined;
  onSquareClick?: ((square: number) => void) | undefined;
}

export function Board({
  board,
  variant,
  orientation = "light",
  lastMove = [],
  selected = null,
  legalDestinations = [],
  pathSquares = [],
  onSquareClick,
}: BoardProps) {
  const n = boardSize(variant);
  const rows = Array.from({ length: n }, (_, i) => i);
  const cols = Array.from({ length: n }, (_, i) => i);
  if (orientation === "dark") {
    rows.reverse();
    cols.reverse();
  }
  const destinationSet = new Set(legalDestinations);
  const lastMoveSet = new Set(lastMove);
  const pathSet = new Set(pathSquares);

  return (
    <div
      role="grid"
      aria-label={`${variant} board`}
      className="grid w-full max-w-[min(92vw,560px)] overflow-hidden rounded border-4 border-navy-light"
      style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}
    >
      {rows.map((row) =>
        cols.map((col) => {
          const square = row * n + col;
          const piece = board[square] ?? 0;
          const isDarkSquare = (row + col) % 2 === 1;
          const playable = variant === "Turkish" || isDarkSquare;
          const isDestination = destinationSet.has(square);
          const clickable =
            onSquareClick !== undefined &&
            (isDestination || piece !== 0);
          const label = `square ${square}, ${pieceLabel(piece)}${
            isDestination ? ", legal destination" : ""
          }`;
          const classes = [
            "relative flex aspect-square items-center justify-center",
            playable ? "bg-square-dark" : "bg-square-light",
            lastMoveSet.has(square) ? "ring-4 ring-inset ring-gold/70" : "",
            selected === square ? "ring-4 ring-inset ring-gold" : "",
            pathSet.has(square) ? "ring-4 ring-inset ring-piece-red" : "",
            clickable ? "cursor-pointer" : "",
          ].join(" ");
          const content = (
            <>
              <Piece piece={piece} />
              {isDestination && piece === 0 ? (
                <span className="absolute h-[30%] w-[30%] rounded-full bg-gold/80" />
              ) : null}
            </>
          );
          return clickable ? (
            <button
              key={square}
              type="button"
              role="gridcell"
              aria-label={label}
              data-square={square}
              className={classes}
              onClick={() => onSquareClick(square)}
            >
              {content}
            </button>
          ) : (
            <div
              key={square}
              role="gridcell"
              aria-label={label}
              data-square={square}
              className={classes}
            >
              {content}
            </div>
          );
        }),
      )}
    </div>
  );
}
