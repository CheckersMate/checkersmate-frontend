"use client";

import { formatUsdc } from "@checkersmate/sdk";
import { TIME_CONTROL_PRESETS } from "@/lib/variants";
import type { CreateFormResult } from "@/lib/createChallenge";

export interface StakeFormProps {
  stakeText: string;
  onStakeTextChange: (value: string) => void;
  secondsPerMove: number;
  onSecondsPerMoveChange: (value: number) => void;
  opponentText: string;
  onOpponentTextChange: (value: string) => void;
  usdcBalance: bigint | null;
  minStake: bigint | null;
  maxStake: bigint | null;
  errors: CreateFormResult["errors"];
}

export function StakeForm({
  stakeText,
  onStakeTextChange,
  secondsPerMove,
  onSecondsPerMoveChange,
  opponentText,
  onOpponentTextChange,
  usdcBalance,
  minStake,
  maxStake,
  errors,
}: StakeFormProps) {
  const isPreset = TIME_CONTROL_PRESETS.some(
    (preset) => preset.seconds === secondsPerMove,
  );
  return (
    <div className="space-y-5">
      <div>
        <label htmlFor="stake" className="mb-1 block font-semibold">
          Stake (USDC)
        </label>
        <input
          id="stake"
          inputMode="decimal"
          value={stakeText}
          onChange={(event) => onStakeTextChange(event.target.value)}
          className="w-48 rounded border border-cream/30 bg-navy-light px-3 py-2"
          aria-describedby={errors.stake ? "stake-error" : undefined}
        />
        <p className="mt-1 text-sm text-cream/70">
          {minStake !== null && maxStake !== null
            ? `Between ${formatUsdc(minStake)} and ${formatUsdc(maxStake)}, capped by your rating bracket. `
            : ""}
          {usdcBalance !== null
            ? `Your balance: ${formatUsdc(usdcBalance)}.`
            : ""}
        </p>
        {errors.stake ? (
          <p id="stake-error" role="alert" className="mt-1 text-sm text-gold">
            {errors.stake}
          </p>
        ) : null}
      </div>

      <div>
        <label htmlFor="time-control" className="mb-1 block font-semibold">
          Time per move
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <select
            id="time-control"
            value={isPreset ? String(secondsPerMove) : "custom"}
            onChange={(event) => {
              if (event.target.value !== "custom") {
                onSecondsPerMoveChange(Number(event.target.value));
              }
            }}
            className="rounded border border-cream/30 bg-navy-light px-3 py-2"
          >
            {TIME_CONTROL_PRESETS.map((preset) => (
              <option key={preset.seconds} value={preset.seconds}>
                {preset.label}
              </option>
            ))}
            <option value="custom">Custom seconds…</option>
          </select>
          <label className="flex items-center gap-2 text-sm">
            Custom seconds
            <input
              type="number"
              min={60}
              max={604800}
              value={secondsPerMove}
              onChange={(event) =>
                onSecondsPerMoveChange(Number(event.target.value))
              }
              className="w-32 rounded border border-cream/30 bg-navy-light px-3 py-2"
              aria-describedby={errors.time ? "time-error" : undefined}
            />
          </label>
        </div>
        {errors.time ? (
          <p id="time-error" role="alert" className="mt-1 text-sm text-gold">
            {errors.time}
          </p>
        ) : null}
      </div>

      <div>
        <label htmlFor="opponent" className="mb-1 block font-semibold">
          Opponent (optional)
        </label>
        <input
          id="opponent"
          value={opponentText}
          onChange={(event) => onOpponentTextChange(event.target.value)}
          placeholder="Leave empty for an open challenge"
          className="w-full max-w-xl rounded border border-cream/30 bg-navy-light px-3 py-2 font-mono text-sm"
          aria-describedby={errors.opponent ? "opponent-error" : undefined}
        />
        <p className="mt-1 text-sm text-cream/70">
          A Stellar address makes this a direct challenge only that
          player can accept.
        </p>
        {errors.opponent ? (
          <p
            id="opponent-error"
            role="alert"
            className="mt-1 text-sm text-gold"
          >
            {errors.opponent}
          </p>
        ) : null}
      </div>
    </div>
  );
}
