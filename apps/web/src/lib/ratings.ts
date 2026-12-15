// Rating display helpers. The numbers come from the SDK, which
// mirrors the contract; this file only formats them.

import { bracketFor, ratingPreview, stakeCap } from "@checkersmate/sdk";

export { bracketFor, ratingPreview, stakeCap };

export function formatRatingChange(change: number): string {
  return change > 0 ? `+${change}` : `${change}`;
}

export function ratingPreviewText(
  rating: number,
  opponent: number,
): string {
  const preview = ratingPreview(rating, opponent);
  return `win ${formatRatingChange(preview.win)} / draw ${formatRatingChange(preview.draw)} / loss ${formatRatingChange(preview.loss)}`;
}
