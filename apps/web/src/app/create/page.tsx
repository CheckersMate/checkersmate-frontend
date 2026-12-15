"use client";

import type { Variant } from "@checkersmate/sdk";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { StakeForm } from "@/components/StakeForm";
import { VariantPicker } from "@/components/VariantPicker";
import { useWallet } from "@/components/WalletProvider";
import { validateCreateForm } from "@/lib/createChallenge";

export default function CreatePage() {
  const router = useRouter();
  const { config, wallet, usdcBalance, rating, client, sign } = useWallet();
  const [variant, setVariant] = useState<Variant>("English");
  const [stakeText, setStakeText] = useState("1");
  const [secondsPerMove, setSecondsPerMove] = useState(300);
  const [opponentText, setOpponentText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);

  const validation = useMemo(
    () =>
      validateCreateForm({
        stakeText,
        secondsPerMove,
        opponentText,
        ownAddress: wallet.address,
        rating,
        usdcBalance,
        minStake: config.minStake,
        maxStake: config.maxStake,
      }),
    [
      stakeText,
      secondsPerMove,
      opponentText,
      wallet.address,
      rating,
      usdcBalance,
      config.minStake,
      config.maxStake,
    ],
  );
  const hasErrors = Object.keys(validation.errors).length > 0;
  const blockedReason =
    config.contractDisabledReason ??
    (wallet.status !== "connected"
      ? (wallet.message ??
        "Connect Freighter to create a challenge — your stake is pulled into the contract when you sign.")
      : null);

  async function onSubmit() {
    setTouched(true);
    setSubmitError(null);
    if (hasErrors || blockedReason || !wallet.address) return;
    if (validation.stakeStroops === null) return;
    setSubmitting(true);
    try {
      const created = await client.createMatch(
        wallet.address,
        validation.opponent,
        validation.stakeStroops,
        secondsPerMove,
        variant,
        { sign },
      );
      router.push(`/play/${created.matchId.toString()}`);
    } catch (cause) {
      setSubmitError(
        cause instanceof Error
          ? cause.message
          : "The challenge could not be created.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Create a challenge</h1>
        <p className="mt-1 text-cream/80">
          You play light and your stake is held by the contract until
          the match settles. You can cancel while the challenge is
          open and the stake is refunded.
        </p>
      </div>
      <VariantPicker value={variant} onChange={setVariant} />
      <StakeForm
        stakeText={stakeText}
        onStakeTextChange={setStakeText}
        secondsPerMove={secondsPerMove}
        onSecondsPerMoveChange={setSecondsPerMove}
        opponentText={opponentText}
        onOpponentTextChange={setOpponentText}
        usdcBalance={usdcBalance}
        minStake={config.minStake}
        maxStake={config.maxStake}
        errors={touched ? validation.errors : {}}
      />
      {blockedReason ? (
        <p role="alert" className="rounded border border-gold/50 px-4 py-3 text-sm">
          {blockedReason}
        </p>
      ) : null}
      {submitError ? (
        <p role="alert" className="rounded border border-piece-red px-4 py-3 text-sm">
          {submitError}
        </p>
      ) : null}
      <button
        type="button"
        onClick={() => void onSubmit()}
        disabled={submitting || blockedReason !== null}
        className="rounded bg-gold px-5 py-2.5 font-semibold text-navy disabled:opacity-60"
      >
        {submitting ? "Creating…" : "Create challenge"}
      </button>
    </section>
  );
}
