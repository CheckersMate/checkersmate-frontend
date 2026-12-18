"use client";

import type { PlayerStats } from "@checkersmate/sdk";
import { use, useEffect, useMemo, useState } from "react";
import { HistoryList } from "@/components/HistoryList";
import { RatingBadge } from "@/components/RatingBadge";
import { useWallet } from "@/components/WalletProvider";
import {
  BackendClient,
  type HistoryEntry,
  type PlayerProfile,
} from "@/lib/backend";

export default function ProfilePage({
  params,
}: {
  params: Promise<{ address: string }>;
}) {
  const { address } = use(params);
  const { config, client } = useWallet();
  const backend = useMemo(
    () => new BackendClient(config.backendApiUrl, undefined, {
        wakeUrl: config.backendWakeUrl,
      }),
    [config.backendApiUrl, config.backendWakeUrl],
  );
  const [indexed, setIndexed] = useState<PlayerProfile | null>(null);
  const [contractStats, setContractStats] = useState<PlayerStats | null>(
    null,
  );
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const [profile, matches, stats] = await Promise.all([
        backend.player(address).catch(() => null),
        backend.playerMatches(address).catch(() => [] as HistoryEntry[]),
        client.isDeployed
          ? client.getStats(address).catch(() => null)
          : Promise.resolve(null),
      ]);
      if (cancelled) return;
      setIndexed(profile);
      setHistory(matches);
      setContractStats(stats);
      if (profile === null && stats === null) {
        setError(
          backend.isConfigured
            ? "This player could not be loaded from the backend or the contract."
            : "The backend is not configured and the contract is not deployed yet, so profiles are unavailable.",
        );
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [address, backend, client]);

  // The contract is the source of truth; the index is a cache. A
  // disagreement is shown, never silently papered over.
  const rating = contractStats?.rating ?? indexed?.rating ?? null;
  const wins = contractStats?.wins ?? indexed?.wins;
  const losses = contractStats?.losses ?? indexed?.losses;
  const draws = contractStats?.draws ?? indexed?.draws;
  const played = contractStats?.matchesPlayed ?? indexed?.matchesPlayed;

  return (
    <section className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">Player profile</h1>
        <p className="mt-1 break-all font-mono text-sm text-cream/80">
          {address}
        </p>
        {rating !== null ? (
          <p className="mt-3">
            <RatingBadge
              rating={rating}
              maxStake={config.maxStake}
              indexedRating={
                contractStats !== null ? (indexed?.rating ?? null) : null
              }
            />
          </p>
        ) : null}
        {played !== undefined ? (
          <p className="mt-2 text-cream/80">
            {wins} wins · {losses} losses · {draws} draws · {played}{" "}
            rated matches played
          </p>
        ) : null}
      </div>
      {error ? (
        <p role="alert" className="rounded border border-gold/50 px-4 py-3 text-sm">
          {error}
        </p>
      ) : (
        <HistoryList entries={history} />
      )}
    </section>
  );
}
