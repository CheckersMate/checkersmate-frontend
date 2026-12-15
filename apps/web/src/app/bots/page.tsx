"use client";

import { useMemo } from "react";
import { BotGame } from "@/components/BotGame";
import { useWallet } from "@/components/WalletProvider";
import { BackendClient } from "@/lib/backend";

export default function BotsPage() {
  const { config } = useWallet();
  const backend = useMemo(
    () => new BackendClient(config.backendApiUrl),
    [config.backendApiUrl],
  );
  return (
    <section className="space-y-5">
      <h1 className="text-2xl font-bold">Practice vs bots</h1>
      <BotGame backend={backend} />
    </section>
  );
}
