import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { WalletButton } from "@/components/WalletButton";
import { WalletProvider } from "@/components/WalletProvider";
import { loadConfig } from "@/lib/config";
import {
  connectWallet,
  fetchUsdcBalanceStroops,
  signWithFreighter,
  type FreighterApi,
} from "@/lib/wallet";

const ADDRESS =
  "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";
const TESTNET = "Test SDF Network ; September 2015";
const MAINNET = "Public Global Stellar Network ; September 2015";

function mockApi(over: Partial<FreighterApi> = {}): FreighterApi {
  return {
    isConnected: vi.fn(async () => ({ isConnected: true })),
    requestAccess: vi.fn(async () => ({ address: ADDRESS })),
    getAddress: vi.fn(async () => ({ address: ADDRESS })),
    getNetworkDetails: vi.fn(async () => ({
      network: "TESTNET",
      networkPassphrase: TESTNET,
    })),
    signTransaction: vi.fn(async () => ({
      signedTxXdr: "signed-xdr",
      signerAddress: ADDRESS,
    })),
    ...over,
  };
}

describe("connectWallet", () => {
  it("connects on the right network", async () => {
    const state = await connectWallet(mockApi(), TESTNET, "Stellar testnet");
    expect(state.status).toBe("connected");
    expect(state.address).toBe(ADDRESS);
  });

  it("reports not-installed with the Freighter-only message", async () => {
    const api = mockApi({
      isConnected: vi.fn(async () => ({ isConnected: false })),
    });
    const state = await connectWallet(api, TESTNET, "Stellar testnet");
    expect(state.status).toBe("not-installed");
    expect(state.message).toMatch(/no other wallet is supported/);
  });

  it("blocks on network mismatch and names the network to switch to", async () => {
    const api = mockApi({
      getNetworkDetails: vi.fn(async () => ({
        network: "PUBLIC",
        networkPassphrase: MAINNET,
      })),
    });
    const state = await connectWallet(api, TESTNET, "Stellar testnet");
    expect(state.status).toBe("wrong-network");
    expect(state.message).toMatch(/Switch Freighter to Stellar testnet/);
    expect(state.message).toMatch(/blocked/);
  });

  it("declined access is plain, not an error dump", async () => {
    const api = mockApi({
      requestAccess: vi.fn(async () => ({
        address: "",
        error: { message: "User declined access" },
      })),
    });
    const state = await connectWallet(api, TESTNET, "Stellar testnet");
    expect(state.status).toBe("error");
    expect(state.message).toMatch(/declined to connect/);
  });
});

describe("signWithFreighter", () => {
  it("signs on the configured network", async () => {
    const api = mockApi();
    await expect(
      signWithFreighter(api, "unsigned", TESTNET, ADDRESS),
    ).resolves.toBe("signed-xdr");
    expect(api.signTransaction).toHaveBeenCalledWith("unsigned", {
      networkPassphrase: TESTNET,
      address: ADDRESS,
    });
  });

  it("declined signature says nothing was sent", async () => {
    const api = mockApi({
      signTransaction: vi.fn(async () => ({
        signedTxXdr: "",
        signerAddress: "",
        error: { message: "User declined to sign" },
      })),
    });
    await expect(
      signWithFreighter(api, "unsigned", TESTNET, ADDRESS),
    ).rejects.toThrow(/declined to sign — nothing was sent/);
  });
});

describe("fetchUsdcBalanceStroops", () => {
  it("parses the USDC balance from Horizon", async () => {
    const fetchFn = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        balances: [
          { asset_type: "native", balance: "100.0000000" },
          {
            asset_type: "credit_alphanum4",
            asset_code: "USDC",
            asset_issuer:
              "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
            balance: "12.5000000",
          },
        ],
      }),
    })) as unknown as typeof fetch;
    await expect(
      fetchUsdcBalanceStroops(ADDRESS, TESTNET, fetchFn),
    ).resolves.toBe(125_000_000n);
  });

  it("returns 0 with no trustline and null when unreadable", async () => {
    const empty = vi.fn(async () => ({
      ok: true,
      json: async () => ({ balances: [] }),
    })) as unknown as typeof fetch;
    await expect(
      fetchUsdcBalanceStroops(ADDRESS, TESTNET, empty),
    ).resolves.toBe(0n);
    const down = vi.fn(async () => {
      throw new Error("offline");
    }) as unknown as typeof fetch;
    await expect(
      fetchUsdcBalanceStroops(ADDRESS, TESTNET, down),
    ).resolves.toBeNull();
  });
});

describe("WalletButton", () => {
  it("connects and shows address, balance; disconnect clears", async () => {
    const user = userEvent.setup();
    render(
      <WalletProvider
        config={loadConfig({})}
        api={mockApi()}
        fetchBalance={async () => 125_000_000n}
      >
        <WalletButton />
      </WalletProvider>,
    );
    await user.click(screen.getByRole("button", { name: "Connect Freighter" }));
    expect(await screen.findByText(/12\.5 USDC/)).toBeInTheDocument();
    expect(screen.getByTitle(ADDRESS)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Disconnect" }));
    expect(
      screen.getByRole("button", { name: "Connect Freighter" }),
    ).toBeInTheDocument();
  });

  it("shows the install link when Freighter is missing", async () => {
    const user = userEvent.setup();
    const api = mockApi({
      isConnected: vi.fn(async () => ({ isConnected: false })),
    });
    render(
      <WalletProvider config={loadConfig({})} api={api}>
        <WalletButton />
      </WalletProvider>,
    );
    await user.click(screen.getByRole("button", { name: "Connect Freighter" }));
    const link = await screen.findByRole("link", { name: "Install Freighter" });
    expect(link).toHaveAttribute("href", "https://www.freighter.app/");
  });
});
