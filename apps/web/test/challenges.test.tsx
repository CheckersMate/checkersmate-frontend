import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import {
  ChallengeCard,
  acceptBlockedReason,
} from "@/components/ChallengeCard";
import { ChallengesList } from "@/components/ChallengesList";
import {
  BackendClient,
  BackendNotConfiguredError,
  type OpenChallenge,
} from "@/lib/backend";

const CREATOR =
  "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5";
const ME = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";
const OTHER =
  "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";

function challenge(over: Partial<OpenChallenge> = {}): OpenChallenge {
  return {
    matchId: "7",
    creator: CREATOR,
    opponent: null,
    variant: "Brazilian",
    stakeStroops: "20000000",
    secondsPerMove: 300,
    creatorRating: 1000,
    createdLedger: 100,
    ...over,
  };
}

describe("acceptBlockedReason", () => {
  it("allows an in-range accept", () => {
    expect(acceptBlockedReason(challenge(), ME, 1000, 100_000_000n)).toBeNull();
  });

  it("names gap, cap, own, direct and disconnected reasons exactly", () => {
    expect(
      acceptBlockedReason(
        challenge({ creatorRating: 1520 }),
        ME,
        1000,
        100_000_000n,
      ),
    ).toBe("Rating gap 520 — limit is 400.");
    expect(
      acceptBlockedReason(
        challenge({ stakeStroops: "30000000" }),
        ME,
        1000,
        100_000_000n,
      ),
    ).toBe("Stake above your cap of 2.5 USDC.");
    expect(acceptBlockedReason(challenge(), CREATOR, 1000, 100_000_000n)).toMatch(
      /Your own challenge/,
    );
    expect(
      acceptBlockedReason(
        challenge({ opponent: OTHER }),
        ME,
        1000,
        100_000_000n,
      ),
    ).toMatch(/only they can accept/);
    expect(acceptBlockedReason(challenge(), null, null, null)).toMatch(
      /Connect Freighter/,
    );
  });
});

describe("ChallengeCard", () => {
  it("shows variant, stake, time, rating, cap and preview; accept is one click", async () => {
    const user = userEvent.setup();
    const onAccept = vi.fn();
    render(
      <ChallengeCard
        challenge={challenge({ opponent: ME })}
        ownAddress={ME}
        ownRating={1000}
        maxStake={100_000_000n}
        contractDisabledReason={null}
        accepting={false}
        onAccept={onAccept}
      />,
    );
    expect(screen.getByText(/challenged you/)).toBeInTheDocument();
    expect(screen.getByText("2 USDC")).toBeInTheDocument();
    expect(screen.getByText(/5 minutes per move/)).toBeInTheDocument();
    expect(screen.getByText(/rating 1000/)).toBeInTheDocument();
    expect(screen.getByText(/your stake cap 2.5 USDC/)).toBeInTheDocument();
    expect(screen.getByText(/win \+16/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Accept challenge" }));
    expect(onAccept).toHaveBeenCalledTimes(1);
  });

  it("disabled card shows the exact reason", () => {
    render(
      <ChallengeCard
        challenge={challenge({ creatorRating: 1600 })}
        ownAddress={ME}
        ownRating={1000}
        maxStake={100_000_000n}
        contractDisabledReason={null}
        accepting={false}
        onAccept={vi.fn()}
      />,
    );
    expect(
      screen.getByRole("button", { name: "Accept challenge" }),
    ).toBeDisabled();
    expect(screen.getByText("Rating gap 600 — limit is 400.")).toBeInTheDocument();
  });
});

describe("BackendClient", () => {
  it("builds the open-challenges query and unwraps the list", async () => {
    const fetchFn = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ challenges: [challenge()] }),
    })) as unknown as typeof fetch;
    const backend = new BackendClient("https://api.example.test", fetchFn);
    const list = await backend.openChallenges({
      variant: "Brazilian",
      minStakeStroops: 10_000_000n,
      sort: "stake",
    });
    expect(list).toHaveLength(1);
    const url = (fetchFn as unknown as ReturnType<typeof vi.fn>).mock
      .calls[0]?.[0] as string;
    expect(url).toContain("/matches/open?");
    expect(url).toContain("variant=Brazilian");
    expect(url).toContain("min_stake=10000000");
    expect(url).toContain("sort=stake");
  });

  it("surfaces the backend error shape and unreachable state", async () => {
    const failing = vi.fn(async () => ({
      ok: false,
      status: 503,
      json: async () => ({
        error: "indexer_down",
        message: "The indexer is down.",
      }),
    })) as unknown as typeof fetch;
    await expect(
      new BackendClient("https://api.example.test", failing).openChallenges(),
    ).rejects.toThrow("The indexer is down.");
    const down = vi.fn(async () => {
      throw new Error("offline");
    }) as unknown as typeof fetch;
    await expect(
      new BackendClient("https://api.example.test", down).openChallenges(),
    ).rejects.toThrow(/not responding/);
    await expect(new BackendClient(null).openChallenges()).rejects.toBeInstanceOf(
      BackendNotConfiguredError,
    );
  });

  it("default fetch runs without the client as receiver", async () => {
    // Browsers throw "Illegal invocation" when fetch is called
    // with a receiver that is not the window. The client stores
    // its fetch function and calls it as this.fetchFn(...), so
    // the default must wrap the global fetch rather than store
    // it bare — otherwise every backend call fails in a real
    // browser (the challenges list and bot page e2e failures).
    const browserFetch = function (this: unknown) {
      if (this !== undefined && this !== globalThis) {
        throw new TypeError(
          "Failed to execute 'fetch' on 'Window': Illegal invocation",
        );
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => ({ challenges: [challenge()] }),
      });
    };
    vi.stubGlobal("fetch", browserFetch);
    try {
      const list = await new BackendClient(
        "https://api.example.test",
      ).openChallenges();
      expect(list).toHaveLength(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("ChallengesList", () => {
  it("renders backend challenges and the indexer-lag warning", async () => {
    const fetchFn = vi.fn(async (url: string) => ({
      ok: true,
      status: 200,
      json: async () =>
        url.includes("/health")
          ? { latestLedger: 90, lag: 40, gap: null }
          : { challenges: [challenge()] },
    })) as unknown as typeof fetch;
    render(
      <ChallengesList
        backend={new BackendClient("https://api.example.test", fetchFn)}
        ownAddress={ME}
        ownRating={1000}
        maxStake={100_000_000n}
        contractDisabledReason={null}
        onAccept={vi.fn(async () => undefined)}
      />,
    );
    expect(await screen.findByText("Brazilian")).toBeInTheDocument();
    expect(screen.getByText(/listings may be out of date/)).toBeInTheDocument();
  });

  it("empty state says what to do next", async () => {
    const fetchFn = vi.fn(async (url: string) => ({
      ok: true,
      status: 200,
      json: async () =>
        url.includes("/health")
          ? { latestLedger: 100, lag: 0, gap: null }
          : { challenges: [] },
    })) as unknown as typeof fetch;
    render(
      <ChallengesList
        backend={new BackendClient("https://api.example.test", fetchFn)}
        ownAddress={ME}
        ownRating={1000}
        maxStake={100_000_000n}
        contractDisabledReason={null}
        onAccept={vi.fn(async () => undefined)}
      />,
    );
    expect(
      await screen.findByText(/No open challenges — create one/),
    ).toBeInTheDocument();
  });
});
