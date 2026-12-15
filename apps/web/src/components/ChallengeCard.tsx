"use client";

import {
  bracketFor,
  formatUsdc,
  matchStakeCap,
  ratingGap,
} from "@checkersmate/sdk";
import type { OpenChallenge } from "@/lib/backend";
import { ratingPreviewText } from "@/lib/ratings";
import {
  VARIANT_INFO,
  formatTimeControl,
  shortAddress,
} from "@/lib/variants";

export interface ChallengeCardProps {
  challenge: OpenChallenge;
  ownAddress: string | null;
  ownRating: number | null;
  maxStake: bigint | null;
  contractDisabledReason: string | null;
  accepting: boolean;
  onAccept: (challenge: OpenChallenge) => void;
}

/** Exact reason an accept would fail, or null when it can proceed. */
export function acceptBlockedReason(
  challenge: OpenChallenge,
  ownAddress: string | null,
  ownRating: number | null,
  maxStake: bigint | null,
): string | null {
  if (ownAddress === null) {
    return "Connect Freighter to accept this challenge.";
  }
  if (challenge.creator === ownAddress) {
    return "Your own challenge — you cannot accept it.";
  }
  if (challenge.opponent !== null && challenge.opponent !== ownAddress) {
    return "Direct challenge for a different opponent — only they can accept it.";
  }
  if (ownRating !== null) {
    const gap = ratingGap(challenge.creatorRating, ownRating);
    if (gap > 400) return `Rating gap ${gap} — limit is 400.`;
    if (maxStake !== null) {
      const cap = matchStakeCap(
        maxStake,
        challenge.creatorRating,
        ownRating,
      );
      if (BigInt(challenge.stakeStroops) > cap) {
        return `Stake above your cap of ${formatUsdc(cap)}.`;
      }
    }
  }
  return null;
}

export function ChallengeCard({
  challenge,
  ownAddress,
  ownRating,
  maxStake,
  contractDisabledReason,
  accepting,
  onAccept,
}: ChallengeCardProps) {
  const info = VARIANT_INFO[challenge.variant];
  const directToMe =
    challenge.opponent !== null && challenge.opponent === ownAddress;
  const blocked =
    contractDisabledReason ??
    acceptBlockedReason(challenge, ownAddress, ownRating, maxStake);
  const cap =
    ownRating !== null && maxStake !== null
      ? matchStakeCap(maxStake, challenge.creatorRating, ownRating)
      : null;
  return (
    <article className="rounded border border-cream/25 bg-navy-light p-4">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <h3 className="font-semibold">
          {challenge.variant}
          {directToMe ? (
            <span className="ml-2 rounded bg-gold px-2 py-0.5 text-xs font-bold text-navy">
              challenged you
            </span>
          ) : null}
        </h3>
        <span className="text-gold">
          {formatUsdc(BigInt(challenge.stakeStroops))}
        </span>
        <span className="text-sm text-cream/70">
          {formatTimeControl(challenge.secondsPerMove)}
        </span>
      </div>
      <p className="mt-1 text-sm text-cream/80">{info.summary}</p>
      <p className="mt-2 text-sm text-cream/70">
        Creator{" "}
        <span className="font-mono" title={challenge.creator}>
          {shortAddress(challenge.creator)}
        </span>{" "}
        · rating {challenge.creatorRating} (
        {bracketFor(challenge.creatorRating).label})
        {cap !== null ? <> · your stake cap {formatUsdc(cap)}</> : null}
        {ownRating !== null ? (
          <> · {ratingPreviewText(ownRating, challenge.creatorRating)}</>
        ) : null}
      </p>
      <div className="mt-3 flex items-center gap-3">
        <button
          type="button"
          disabled={blocked !== null || accepting}
          onClick={() => onAccept(challenge)}
          className="rounded bg-gold px-4 py-2 font-semibold text-navy disabled:opacity-50"
        >
          {accepting ? "Accepting…" : "Accept challenge"}
        </button>
        {blocked ? <span className="text-sm text-gold">{blocked}</span> : null}
      </div>
    </article>
  );
}
