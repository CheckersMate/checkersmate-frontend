"use client";

import { VARIANTS, usdcToStroops, type Variant } from "@checkersmate/sdk";
import { useCallback, useEffect, useState } from "react";
import {
  BackendClient,
  type HealthStatus,
  type OpenChallenge,
} from "@/lib/backend";
import { ChallengeCard } from "./ChallengeCard";

export interface ChallengesListProps {
  backend: BackendClient;
  ownAddress: string | null;
  ownRating: number | null;
  maxStake: bigint | null;
  contractDisabledReason: string | null;
  onAccept: (challenge: OpenChallenge) => Promise<void>;
  showFilters?: boolean;
}

type Sort = "newest" | "stake" | "creator_rating";

export function ChallengesList({
  backend,
  ownAddress,
  ownRating,
  maxStake,
  contractDisabledReason,
  onAccept,
  showFilters = true,
}: ChallengesListProps) {
  const [challenges, setChallenges] = useState<OpenChallenge[] | null>(null);
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [variant, setVariant] = useState<Variant | "">("");
  const [minStakeText, setMinStakeText] = useState("");
  const [maxStakeText, setMaxStakeText] = useState("");
  const [sort, setSort] = useState<Sort>("newest");
  const [acceptingId, setAcceptingId] = useState<string | null>(null);
  const [acceptError, setAcceptError] = useState<string | null>(null);
  const [waking, setWaking] = useState(false);

  useEffect(() => {
    backend.onWakingChange = setWaking;
    return () => {
      backend.onWakingChange = null;
    };
  }, [backend]);

  const load = useCallback(async () => {
    setError(null);
    try {
      const query: Parameters<BackendClient["openChallenges"]>[0] = {
        sort,
      };
      if (variant) query.variant = variant;
      if (minStakeText.trim()) {
        query.minStakeStroops = usdcToStroops(minStakeText);
      }
      if (maxStakeText.trim()) {
        query.maxStakeStroops = usdcToStroops(maxStakeText);
      }
      const [list, healthStatus] = await Promise.all([
        backend.openChallenges(query),
        backend.health().catch(() => null),
      ]);
      setChallenges(list);
      setHealth(healthStatus);
    } catch (cause) {
      setChallenges(null);
      setError(
        cause instanceof Error
          ? cause.message
          : "Open challenges could not be loaded.",
      );
    }
  }, [backend, variant, minStakeText, maxStakeText, sort]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleAccept(challenge: OpenChallenge) {
    setAcceptingId(challenge.matchId);
    setAcceptError(null);
    try {
      await onAccept(challenge);
    } catch (cause) {
      setAcceptError(
        cause instanceof Error
          ? cause.message
          : "The challenge could not be accepted.",
      );
    } finally {
      setAcceptingId(null);
    }
  }

  return (
    <div className="space-y-4">
      {showFilters ? (
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-sm">
            Variant
            <select
              value={variant}
              onChange={(event) =>
                setVariant(event.target.value as Variant | "")
              }
              className="ml-2 rounded border border-cream/30 bg-navy-light px-2 py-1.5"
            >
              <option value="">All variants</option>
              {VARIANTS.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            Min stake (USDC)
            <input
              inputMode="decimal"
              value={minStakeText}
              onChange={(event) => setMinStakeText(event.target.value)}
              className="ml-2 w-24 rounded border border-cream/30 bg-navy-light px-2 py-1.5"
            />
          </label>
          <label className="text-sm">
            Max stake (USDC)
            <input
              inputMode="decimal"
              value={maxStakeText}
              onChange={(event) => setMaxStakeText(event.target.value)}
              className="ml-2 w-24 rounded border border-cream/30 bg-navy-light px-2 py-1.5"
            />
          </label>
          <label className="text-sm">
            Sort
            <select
              value={sort}
              onChange={(event) => setSort(event.target.value as Sort)}
              className="ml-2 rounded border border-cream/30 bg-navy-light px-2 py-1.5"
            >
              <option value="newest">Newest first</option>
              <option value="stake">Stake</option>
              <option value="creator_rating">Creator rating</option>
            </select>
          </label>
        </div>
      ) : null}

      {health && (health.gap !== null || health.lag > 12) ? (
        <p role="alert" className="rounded border border-gold/50 px-4 py-3 text-sm">
          The indexer is behind
          {health.gap ? ` (${health.gap})` : ` by ${health.lag} ledgers`} —
          listings may be out of date.
        </p>
      ) : null}
      {acceptError ? (
        <p role="alert" className="rounded border border-piece-red px-4 py-3 text-sm">
          {acceptError}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="rounded border border-gold/50 px-4 py-3 text-sm">
          {error}
        </p>
      ) : challenges === null ? (
        <p className="text-cream/70">
          {waking
            ? "Waking the backend up — it sleeps when idle, so this can take a minute…"
            : "Loading open challenges…"}
        </p>
      ) : challenges.length === 0 ? (
        <p className="text-cream/80">
          No open challenges{variant ? ` in ${variant}` : ""} — create one
          and be the first on the board.
        </p>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {challenges.map((challenge) => (
            <ChallengeCard
              key={challenge.matchId}
              challenge={challenge}
              ownAddress={ownAddress}
              ownRating={ownRating}
              maxStake={maxStake}
              contractDisabledReason={contractDisabledReason}
              accepting={acceptingId === challenge.matchId}
              onAccept={(item) => void handleAccept(item)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
