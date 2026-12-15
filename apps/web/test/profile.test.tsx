import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { HistoryList } from "@/components/HistoryList";
import { RatingBadge } from "@/components/RatingBadge";
import type { HistoryEntry } from "@/lib/backend";

describe("RatingBadge", () => {
  it("shows rating, bracket and stake cap", () => {
    render(<RatingBadge rating={1250} maxStake={100_000_000n} />);
    expect(
      screen.getByText(/Rating 1250 · bracket 1200–1399 · stake cap 5 USDC/),
    ).toBeInTheDocument();
  });

  it("bracket boundaries display the right cap", () => {
    const { rerender } = render(
      <RatingBadge rating={1199} maxStake={100_000_000n} />,
    );
    expect(screen.getByText(/stake cap 2.5 USDC/)).toBeInTheDocument();
    rerender(<RatingBadge rating={1600} maxStake={100_000_000n} />);
    expect(screen.getByText(/bracket 1600\+ · stake cap 10 USDC/)).toBeInTheDocument();
  });

  it("index disagreement is shown as out of date", () => {
    render(
      <RatingBadge rating={1040} maxStake={100_000_000n} indexedRating={1000} />,
    );
    expect(
      screen.getByText(/Rating may be out of date \(index shows 1000\)/),
    ).toBeInTheDocument();
  });

  it("agreeing index shows no warning", () => {
    render(
      <RatingBadge rating={1040} maxStake={100_000_000n} indexedRating={1040} />,
    );
    expect(screen.queryByText(/out of date/)).not.toBeInTheDocument();
  });
});

describe("HistoryList", () => {
  it("renders variant, opponent, stake, result and rating change", () => {
    const entries: HistoryEntry[] = [
      {
        matchId: "7",
        variant: "Brazilian",
        opponent:
          "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
        stakeStroops: "20000000",
        status: "Finished",
        result: "win",
        ratingChange: 16,
        createdLedger: 100,
      },
    ];
    render(<HistoryList entries={entries} />);
    expect(screen.getByText("Brazilian")).toBeInTheDocument();
    expect(screen.getByText("2 USDC")).toBeInTheDocument();
    expect(screen.getByText("win")).toBeInTheDocument();
    expect(screen.getByText("+16")).toBeInTheDocument();
  });

  it("empty history says bot practice never appears", () => {
    render(<HistoryList entries={[]} />);
    expect(screen.getByText(/Bot practice never appears here/)).toBeInTheDocument();
  });
});
