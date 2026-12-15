import { describe, expect, it } from "vitest";
import { ValidationError } from "../src/errors";
import {
  bracketFor,
  expectedBp,
  matchStakeCap,
  ratingPreview,
  stakeCap,
  updatedRating,
} from "../src/ratings";
import { formatUsdc, stroopsToUsdc, usdcToStroops } from "../src/usdc";

describe("usdc conversion", () => {
  it("parses whole and fractional USDC to stroops", () => {
    expect(usdcToStroops("1")).toBe(10_000_000n);
    expect(usdcToStroops("10")).toBe(100_000_000n);
    expect(usdcToStroops("2.5")).toBe(25_000_000n);
    expect(usdcToStroops("0.0000001")).toBe(1n);
    expect(usdcToStroops("0")).toBe(0n);
    expect(usdcToStroops(" 3.25 ")).toBe(32_500_000n);
  });

  it("rejects a fractional stroop with the 7-decimals message", () => {
    expect(() => usdcToStroops("0.00000001")).toThrow(ValidationError);
    expect(() => usdcToStroops("0.00000001")).toThrow(/7 decimals/);
  });

  it("rejects malformed amounts", () => {
    for (const bad of ["", "abc", "-1", "1.2.3", ".5", "1e3", "1,5"]) {
      expect(() => usdcToStroops(bad)).toThrow(ValidationError);
    }
  });

  it("formats stroops with trailing zeros trimmed", () => {
    expect(stroopsToUsdc(10_000_000n)).toBe("1");
    expect(stroopsToUsdc(25_000_000n)).toBe("2.5");
    expect(stroopsToUsdc(1n)).toBe("0.0000001");
    expect(stroopsToUsdc(0n)).toBe("0");
    expect(stroopsToUsdc(12_340_000n)).toBe("1.234");
    expect(stroopsToUsdc(-25_000_000n)).toBe("-2.5");
    expect(formatUsdc(25_000_000n)).toBe("2.5 USDC");
  });

  it("round-trips every representable amount shape", () => {
    for (const text of ["0", "1", "2.5", "0.0000001", "9.9999999", "10"]) {
      expect(stroopsToUsdc(usdcToStroops(text))).toBe(text);
    }
  });
});

describe("ratings", () => {
  it("equal ratings win draw loss", () => {
    expect(updatedRating(1000, 1000, 10_000)).toBe(1016);
    expect(updatedRating(1000, 1000, 5_000)).toBe(1000);
    expect(updatedRating(1000, 1000, 0)).toBe(984);
  });

  it("every band, higher-rated wins and loses (contract cases)", () => {
    expect(updatedRating(1099, 1000, 10_000)).toBe(1115);
    expect(updatedRating(1100, 1000, 10_000)).toBe(1111);
    expect(updatedRating(1100, 1000, 0)).toBe(1080);
    expect(updatedRating(1200, 1000, 10_000)).toBe(1207);
    expect(updatedRating(1200, 1000, 0)).toBe(1176);
    expect(updatedRating(1300, 1000, 10_000)).toBe(1304);
    expect(updatedRating(1300, 1000, 0)).toBe(1273);
    expect(updatedRating(1400, 1000, 10_000)).toBe(1402);
    expect(updatedRating(2000, 1000, 10_000)).toBe(2002);
    expect(updatedRating(1400, 1000, 0)).toBe(1371);
  });

  it("lower-rated player mirror (contract cases)", () => {
    expect(updatedRating(1000, 1400, 10_000)).toBe(1029);
    expect(updatedRating(1000, 1400, 0)).toBe(998);
    expect(updatedRating(1000, 1400, 5_000)).toBe(1013);
    expect(updatedRating(1400, 1000, 5_000)).toBe(1387);
  });

  it("rating floor at 100", () => {
    expect(updatedRating(110, 110, 0)).toBe(100);
    expect(updatedRating(100, 100, 0)).toBe(100);
    expect(updatedRating(101, 500, 0)).toBe(100);
  });

  it("expected score bands at every boundary", () => {
    expect(expectedBp(0)).toBe(5000);
    expect(expectedBp(99)).toBe(5000);
    expect(expectedBp(100)).toBe(6400);
    expect(expectedBp(199)).toBe(6400);
    expect(expectedBp(200)).toBe(7600);
    expect(expectedBp(299)).toBe(7600);
    expect(expectedBp(300)).toBe(8500);
    expect(expectedBp(399)).toBe(8500);
    expect(expectedBp(400)).toBe(9100);
    expect(expectedBp(5000)).toBe(9100);
  });

  it("preview shows win draw loss deltas", () => {
    expect(ratingPreview(1000, 1000)).toEqual({ win: 16, draw: 0, loss: -16 });
    expect(ratingPreview(1000, 1400)).toEqual({ win: 29, draw: 13, loss: -2 });
  });

  it("bracket boundaries and cap fractions (contract cases)", () => {
    const max = 100_000_000n;
    expect(stakeCap(max, 100)).toBe(25_000_000n);
    expect(stakeCap(max, 1000)).toBe(25_000_000n);
    expect(stakeCap(max, 1199)).toBe(25_000_000n);
    expect(stakeCap(max, 1200)).toBe(50_000_000n);
    expect(stakeCap(max, 1399)).toBe(50_000_000n);
    expect(stakeCap(max, 1400)).toBe(75_000_000n);
    expect(stakeCap(max, 1599)).toBe(75_000_000n);
    expect(stakeCap(max, 1600)).toBe(100_000_000n);
    expect(stakeCap(max, 2400)).toBe(100_000_000n);
    expect(bracketFor(1000).label).toBe("1000–1199");
    expect(bracketFor(1600).max).toBeNull();
    // The lower-rated player's bracket caps the match.
    expect(matchStakeCap(max, 2000, 1000)).toBe(25_000_000n);
    expect(matchStakeCap(max, 1300, 1500)).toBe(50_000_000n);
  });
});
