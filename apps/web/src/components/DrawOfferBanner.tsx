"use client";

import type { Match } from "@checkersmate/sdk";
import { shortAddress } from "@/lib/variants";

/**
 * Moves of validity left on the current draw offer. The contract
 * clears an offer once it is 2 or more moves old.
 */
export function drawOfferMovesRemaining(match: Match): number | null {
  if (match.drawOfferedBy === null) return null;
  return 2 - (match.moveCount - match.drawOfferedAtMove);
}

export interface DrawOfferBannerProps {
  match: Match;
  ownAddress: string | null;
  onAcceptDraw: () => void;
  accepting: boolean;
}

export function DrawOfferBanner({
  match,
  ownAddress,
  onAcceptDraw,
  accepting,
}: DrawOfferBannerProps) {
  const remaining = drawOfferMovesRemaining(match);
  if (remaining === null || match.drawOfferedBy === null) return null;
  const offeredByMe = match.drawOfferedBy === ownAddress;
  if (remaining <= 0) {
    return (
      <p role="status" className="rounded border border-cream/30 px-4 py-3 text-sm">
        The draw offer from{" "}
        {offeredByMe ? "you" : shortAddress(match.drawOfferedBy)} has
        expired — it was valid for 2 moves.
      </p>
    );
  }
  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-3 rounded border border-gold/60 px-4 py-3 text-sm"
    >
      <span>
        Draw offered by {offeredByMe ? "you" : shortAddress(match.drawOfferedBy)}{" "}
        — valid for {remaining} more move{remaining === 1 ? "" : "s"}.
      </span>
      {!offeredByMe && ownAddress !== null ? (
        <button
          type="button"
          onClick={onAcceptDraw}
          disabled={accepting}
          className="rounded bg-gold px-3 py-1.5 font-semibold text-navy disabled:opacity-60"
        >
          {accepting ? "Accepting…" : "Accept draw"}
        </button>
      ) : null}
    </div>
  );
}
