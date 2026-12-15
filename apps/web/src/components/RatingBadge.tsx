"use client";

import { bracketFor, formatUsdc, stakeCap } from "@checkersmate/sdk";

export interface RatingBadgeProps {
  rating: number;
  maxStake?: bigint | null | undefined;
  /** Index rating when it may disagree with the contract. */
  indexedRating?: number | null | undefined;
}

export function RatingBadge({
  rating,
  maxStake,
  indexedRating,
}: RatingBadgeProps) {
  const bracket = bracketFor(rating);
  const disagrees =
    indexedRating !== null &&
    indexedRating !== undefined &&
    indexedRating !== rating;
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <span className="rounded-full border border-gold/60 px-2.5 py-0.5 text-sm">
        Rating {rating} · bracket {bracket.label}
        {maxStake ? <> · stake cap {formatUsdc(stakeCap(maxStake, rating))}</> : null}
      </span>
      {disagrees ? (
        <span role="status" className="text-sm text-gold">
          Rating may be out of date (index shows {indexedRating}).
        </span>
      ) : null}
    </span>
  );
}
