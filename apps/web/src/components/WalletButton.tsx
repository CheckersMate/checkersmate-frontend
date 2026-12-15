"use client";

import { FREIGHTER_INSTALL_URL } from "@/lib/wallet";
import { shortAddress } from "@/lib/variants";
import { useWallet, walletSummary } from "./WalletProvider";

export function WalletButton() {
  const { wallet, usdcBalance, rating, connect, disconnect } = useWallet();
  const summary = walletSummary(wallet, usdcBalance, rating);

  if (wallet.status === "not-installed") {
    return (
      <span className="flex items-center gap-2 text-sm">
        <a
          href={FREIGHTER_INSTALL_URL}
          target="_blank"
          rel="noreferrer"
          className="rounded bg-gold px-3 py-1.5 font-semibold text-navy"
        >
          Install Freighter
        </a>
        <span className="text-cream/70">{wallet.message}</span>
      </span>
    );
  }

  if (wallet.address) {
    return (
      <span className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-mono" title={wallet.address}>
          {shortAddress(wallet.address)}
        </span>
        {summary ? (
          <span className="text-cream/70" data-testid="wallet-summary">
            {summary}
          </span>
        ) : null}
        {wallet.message ? (
          <span className="text-gold" role="alert">
            {wallet.message}
          </span>
        ) : null}
        <button
          type="button"
          onClick={disconnect}
          className="rounded border border-cream/40 px-2 py-1"
        >
          Disconnect
        </button>
      </span>
    );
  }

  return (
    <span className="flex items-center gap-2 text-sm">
      <button
        type="button"
        onClick={() => void connect()}
        disabled={wallet.status === "connecting"}
        className="rounded bg-gold px-3 py-1.5 font-semibold text-navy disabled:opacity-60"
      >
        {wallet.status === "connecting" ? "Connecting…" : "Connect Freighter"}
      </button>
      {wallet.message ? (
        <span className="text-gold" role="alert">
          {wallet.message}
        </span>
      ) : null}
    </span>
  );
}
