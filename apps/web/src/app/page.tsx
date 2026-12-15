import Link from "next/link";
import { HomeSection } from "@/components/HomeSection";
import { loadConfig } from "@/lib/config";

export default function HomePage() {
  const config = loadConfig();
  return (
    <section className="space-y-6">
      <div className="space-y-2">
        <h1 className="text-3xl font-bold">
          Wagered checkers on Stellar
        </h1>
        <p className="max-w-2xl text-cream/80">
          Two players stake USDC, the winner takes the pot, and every
          rated match moves your ELO. Pick from eight variants —
          English, International, Brazilian, Russian, Pool, Italian,
          Spanish and Turkish — and choose your time control, from
          60 seconds to 7 days per move.
        </p>
      </div>
      {config.contractDisabledReason ? (
        <p className="rounded border border-gold/50 bg-navy-light px-4 py-3 text-sm">
          {config.contractDisabledReason} Bot practice is free and
          needs no wallet.
        </p>
      ) : null}
      <div className="flex flex-wrap gap-3">
        <Link
          href="/challenges"
          className="rounded bg-gold px-4 py-2 font-semibold text-navy"
        >
          Browse open challenges
        </Link>
        <Link
          href="/create"
          className="rounded border border-cream/40 px-4 py-2 font-semibold"
        >
          Create a challenge
        </Link>
        <Link
          href="/bots"
          className="rounded border border-cream/40 px-4 py-2 font-semibold"
        >
          Practice vs bots — free
        </Link>
      </div>
      <HomeSection />
    </section>
  );
}
