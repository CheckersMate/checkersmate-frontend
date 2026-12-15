import type { Match } from "@checkersmate/sdk";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import {
  DrawOfferBanner,
  drawOfferMovesRemaining,
} from "@/components/DrawOfferBanner";
import { MatchActions } from "@/components/MatchActions";
import { MatchClock, formatCountdown } from "@/components/MatchClock";

const LIGHT =
  "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";
const DARK =
  "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5";

function match(over: Partial<Match> = {}): Match {
  return {
    id: 7n,
    playerLight: LIGHT,
    playerDark: DARK,
    board: new Uint8Array(64),
    turn: LIGHT,
    stake: 20_000_000n,
    status: "Active",
    winner: null,
    secondsPerMove: 300n,
    moveDeadline: 1_800_000_300n,
    moveCount: 4,
    drawOfferedBy: null,
    drawOfferedAtMove: 0,
    variant: "English",
    ...over,
  };
}

const NOW = 1_800_000_000;

function actionsProps(over: Partial<Parameters<typeof MatchActions>[0]> = {}) {
  return {
    match: match(),
    ownAddress: LIGHT,
    contractDisabledReason: null,
    busy: false,
    nowSeconds: NOW,
    onAcceptChallenge: vi.fn(),
    onCancel: vi.fn(),
    onOfferDraw: vi.fn(),
    onResign: vi.fn(),
    onClaimTimeout: vi.fn(),
    ...over,
  };
}

describe("MatchClock", () => {
  it("counts down from move_deadline and shows the allowance", () => {
    render(
      <MatchClock
        moveDeadline={BigInt(NOW + 125)}
        secondsPerMove={300n}
        running
        nowSeconds={NOW}
      />,
    );
    expect(screen.getByText(/2:05 left/)).toBeInTheDocument();
    expect(screen.getByText(/5 minutes per move/)).toBeInTheDocument();
  });

  it("shows time up after the deadline and the open state before acceptance", () => {
    const { rerender } = render(
      <MatchClock
        moveDeadline={BigInt(NOW - 1)}
        secondsPerMove={300n}
        running
        nowSeconds={NOW}
      />,
    );
    expect(screen.getByText("Time up")).toBeInTheDocument();
    rerender(
      <MatchClock
        moveDeadline={0n}
        secondsPerMove={86400n}
        running={false}
        nowSeconds={NOW}
      />,
    );
    expect(screen.getByText(/Clock starts when/)).toBeInTheDocument();
    expect(formatCountdown(90061)).toBe("1d 1h left");
    expect(formatCountdown(0)).toBe("time up");
  });
});

describe("DrawOfferBanner", () => {
  it("shows moves remaining from move_count and draw_offered_at_move", () => {
    const offered = match({
      drawOfferedBy: DARK,
      moveCount: 5,
      drawOfferedAtMove: 4,
    });
    expect(drawOfferMovesRemaining(offered)).toBe(1);
    render(
      <DrawOfferBanner
        match={offered}
        ownAddress={LIGHT}
        accepting={false}
        onAcceptDraw={vi.fn()}
      />,
    );
    expect(screen.getByText(/valid for 1 more move/)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Accept draw" }),
    ).toBeInTheDocument();
  });

  it("expired offer shows as expired with no accept button", () => {
    const expired = match({
      drawOfferedBy: DARK,
      moveCount: 6,
      drawOfferedAtMove: 4,
    });
    expect(drawOfferMovesRemaining(expired)).toBe(0);
    render(
      <DrawOfferBanner
        match={expired}
        ownAddress={LIGHT}
        accepting={false}
        onAcceptDraw={vi.fn()}
      />,
    );
    expect(screen.getByText(/has expired/)).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Accept draw" }),
    ).not.toBeInTheDocument();
  });
});

describe("MatchActions", () => {
  it("resign is two-step", async () => {
    const user = userEvent.setup();
    const props = actionsProps();
    render(<MatchActions {...props} />);
    await user.click(screen.getByRole("button", { name: "Resign" }));
    expect(props.onResign).not.toHaveBeenCalled();
    expect(screen.getByText(/pays the whole pot/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Confirm resign" }));
    expect(props.onResign).toHaveBeenCalledTimes(1);
  });

  it("claim timeout disabled before deadline with remaining time, enabled after", () => {
    const { rerender } = render(<MatchActions {...actionsProps()} />);
    expect(
      screen.getByRole("button", { name: "Claim timeout" }),
    ).toBeDisabled();
    expect(screen.getByText(/available when the clock runs out/)).toBeInTheDocument();
    rerender(
      <MatchActions
        {...actionsProps({ nowSeconds: NOW + 301 })}
      />,
    );
    expect(
      screen.getByRole("button", { name: "Claim timeout" }),
    ).toBeEnabled();
  });

  it("cancel only while Open and only for the creator", () => {
    const { rerender } = render(
      <MatchActions
        {...actionsProps({
          match: match({ status: "Open", playerDark: null, moveDeadline: 0n }),
        })}
      />,
    );
    expect(
      screen.getByRole("button", { name: /Cancel challenge/ }),
    ).toBeInTheDocument();
    rerender(<MatchActions {...actionsProps()} />);
    expect(
      screen.queryByRole("button", { name: /Cancel challenge/ }),
    ).not.toBeInTheDocument();
  });

  it("offer draw and accept challenge visibility", () => {
    const { rerender } = render(<MatchActions {...actionsProps()} />);
    expect(
      screen.getByRole("button", { name: "Offer draw" }),
    ).toBeInTheDocument();
    rerender(
      <MatchActions
        {...actionsProps({
          ownAddress: DARK,
          match: match({ status: "Open", playerDark: null, moveDeadline: 0n }),
        })}
      />,
    );
    expect(
      screen.getByRole("button", { name: "Accept challenge" }),
    ).toBeInTheDocument();
  });

  it("finished matches show no actions", () => {
    render(
      <MatchActions
        {...actionsProps({ match: match({ status: "Finished", winner: LIGHT }) })}
      />,
    );
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
