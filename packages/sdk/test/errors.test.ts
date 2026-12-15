import { describe, expect, it } from "vitest";
import {
  CONTRACT_ERRORS,
  ContractError,
  contractErrorNameForCode,
  messageForContractError,
  parseContractError,
} from "../src/errors";
import { isMatchStatus, isVariant, VARIANTS } from "../src/types";

describe("contract errors", () => {
  it("has all 18 errors with the contract's codes", () => {
    expect(Object.keys(CONTRACT_ERRORS)).toHaveLength(18);
    expect(CONTRACT_ERRORS.AlreadyInitialized.code).toBe(1);
    expect(CONTRACT_ERRORS.CaptureRequired.code).toBe(11);
    expect(CONTRACT_ERRORS.RatingFloor.code).toBe(18);
    const codes = Object.values(CONTRACT_ERRORS).map((e) => e.code);
    expect(new Set(codes).size).toBe(18);
  });

  it("maps every code back to its name", () => {
    for (const [name, def] of Object.entries(CONTRACT_ERRORS)) {
      expect(contractErrorNameForCode(def.code)).toBe(name);
    }
    expect(contractErrorNameForCode(0)).toBeNull();
    expect(contractErrorNameForCode(99)).toBeNull();
  });

  it("gives every error a plain message, never a raw code", () => {
    for (const name of Object.keys(CONTRACT_ERRORS) as Array<
      keyof typeof CONTRACT_ERRORS
    >) {
      const message = messageForContractError(name);
      expect(message.length).toBeGreaterThan(10);
      expect(message).not.toContain(name);
    }
    expect(messageForContractError("CaptureRequired")).toContain(
      "you must take it",
    );
    expect(messageForContractError("RatingGapTooLarge")).toContain("400");
  });

  it("parses Error(Contract, #n) from RPC diagnostic text", () => {
    const err = parseContractError(
      "HostError: Error(Contract, #11) capture required",
    );
    expect(err).toBeInstanceOf(ContractError);
    expect(err?.contractErrorName).toBe("CaptureRequired");
    expect(err?.code).toBe(11);
    expect(parseContractError("Error(Contract, #3)")?.contractErrorName).toBe(
      "MatchNotFound",
    );
    expect(parseContractError("some other failure")).toBeNull();
    expect(parseContractError("Error(Contract, #99)")).toBeNull();
  });
});

describe("contract types", () => {
  it("lists the 8 variants in contract order", () => {
    expect(VARIANTS).toEqual([
      "English",
      "International",
      "Brazilian",
      "Russian",
      "Pool",
      "Italian",
      "Spanish",
      "Turkish",
    ]);
    expect(isVariant("Turkish")).toBe(true);
    expect(isVariant("Checkers")).toBe(false);
    expect(isMatchStatus("Open")).toBe(true);
    expect(isMatchStatus("Pending")).toBe(false);
  });
});
