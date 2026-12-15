"use client";

import {
  CheckersMateClient,
  bracketFor,
  formatUsdc,
} from "@checkersmate/sdk";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { loadConfig, sdkConfig, type AppConfig } from "@/lib/config";
import {
  DISCONNECTED,
  connectWallet,
  fetchUsdcBalanceStroops,
  freighterApi,
  signWithFreighter,
  type FreighterApi,
  type WalletState,
} from "@/lib/wallet";

export interface WalletContextValue {
  config: AppConfig;
  wallet: WalletState;
  usdcBalance: bigint | null;
  rating: number | null;
  connect: () => Promise<void>;
  disconnect: () => void;
  /** Sign an unsigned XDR; only callable when connected. */
  sign: (unsignedXdr: string) => Promise<string>;
  client: CheckersMateClient;
}

const WalletContext = createContext<WalletContextValue | null>(null);

export function useWallet(): WalletContextValue {
  const value = useContext(WalletContext);
  if (!value) throw new Error("useWallet needs WalletProvider");
  return value;
}

export interface WalletProviderProps {
  children: ReactNode;
  config?: AppConfig;
  api?: FreighterApi;
  client?: CheckersMateClient;
  fetchBalance?: (
    address: string,
    networkPassphrase: string,
  ) => Promise<bigint | null>;
}

export function WalletProvider({
  children,
  config: configProp,
  api = freighterApi,
  client: clientProp,
  fetchBalance = fetchUsdcBalanceStroops,
}: WalletProviderProps) {
  const config = useMemo(() => configProp ?? loadConfig(), [configProp]);
  const client = useMemo(
    () => clientProp ?? new CheckersMateClient(sdkConfig(config)),
    [clientProp, config],
  );
  const [wallet, setWallet] = useState<WalletState>(DISCONNECTED);
  const [usdcBalance, setUsdcBalance] = useState<bigint | null>(null);
  const [rating, setRating] = useState<number | null>(null);
  const walletRef = useRef(wallet);
  walletRef.current = wallet;

  // Effects only run after hydration, so this stamp tells tests
  // (and anything else watching) that clicks will land on live
  // handlers rather than server-rendered markup.
  useEffect(() => {
    document.documentElement.dataset.hydrated = "true";
  }, []);

  const connect = useCallback(async () => {
    setWallet((prev) => ({ ...prev, status: "connecting", message: null }));
    const state = await connectWallet(
      api,
      config.networkPassphrase,
      config.networkLabel,
    );
    setWallet(state);
    if (state.address && state.status === "connected") {
      const [balance, playerRating] = await Promise.all([
        fetchBalance(state.address, config.networkPassphrase),
        client.isDeployed
          ? client.getRating(state.address).catch(() => null)
          : Promise.resolve(null),
      ]);
      setUsdcBalance(balance);
      setRating(playerRating);
    } else {
      setUsdcBalance(null);
      setRating(null);
    }
  }, [api, client, config, fetchBalance]);

  const disconnect = useCallback(() => {
    setWallet(DISCONNECTED);
    setUsdcBalance(null);
    setRating(null);
  }, []);

  const sign = useCallback(
    async (unsignedXdr: string): Promise<string> => {
      const current = walletRef.current;
      if (current.status !== "connected" || !current.address) {
        throw new Error(
          current.message ??
            "Connect Freighter on the right network before signing.",
        );
      }
      return signWithFreighter(
        api,
        unsignedXdr,
        config.networkPassphrase,
        current.address,
      );
    },
    [api, config],
  );

  const value: WalletContextValue = {
    config,
    wallet,
    usdcBalance,
    rating,
    connect,
    disconnect,
    sign,
    client,
  };
  return (
    <WalletContext.Provider value={value}>{children}</WalletContext.Provider>
  );
}

export function walletSummary(
  wallet: WalletState,
  usdcBalance: bigint | null,
  rating: number | null,
): string | null {
  if (!wallet.address) return null;
  const parts: string[] = [];
  if (usdcBalance !== null) parts.push(formatUsdc(usdcBalance));
  if (rating !== null) {
    parts.push(`rating ${rating} (${bracketFor(rating).label})`);
  }
  return parts.length > 0 ? parts.join(" · ") : null;
}
