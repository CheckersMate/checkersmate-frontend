"use client";

import { useRouter } from "next/navigation";
import { useMemo } from "react";
import { ChallengesList } from "@/components/ChallengesList";
import { useWallet } from "@/components/WalletProvider";
import { BackendClient, type OpenChallenge } from "@/lib/backend";

export default function ChallengesPage() {
  const router = useRouter();
  const { config, wallet, rating, client, sign } = useWallet();
  const backend = useMemo(
    () => new BackendClient(config.backendApiUrl, undefined, {
        wakeUrl: config.backendWakeUrl,
      }),
    [config.backendApiUrl, config.backendWakeUrl],
  );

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
    <section className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">Open challenges</h1>
        <p className="mt-1 text-cream/80">
          Accepting pulls your matching stake into the contract and
          starts the clock. The rating gap must be 400 or less and
          the stake must fit your bracket cap — cards that would
          fail say exactly why.
        </p>
      </div>
      <ChallengesList
        backend={backend}
        ownAddress={wallet.address}
        ownRating={rating}
        maxStake={config.maxStake}
        contractDisabledReason={config.contractDisabledReason}
        onAccept={onAccept}
      />
    </section>
  );
}
