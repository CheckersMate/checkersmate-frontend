// Network and deployment configuration. The contract ID, stake
// limits, and mainnet RPC URL come from NEXT_PUBLIC_* environment
// variables, never from source constants. A missing contract ID
// means the app shows "contract not deployed yet" and disables
// every contract action; it never guesses an address.

import {
  MAINNET_PASSPHRASE,
  TESTNET_PASSPHRASE,
  TESTNET_RPC_URL,
  usdcToStroops,
  type SdkConfig,
} from "@checkersmate/sdk";

export type NetworkName = "testnet" | "mainnet";

export interface AppConfig {
  network: NetworkName;
  networkLabel: string;
  networkPassphrase: string;
  rpcUrl: string | null;
  contractId: string | null;
  minStake: bigint | null;
  maxStake: bigint | null;
  backendApiUrl: string | null;
  /** Optional wake-endpoint override; derived from the backend
   *  host when unset (see lib/backend.ts). */
  backendWakeUrl: string | null;
  usdcContractId: string;
  /** Why contract actions are disabled, or null when they work. */
  contractDisabledReason: string | null;
}

const USDC_CONTRACT: Record<NetworkName, string> = {
  testnet: "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA",
  mainnet: "CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75",
};

function envValue(value: string | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

function stakeValue(value: string | undefined): bigint | null {
  const text = envValue(value);
  if (text === null) return null;
  try {
    return usdcToStroops(text);
  } catch {
    return null;
  }
}

export function loadConfig(
  env: Record<string, string | undefined> = {
    NEXT_PUBLIC_STELLAR_NETWORK: process.env.NEXT_PUBLIC_STELLAR_NETWORK,
    NEXT_PUBLIC_CONTRACT_ID: process.env.NEXT_PUBLIC_CONTRACT_ID,
    NEXT_PUBLIC_MIN_STAKE_USDC: process.env.NEXT_PUBLIC_MIN_STAKE_USDC,
    NEXT_PUBLIC_MAX_STAKE_USDC: process.env.NEXT_PUBLIC_MAX_STAKE_USDC,
    NEXT_PUBLIC_STELLAR_RPC_URL: process.env.NEXT_PUBLIC_STELLAR_RPC_URL,
    NEXT_PUBLIC_BACKEND_API_URL: process.env.NEXT_PUBLIC_BACKEND_API_URL,
    NEXT_PUBLIC_BACKEND_WAKE_URL: process.env.NEXT_PUBLIC_BACKEND_WAKE_URL,
  },
): AppConfig {
  const network: NetworkName =
    envValue(env.NEXT_PUBLIC_STELLAR_NETWORK) === "mainnet"
      ? "mainnet"
      : "testnet";
  const contractId = envValue(env.NEXT_PUBLIC_CONTRACT_ID);
  const configuredRpc = envValue(env.NEXT_PUBLIC_STELLAR_RPC_URL);
  // Testnet uses the SDF public endpoint unless overridden.
  // Mainnet has no SDF-run public Soroban RPC: without a
  // configured provider URL, mainnet contract calls are refused.
  const rpcUrl =
    network === "testnet" ? (configuredRpc ?? TESTNET_RPC_URL) : configuredRpc;

  let contractDisabledReason: string | null = null;
  if (contractId === null) {
    contractDisabledReason =
      "The CheckersGame contract is not deployed yet, so contract actions are disabled.";
  } else if (rpcUrl === null) {
    contractDisabledReason =
      "No mainnet Soroban RPC URL is configured, so contract actions are disabled.";
  }

  return {
    network,
    networkLabel: network === "testnet" ? "Stellar testnet" : "Stellar mainnet",
    networkPassphrase:
      network === "testnet" ? TESTNET_PASSPHRASE : MAINNET_PASSPHRASE,
    rpcUrl,
    contractId,
    minStake: stakeValue(env.NEXT_PUBLIC_MIN_STAKE_USDC),
    maxStake: stakeValue(env.NEXT_PUBLIC_MAX_STAKE_USDC),
    backendApiUrl: envValue(env.NEXT_PUBLIC_BACKEND_API_URL),
    backendWakeUrl: envValue(env.NEXT_PUBLIC_BACKEND_WAKE_URL),
    usdcContractId: USDC_CONTRACT[network],
    contractDisabledReason,
  };
}

export function sdkConfig(config: AppConfig): SdkConfig {
  return {
    contractId: config.contractId,
    rpcUrl: config.rpcUrl ?? TESTNET_RPC_URL,
    networkPassphrase: config.networkPassphrase,
    minStake: config.minStake,
    maxStake: config.maxStake,
  };
}
