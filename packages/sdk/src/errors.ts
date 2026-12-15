// Contract errors, mirroring contracts/checkers-game/src/errors.rs.
// Codes are the contracterror discriminants; messages are the plain
// words the app shows. A failure the contract named is never shown
// as a raw code or as "something went wrong".

export const CONTRACT_ERRORS = {
  AlreadyInitialized: {
    code: 1,
    message: "The contract has already been set up.",
  },
  NotInitialized: {
    code: 2,
    message: "The contract has not been set up yet.",
  },
  MatchNotFound: {
    code: 3,
    message: "That match does not exist.",
  },
  MatchNotOpen: {
    code: 4,
    message: "That challenge is no longer open.",
  },
  MatchNotActive: {
    code: 5,
    message: "That match is not active.",
  },
  NotYourTurn: {
    code: 6,
    message: "It is not your turn.",
  },
  NotParticipant: {
    code: 7,
    message: "You are not a player in that match.",
  },
  NotInvitedOpponent: {
    code: 8,
    message: "That challenge was made for a different opponent.",
  },
  RatingGapTooLarge: {
    code: 9,
    message: "The rating gap is over 400, so this match cannot start.",
  },
  InvalidMove: {
    code: 10,
    message: "That move is not legal in this variant.",
  },
  CaptureRequired: {
    code: 11,
    message: "A capture is available — you must take it.",
  },
  StakeOutOfRange: {
    code: 12,
    message:
      "That stake is outside the allowed range or above your bracket's cap.",
  },
  StakeMismatch: {
    code: 13,
    message: "The stake does not match the challenge stake.",
  },
  DrawNotOffered: {
    code: 14,
    message: "No draw offer is open on that match.",
  },
  NotDrawOffer: {
    code: 15,
    message: "You cannot accept your own draw offer.",
  },
  DeadlineNotPassed: {
    code: 16,
    message: "The move deadline has not passed yet.",
  },
  InvalidTimeControl: {
    code: 17,
    message: "Time per move must be between 60 seconds and 7 days.",
  },
  RatingFloor: {
    code: 18,
    message: "A rating cannot go below 100.",
  },
} as const;

export type ContractErrorName = keyof typeof CONTRACT_ERRORS;

const NAME_BY_CODE = new Map<number, ContractErrorName>(
  Object.entries(CONTRACT_ERRORS).map(([name, def]) => [
    def.code,
    name as ContractErrorName,
  ]),
);

export function contractErrorNameForCode(
  code: number,
): ContractErrorName | null {
  return NAME_BY_CODE.get(code) ?? null;
}

export function messageForContractError(name: ContractErrorName): string {
  return CONTRACT_ERRORS[name].message;
}

/** A failure the contract named, surfaced with its plain message. */
export class ContractError extends Error {
  readonly contractErrorName: ContractErrorName;
  readonly code: number;

  constructor(name: ContractErrorName) {
    super(messageForContractError(name));
    this.name = "ContractError";
    this.contractErrorName = name;
    this.code = CONTRACT_ERRORS[name].code;
  }
}

/** The contract ID is not configured; no contract call was made. */
export class ContractNotDeployedError extends Error {
  constructor() {
    super(
      "The CheckersGame contract is not deployed yet, so contract actions are disabled.",
    );
    this.name = "ContractNotDeployedError";
  }
}

/** Client-side validation failed before any transaction was built. */
export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ValidationError";
  }
}

/** The RPC endpoint could not be reached or returned a failure. */
export class RpcError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RpcError";
  }
}

/**
 * Extract a contract error from an RPC simulation or submission
 * failure string. Soroban reports contract errors as
 * `Error(Contract, #<code>)` inside the diagnostic text.
 */
export function parseContractError(text: string): ContractError | null {
  const match = /Error\(Contract,\s*#(\d+)\)/.exec(text);
  if (!match?.[1]) return null;
  const name = contractErrorNameForCode(Number(match[1]));
  return name ? new ContractError(name) : null;
}
