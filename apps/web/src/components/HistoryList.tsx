"use client";

import { formatUsdc } from "@checkersmate/sdk";
import Link from "next/link";
import type { HistoryEntry } from "@/lib/backend";
import { formatRatingChange } from "@/lib/ratings";
import { shortAddress } from "@/lib/variants";

export function HistoryList({ entries }: { entries: HistoryEntry[] }) {
  if (entries.length === 0) {
    return (
      <p className="text-cream/80">
        No rated matches yet — accept an open challenge or create one
        to start your record. Bot practice never appears here.
      </p>
    );
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-cream/20 text-cream/70">
            <th className="py-2 pr-4">Match</th>
            <th className="py-2 pr-4">Variant</th>
            <th className="py-2 pr-4">Opponent</th>
            <th className="py-2 pr-4">Stake</th>
            <th className="py-2 pr-4">Result</th>
            <th className="py-2">Rating change</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((entry) => (
            <tr key={entry.matchId} className="border-b border-cream/10">
              <td className="py-2 pr-4">
                <Link href={`/play/${entry.matchId}`} className="text-gold underline">
                  {entry.matchId}
                </Link>
              </td>
              <td className="py-2 pr-4">{entry.variant}</td>
              <td className="py-2 pr-4 font-mono">
                {entry.opponent ? shortAddress(entry.opponent) : "—"}
              </td>
              <td className="py-2 pr-4">
                {formatUsdc(BigInt(entry.stakeStroops))}
              </td>
              <td className="py-2 pr-4 capitalize">{entry.result}</td>
              <td className="py-2">
                {entry.ratingChange === null
                  ? "—"
                  : formatRatingChange(entry.ratingChange)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
