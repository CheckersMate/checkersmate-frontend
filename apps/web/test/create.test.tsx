import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { VariantPicker } from "@/components/VariantPicker";
import {
  validateCreateForm,
  type CreateFormInput,
} from "@/lib/createChallenge";

const OWN =
  "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";

function input(over: Partial<CreateFormInput> = {}): CreateFormInput {
  return {
    stakeText: "1",
    secondsPerMove: 300,
    opponentText: "",
    ownAddress: OWN,
    rating: 1000,
    usdcBalance: 100_000_000n,
    minStake: 10_000_000n,
    maxStake: 100_000_000n,
    ...over,
  };
}

describe("validateCreateForm", () => {
  it("accepts a valid open challenge", () => {
    const result = validateCreateForm(input());
    expect(result.errors).toEqual({});
    expect(result.stakeStroops).toBe(10_000_000n);
    expect(result.opponent).toBeNull();
  });

  it("stake failures name the rule", () => {
    expect(validateCreateForm(input({ stakeText: "0.5" })).errors.stake).toMatch(
      /between 1 USDC and 10 USDC/,
    );
    expect(validateCreateForm(input({ stakeText: "11" })).errors.stake).toMatch(
      /between 1 USDC and 10 USDC/,
    );
    // Rating 1000 caps at 2.5 USDC.
    expect(validateCreateForm(input({ stakeText: "3" })).errors.stake).toMatch(
      /bracket's cap of 2.5 USDC/,
    );
    expect(
      validateCreateForm(input({ stakeText: "2", usdcBalance: 10_000_000n }))
        .errors.stake,
    ).toMatch(/balance is 1 USDC/);
    expect(
      validateCreateForm(input({ stakeText: "1.00000001" })).errors.stake,
    ).toMatch(/7 decimals/);
    expect(validateCreateForm(input({ stakeText: "abc" })).errors.stake).toMatch(
      /Enter a stake/,
    );
  });

  it("time control failures name the range", () => {
    expect(validateCreateForm(input({ secondsPerMove: 59 })).errors.time).toMatch(
      /60 seconds and 7 days/,
    );
    expect(
      validateCreateForm(input({ secondsPerMove: 604_801 })).errors.time,
    ).toMatch(/60 seconds and 7 days/);
    expect(validateCreateForm(input({ secondsPerMove: 60 })).errors).toEqual({});
    expect(
      validateCreateForm(input({ secondsPerMove: 604_800 })).errors,
    ).toEqual({});
  });

  it("opponent failures name the rule", () => {
    expect(
      validateCreateForm(input({ opponentText: "not-an-address" })).errors
        .opponent,
    ).toMatch(/well-formed Stellar address/);
    expect(
      validateCreateForm(input({ opponentText: OWN })).errors.opponent,
    ).toMatch(/cannot challenge yourself/);
    const other =
      "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5";
    const ok = validateCreateForm(input({ opponentText: other }));
    expect(ok.errors).toEqual({});
    expect(ok.opponent).toBe(other);
  });
});

describe("VariantPicker", () => {
  it("shows all 8 variants with rules for the selected one", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<VariantPicker value="English" onChange={onChange} />);
    for (const name of [
      "English",
      "International",
      "Brazilian",
      "Russian",
      "Pool",
      "Italian",
      "Spanish",
      "Turkish",
    ]) {
      expect(screen.getByRole("radio", { name: new RegExp(`^${name}`) })).toBeInTheDocument();
    }
    expect(screen.getByText(/Captures are mandatory/)).toBeInTheDocument();
    expect(screen.getAllByText(/Dark moves first/)[0]).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: /Turkish/ }));
    expect(onChange).toHaveBeenCalledWith("Turkish");
  });
});
