"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import {
  BackendClient,
  type HistoryEntry,
  type OpenChallenge,
} from "@/lib/backend";
import { ChallengesList } from "./ChallengesList";
import { useWallet } from "./WalletProvider";

export function HomeSection() {
  const router = useRouter();
  const { config, wallet, rating, client, sign } = useWallet();
  const backend = useMemo(
    () => new BackendClient(config.backendApiUrl, undefined, {
        wakeUrl: config.backendWakeUrl,
      }),
    [config.backendApiUrl, config.backendWakeUrl],
  );
  const [yourMatches, setYourMatches] = useState<HistoryEntry[]>([]);

  useEffect(() => {
    if (!wallet.address || !backend.isConfigured) {
      setYourMatches([]);
      return;
    }
    let cancelled = false;
    backend
      .playerMatches(wallet.address)
      .then((matches) => {
        if (!cancelled) {
          setYourMatches(
            matches.filter(
              (match) => match.result === "open" || match.result === "active",
            ),
          );
        }
      })
      .catch(() => {
        if (!cancelled) setYourMatches([]);
      });
    return () => {
      cancelled = true;
    };
  }, [backend, wallet.address]);

  async function onAccept(challenge: OpenChallenge) {
    if (!wallet.address) {
      throw new Error("Connect Freighter to accept this challenge.");
    }
    await client.acceptMatch(wallet.address, BigInt(challenge.matchId), {
      sign,
    });
    router.push(`/play/${challenge.matchId}`);
  }

  return (
    <div className="space-y-8">
      {yourMatches.length > 0 ? (
        <section>
          <h2 className="mb-3 text-xl font-bold">Your matches</h2>
          <ul className="space-y-2">
            {yourMatches.map((match) => (
              <li key={match.matchId}>
                <Link
                  href={`/play/${match.matchId}`}
                  className="text-gold underline"
                >
                  Match {match.matchId} — {match.variant} ({match.result})
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <section>
        <h2 className="mb-3 text-xl font-bold">Open challenges</h2>
        <ChallengesList
          backend={backend}
          ownAddress={wallet.address}
          ownRating={rating}
          maxStake={config.maxStake}
          contractDisabledReason={config.contractDisabledReason}
          onAccept={onAccept}
          showFilters={false}
        />
      </section>
    </div>
  );
}
