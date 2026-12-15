// USDC conversion at 7 decimals, integer math only. Amounts on
// chain are i128 stroops; the app never shows a raw stroop count
// as if it were USDC, and never uses floats for money.

import { ValidationError } from "./errors";

export const USDC_DECIMALS = 7;
export const STROOPS_PER_USDC = 10_000_000n;

/**
 * Parse a decimal USDC string ("2", "2.5", "0.0000001") into
 * integer stroops. A fractional stroop is rejected.
 */
export function usdcToStroops(input: string): bigint {
  const text = input.trim();
  if (!/^\d+(\.\d+)?$/.test(text)) {
    throw new ValidationError(
      "Enter a stake in USDC, for example 1 or 2.5.",
    );
  }
  const [whole = "0", fraction = ""] = text.split(".");
  if (fraction.length > USDC_DECIMALS) {
    throw new ValidationError(
      "That amount is too precise — USDC has 7 decimals.",
    );
  }
  const padded = fraction.padEnd(USDC_DECIMALS, "0");
  return BigInt(whole) * STROOPS_PER_USDC + BigInt(padded || "0");
}

/**
 * Format stroops as a USDC decimal string: up to 7 decimal places,
 * trailing zeros trimmed, never scientific notation.
 */
export function stroopsToUsdc(stroops: bigint): string {
  const negative = stroops < 0n;
  const abs = negative ? -stroops : stroops;
  const whole = abs / STROOPS_PER_USDC;
  const fraction = abs % STROOPS_PER_USDC;
  const sign = negative ? "-" : "";
  if (fraction === 0n) return `${sign}${whole.toString()}`;
  const fractionText = fraction
    .toString()
    .padStart(USDC_DECIMALS, "0")
    .replace(/0+$/, "");
  return `${sign}${whole.toString()}.${fractionText}`;
}

/** Display form with the unit: "2.5 USDC". */
export function formatUsdc(stroops: bigint): string {
  return `${stroopsToUsdc(stroops)} USDC`;
}
