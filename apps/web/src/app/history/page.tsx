"use client";

import { useEffect, useMemo, useState } from "react";
import { HistoryList } from "@/components/HistoryList";
import { RatingBadge } from "@/components/RatingBadge";
import { useWallet } from "@/components/WalletProvider";
import { BackendClient, type HistoryEntry } from "@/lib/backend";

export default function HistoryPage() {
  const { config, wallet, rating } = useWallet();
  const backend = useMemo(
    () => new BackendClient(config.backendApiUrl, undefined, {
        wakeUrl: config.backendWakeUrl,
      }),
    [config.backendApiUrl, config.backendWakeUrl],
  );
  const [entries, setEntries] = useState<HistoryEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!wallet.address) {
      setEntries(null);
      return;
    }
    let cancelled = false;
    backend
      .playerMatches(wallet.address)
      .then((matches) => {
        if (!cancelled) {
          setEntries(matches);
          setError(null);
        }
      })
      .catch((cause: unknown) => {
        if (!cancelled) {
          setError(
            cause instanceof Error
              ? cause.message
              : "Your match history could not be loaded.",
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [backend, wallet.address]);

  return (
    <section className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">Your match history</h1>
        {rating !== null ? (
          <p className="mt-2">
            <RatingBadge rating={rating} maxStake={config.maxStake} />
          </p>
        ) : null}
      </div>
      {!wallet.address ? (
        <p className="text-cream/80">
          Connect Freighter to see your rated match history. Bot
          practice is free, unrated, and never appears here.
        </p>
      ) : error ? (
        <p role="alert" className="rounded border border-gold/50 px-4 py-3 text-sm">
          {error}
        </p>
      ) : entries === null ? (
        <p className="text-cream/70">Loading your matches…</p>
      ) : (
        <HistoryList entries={entries} />
      )}
    </section>
  );
}
