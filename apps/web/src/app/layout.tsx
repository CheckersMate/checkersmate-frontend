import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { WalletButton } from "@/components/WalletButton";
import { WalletProvider } from "@/components/WalletProvider";
import { loadConfig } from "@/lib/config";
import "../styles/globals.css";

export const metadata: Metadata = {
  title: "CheckersMate — wagered checkers on Stellar",
  description:
    "Rated P2P checkers for USDC stakes on Stellar. Eight variants, ELO ratings, free bot practice.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  const config = loadConfig();
  return (
    <html lang="en">
      <body>
        <WalletProvider>
        <header className="border-b border-cream/15">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
            <Link href="/" className="text-lg font-bold tracking-tight">
              Checkers<span className="text-gold">Mate</span>
            </Link>
            <nav className="flex flex-wrap gap-x-4 text-sm">
              <Link href="/challenges" className="hover:text-gold">
                Challenges
              </Link>
              <Link href="/create" className="hover:text-gold">
                Create
              </Link>
              <Link href="/bots" className="hover:text-gold">
                Practice vs bots
              </Link>
              <Link href="/leaderboard" className="hover:text-gold">
                Leaderboard
              </Link>
              <Link href="/history" className="hover:text-gold">
                History
              </Link>
            </nav>
            <span className="ml-auto flex items-center gap-3">
              <span className="rounded-full border border-gold/50 px-2 py-0.5 text-xs text-gold">
                {config.networkLabel}
              </span>
              <WalletButton />
            </span>
          </div>
        </header>
        <main className="mx-auto max-w-6xl px-4 py-6">{children}</main>
        <footer className="border-t border-cream/15 py-4 text-center text-xs text-cream/60">
          CheckersMate — stakes, ratings and settlement live in the
          CheckersGame contract on Stellar. Bot games are free and
          unrated.
        </footer>
        </WalletProvider>
      </body>
    </html>
  );
}
