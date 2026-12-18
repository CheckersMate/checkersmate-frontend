"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { RatingBadge } from "@/components/RatingBadge";
import { useWallet } from "@/components/WalletProvider";
import { BackendClient, type LeaderboardEntry } from "@/lib/backend";
import { shortAddress } from "@/lib/variants";

export default function LeaderboardPage() {
  const { config } = useWallet();
  const backend = useMemo(
    () => new BackendClient(config.backendApiUrl, undefined, {
        wakeUrl: config.backendWakeUrl,
      }),
    [config.backendApiUrl, config.backendWakeUrl],
  );
  const [players, setPlayers] = useState<LeaderboardEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    backend
      .leaderboard(50)
      .then((entries) => {
        if (!cancelled) setPlayers(entries);
      })
      .catch((cause: unknown) => {
        if (!cancelled) {
          setError(
            cause instanceof Error
              ? cause.message
              : "The leaderboard could not be loaded.",
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [backend]);

  return (
    <section className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">Leaderboard</h1>
        <p className="mt-1 text-cream/80">
          Players ranked by ELO from rated matches only. Bot practice
          never moves a rating and never appears here.
        </p>
      </div>
      {error ? (
        <p role="alert" className="rounded border border-gold/50 px-4 py-3 text-sm">
          {error}
        </p>
      ) : players === null ? (
        <p className="text-cream/70">Loading the leaderboard…</p>
      ) : players.length === 0 ? (
        <p className="text-cream/80">
          No finished rated matches yet — the first settled match
          puts its players on this board.
        </p>
      ) : (
        <ol className="space-y-2">
          {players.map((player, index) => (
            <li
              key={player.address}
              className="flex flex-wrap items-center gap-3 rounded border border-cream/20 bg-navy-light px-4 py-3"
            >
              <span className="w-8 font-bold text-gold">{index + 1}</span>
              <Link
                href={`/profile/${player.address}`}
                className="font-mono underline"
                title={player.address}
              >
                {shortAddress(player.address)}
              </Link>
              <RatingBadge rating={player.rating} maxStake={config.maxStake} />
              <span className="text-sm text-cream/70">
                {player.matchesPlayed} rated match
                {player.matchesPlayed === 1 ? "" : "es"}
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
