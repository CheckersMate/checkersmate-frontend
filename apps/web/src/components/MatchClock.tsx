"use client";

import { useEffect, useState } from "react";
import { formatTimeControl } from "@/lib/variants";

export function formatCountdown(totalSeconds: number): string {
  if (totalSeconds <= 0) return "time up";
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (days > 0) return `${days}d ${hours}h left`;
  if (hours > 0) return `${hours}h ${minutes}m left`;
  if (minutes > 0) {
    return `${minutes}:${String(seconds).padStart(2, "0")} left`;
  }
  return `${seconds}s left`;
}

export interface MatchClockProps {
  /** Unix seconds deadline for the player to move; 0 while Open. */
  moveDeadline: bigint;
  secondsPerMove: bigint;
  /** Only the player to move has a running clock. */
  running: boolean;
  /** Injected clock for tests; defaults to the wall clock. */
  nowSeconds?: number;
}

export function MatchClock({
  moveDeadline,
  secondsPerMove,
  running,
  nowSeconds,
}: MatchClockProps) {
  const [now, setNow] = useState(
    () => nowSeconds ?? Math.floor(Date.now() / 1000),
  );
  useEffect(() => {
    if (nowSeconds !== undefined) {
      setNow(nowSeconds);
      return;
    }
    if (!running) return;
    const timer = setInterval(
      () => setNow(Math.floor(Date.now() / 1000)),
      1000,
    );
    return () => clearInterval(timer);
  }, [running, nowSeconds]);

  if (moveDeadline === 0n) {
    return (
      <span className="text-sm text-cream/70">
        Clock starts when the challenge is accepted (
        {formatTimeControl(Number(secondsPerMove))}).
      </span>
    );
  }
  const remaining = Number(moveDeadline) - now;
  return (
    <span className="text-sm" role="timer">
      {remaining <= 0 ? (
        <span className="font-semibold text-piece-red">Time up</span>
      ) : (
        <>
          <span className="font-semibold">{formatCountdown(remaining)}</span>{" "}
          <span className="text-cream/70">
            of {formatTimeControl(Number(secondsPerMove))}
            {running ? "" : " (opponent to move)"}
          </span>
        </>
      )}
    </span>
  );
}
