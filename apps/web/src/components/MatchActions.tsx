"use client";

import type { Match } from "@checkersmate/sdk";
import { useState } from "react";
import { formatCountdown } from "./MatchClock";

export interface MatchActionsProps {
  match: Match;
  ownAddress: string | null;
  contractDisabledReason: string | null;
  busy: boolean;
  nowSeconds: number;
  onAcceptChallenge: () => void;
  onCancel: () => void;
  onOfferDraw: () => void;
  onResign: () => void;
  onClaimTimeout: () => void;
}

export function MatchActions({
  match,
  ownAddress,
  contractDisabledReason,
  busy,
  nowSeconds,
  onAcceptChallenge,
  onCancel,
  onOfferDraw,
  onResign,
  onClaimTimeout,
}: MatchActionsProps) {
  const [confirmingResign, setConfirmingResign] = useState(false);
  const isParticipant =
    ownAddress !== null &&
    (ownAddress === match.playerLight || ownAddress === match.playerDark);
  const isCreator = ownAddress === match.playerLight;
  const canAcceptChallenge =
    match.status === "Open" &&
    ownAddress !== null &&
    !isCreator &&
    (match.playerDark === null || match.playerDark === ownAddress);
  const deadlinePassed =
    match.status === "Active" &&
    match.moveDeadline > 0n &&
    BigInt(nowSeconds) > match.moveDeadline;
  const secondsToDeadline =
    match.moveDeadline > 0n
      ? Number(match.moveDeadline) - nowSeconds
      : null;

  if (contractDisabledReason) {
    return (
      <p role="alert" className="rounded border border-gold/50 px-4 py-3 text-sm">
        {contractDisabledReason}
      </p>
    );
  }
  if (match.status === "Finished" || match.status === "Cancelled") {
    return null;
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      {canAcceptChallenge ? (
        <button
          type="button"
          onClick={onAcceptChallenge}
          disabled={busy}
          className="rounded bg-gold px-4 py-2 font-semibold text-navy disabled:opacity-60"
        >
          Accept challenge
        </button>
      ) : null}
      {match.status === "Open" && isCreator ? (
        <button
          type="button"
          onClick={onCancel}
          disabled={busy}
          className="rounded border border-cream/40 px-4 py-2 font-semibold disabled:opacity-60"
        >
          Cancel challenge and refund stake
        </button>
      ) : null}
      {match.status === "Active" && isParticipant ? (
        <>
          <button
            type="button"
            onClick={onOfferDraw}
            disabled={busy}
            className="rounded border border-cream/40 px-4 py-2 font-semibold disabled:opacity-60"
          >
            Offer draw
          </button>
          {confirmingResign ? (
            <>
              <span className="text-sm">
                Resigning pays the whole pot to your opponent.
              </span>
              <button
                type="button"
                onClick={() => {
                  setConfirmingResign(false);
                  onResign();
                }}
                disabled={busy}
                className="rounded bg-piece-red px-4 py-2 font-semibold text-cream disabled:opacity-60"
              >
                Confirm resign
              </button>
              <button
                type="button"
                onClick={() => setConfirmingResign(false)}
                className="rounded border border-cream/40 px-4 py-2"
              >
                Keep playing
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmingResign(true)}
              disabled={busy}
              className="rounded border border-piece-red px-4 py-2 font-semibold text-piece-red disabled:opacity-60"
            >
              Resign
            </button>
          )}
        </>
      ) : null}
      {match.status === "Active" ? (
        <span className="flex items-center gap-2">
          <button
            type="button"
            onClick={onClaimTimeout}
            disabled={busy || !deadlinePassed}
            className="rounded border border-gold px-4 py-2 font-semibold text-gold disabled:opacity-50"
          >
            Claim timeout
          </button>
          {!deadlinePassed && secondsToDeadline !== null ? (
            <span className="text-sm text-cream/70">
              available when the clock runs out ({formatCountdown(secondsToDeadline)})
            </span>
          ) : null}
        </span>
      ) : null}
      {ownAddress === null ? (
        <span className="text-sm text-cream/70">
          Connect Freighter to play this match.
        </span>
      ) : null}
    </div>
  );
}
