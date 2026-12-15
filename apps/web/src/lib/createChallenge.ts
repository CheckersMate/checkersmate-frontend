// Challenge-creation validation. Every failure names its rule and
// the allowed range, before any transaction is built.

import {
  formatUsdc,
  isValidStellarAddress,
  stakeCap,
  usdcToStroops,
} from "@checkersmate/sdk";

export interface CreateFormInput {
  stakeText: string;
  secondsPerMove: number;
  /** Empty string means an open challenge. */
  opponentText: string;
  ownAddress: string | null;
  rating: number | null;
  usdcBalance: bigint | null;
  minStake: bigint | null;
  maxStake: bigint | null;
}

export interface CreateFormResult {
  errors: Partial<Record<"stake" | "time" | "opponent", string>>;
  stakeStroops: bigint | null;
  opponent: string | null;
}

export function validateCreateForm(
  input: CreateFormInput,
): CreateFormResult {
  const errors: CreateFormResult["errors"] = {};
  let stakeStroops: bigint | null = null;

  try {
    stakeStroops = usdcToStroops(input.stakeText);
  } catch (cause) {
    errors.stake =
      cause instanceof Error ? cause.message : "Enter a stake in USDC.";
  }

  if (stakeStroops !== null) {
    if (input.minStake === null || input.maxStake === null) {
      errors.stake =
        "Stake limits are not configured for this deployment yet.";
    } else if (
      stakeStroops < input.minStake ||
      stakeStroops > input.maxStake
    ) {
      errors.stake = `Stake must be between ${formatUsdc(input.minStake)} and ${formatUsdc(input.maxStake)}.`;
    } else if (input.rating !== null) {
      const cap = stakeCap(input.maxStake, input.rating);
      if (stakeStroops > cap) {
        errors.stake = `That stake is above your bracket's cap of ${formatUsdc(cap)} at rating ${input.rating}.`;
      }
    }
    if (
      !errors.stake &&
      input.usdcBalance !== null &&
      stakeStroops > input.usdcBalance
    ) {
      errors.stake = `Your USDC balance is ${formatUsdc(input.usdcBalance)} — the stake cannot be above it.`;
    }
  }

  if (
    !Number.isInteger(input.secondsPerMove) ||
    input.secondsPerMove < 60 ||
    input.secondsPerMove > 604_800
  ) {
    errors.time =
      "Time per move must be between 60 seconds and 7 days (604800 seconds).";
  }

  const opponentText = input.opponentText.trim();
  let opponent: string | null = null;
  if (opponentText !== "") {
    if (!isValidStellarAddress(opponentText)) {
      errors.opponent =
        "That is not a well-formed Stellar address (it should start with G).";
    } else if (opponentText === input.ownAddress) {
      errors.opponent =
        "A direct challenge must name a different opponent — you cannot challenge yourself.";
    } else {
      opponent = opponentText;
    }
  }

  return { errors, stakeStroops, opponent };
}
