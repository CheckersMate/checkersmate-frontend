// Freighter wrapper — the only wallet. All Freighter calls run in
// client components through this module; nothing else imports
// @stellar/freighter-api.

import {
  getAddress,
  getNetworkDetails,
  isConnected,
  requestAccess,
  signTransaction,
} from "@stellar/freighter-api";

export const FREIGHTER_INSTALL_URL = "https://www.freighter.app/";

export interface FreighterError {
  message: string;
}

export interface FreighterApi {
  isConnected: () => Promise<{
    isConnected: boolean;
    error?: FreighterError;
  }>;
  requestAccess: () => Promise<{
    address: string;
    error?: FreighterError;
  }>;
  getAddress: () => Promise<{ address: string; error?: FreighterError }>;
  getNetworkDetails: () => Promise<{
    network: string;
    networkPassphrase: string;
    error?: FreighterError;
  }>;
  signTransaction: (
    transactionXdr: string,
    opts?: { networkPassphrase?: string; address?: string },
  ) => Promise<{
    signedTxXdr: string;
    signerAddress: string;
    error?: FreighterError;
  }>;
}

export const freighterApi: FreighterApi = {
  isConnected,
  requestAccess,
  getAddress,
  getNetworkDetails,
  signTransaction,
};

export type WalletStatus =
  | "disconnected"
  | "connecting"
  | "connected"
  | "not-installed"
  | "wrong-network"
  | "error";

export interface WalletState {
  status: WalletStatus;
  address: string | null;
  walletNetworkPassphrase: string | null;
  message: string | null;
}

export const DISCONNECTED: WalletState = {
  status: "disconnected",
  address: null,
  walletNetworkPassphrase: null,
  message: null,
};

export function isDeclined(message: string): boolean {
  return /declin|reject|denied|cancel/i.test(message);
}

/**
 * Connect flow: install check, access request, address, network
 * check against the app's configured network. A mismatch blocks
 * contract actions and names the network to switch to.
 */
export async function connectWallet(
  api: FreighterApi,
  expectedPassphrase: string,
  expectedNetworkLabel: string,
): Promise<WalletState> {
  const installed = await api.isConnected();
  if (installed.error || !installed.isConnected) {
    return {
      status: "not-installed",
      address: null,
      walletNetworkPassphrase: null,
      message:
        "Freighter is not installed. CheckersMate supports Freighter only — no other wallet is supported yet.",
    };
  }
  const access = await api.requestAccess();
  if (access.error || !access.address) {
    const message = access.error?.message ?? "Access was not granted.";
    return {
      status: "error",
      address: null,
      walletNetworkPassphrase: null,
      message: isDeclined(message)
        ? "You declined to connect — nothing was shared."
        : `Could not connect Freighter: ${message}`,
    };
  }
  const addressResult = await api.getAddress();
  const address = addressResult.address || access.address;
  const network = await api.getNetworkDetails();
  if (network.error) {
    return {
      status: "error",
      address,
      walletNetworkPassphrase: null,
      message: `Could not read the Freighter network: ${network.error.message}`,
    };
  }
  if (network.networkPassphrase !== expectedPassphrase) {
    return {
      status: "wrong-network",
      address,
      walletNetworkPassphrase: network.networkPassphrase,
      message: `Freighter is on ${network.network}. Switch Freighter to ${expectedNetworkLabel} to play — contract actions are blocked on the wrong network.`,
    };
  }
  return {
    status: "connected",
    address,
    walletNetworkPassphrase: network.networkPassphrase,
    message: null,
  };
}

/**
 * Sign with Freighter on the configured network only. A user
 * rejection becomes "you declined to sign — nothing was sent",
 * never a raw error.
 */
export async function signWithFreighter(
  api: FreighterApi,
  unsignedXdr: string,
  networkPassphrase: string,
  address: string,
): Promise<string> {
  const result = await api.signTransaction(unsignedXdr, {
    networkPassphrase,
    address,
  });
  if (result.error || !result.signedTxXdr) {
    const message = result.error?.message ?? "Signing failed.";
    if (isDeclined(message)) {
      throw new Error("You declined to sign — nothing was sent.");
    }
    throw new Error(`Freighter could not sign: ${message}`);
  }
  return result.signedTxXdr;
}

const USDC_ISSUER: Record<string, string> = {
  "Test SDF Network ; September 2015":
    "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
  "Public Global Stellar Network ; September 2015":
    "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN",
};

const HORIZON_URL: Record<string, string> = {
  "Test SDF Network ; September 2015": "https://horizon-testnet.stellar.org",
  "Public Global Stellar Network ; September 2015":
    "https://horizon.stellar.org",
};

interface HorizonBalance {
  asset_type: string;
  asset_code?: string;
  asset_issuer?: string;
  balance: string;
}

/** USDC balance in stroops from Horizon, or null when unreadable. */
export async function fetchUsdcBalanceStroops(
  address: string,
  networkPassphrase: string,
  // Arrow wrapper, not bare fetch: browsers reject fetch calls
  // whose receiver is not the window ("Illegal invocation").
  fetchFn: typeof fetch = (input, init) => fetch(input, init),
): Promise<bigint | null> {
  const horizon = HORIZON_URL[networkPassphrase];
  const issuer = USDC_ISSUER[networkPassphrase];
  if (!horizon || !issuer) return null;
  try {
    const response = await fetchFn(`${horizon}/accounts/${address}`);
    if (!response.ok) return null;
    const body = (await response.json()) as {
      balances?: HorizonBalance[];
    };
    const usdc = body.balances?.find(
      (b) => b.asset_code === "USDC" && b.asset_issuer === issuer,
    );
    if (!usdc) return 0n;
    const [whole = "0", fraction = ""] = usdc.balance.split(".");
    return (
      BigInt(whole) * 10_000_000n +
      BigInt(fraction.padEnd(7, "0").slice(0, 7) || "0")
    );
  } catch {
    return null;
  }
}
