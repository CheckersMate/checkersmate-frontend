"use client";

import {
  DARK_KING,
  DARK_MAN,
  LIGHT_KING,
  LIGHT_MAN,
} from "@checkersmate/sdk";

export function pieceLabel(piece: number): string {
  switch (piece) {
    case LIGHT_MAN:
      return "light man";
    case LIGHT_KING:
      return "light king";
    case DARK_MAN:
      return "dark man";
    case DARK_KING:
      return "dark king";
    default:
      return "empty";
  }
}

export function Piece({ piece }: { piece: number }) {
  if (piece === 0) return null;
  const isLight = piece === LIGHT_MAN || piece === LIGHT_KING;
  const isKing = piece === LIGHT_KING || piece === DARK_KING;
  return (
    <span
      data-piece={pieceLabel(piece)}
      className={`flex h-[78%] w-[78%] items-center justify-center rounded-full border-2 shadow ${
        isLight
          ? "border-red-900 bg-piece-red text-cream"
          : "border-cream/40 bg-piece-black text-cream"
      }`}
    >
      {isKing ? (
        <svg
          viewBox="0 0 24 24"
          className="h-[62%] w-[62%] fill-gold"
          aria-hidden="true"
        >
          <path d="M3 18h18l-1.5-9L14 13l-2-7-2 7-5.5-4L3 18zm0 2h18v2H3v-2z" />
        </svg>
      ) : (
        <span className="h-[55%] w-[55%] rounded-full border border-cream/50" />
      )}
    </span>
  );
}
