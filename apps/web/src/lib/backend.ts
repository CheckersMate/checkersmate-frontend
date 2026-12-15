// Typed client for the CheckersMate backend API (app system
// prompt Section 10). The backend is a read index plus the free
// bot opponent; it never submits a transaction. When no backend
// URL is configured, or the backend is unreachable, pages show
// that plainly instead of stale data dressed as live.

import type { Variant } from "@checkersmate/sdk";

export class BackendError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = "BackendError";
    this.code = code;
  }
}

export class BackendNotConfiguredError extends BackendError {
  constructor() {
    super(
      "backend_not_configured",
      "The CheckersMate backend is not configured yet, so listings are unavailable.",
    );
    this.name = "BackendNotConfiguredError";
  }
}

export interface HealthStatus {
  latestLedger: number;
  lag: number;
  gap: string | null;
}

export interface OpenChallenge {
  matchId: string;
  creator: string;
  opponent: string | null;
  variant: Variant;
  stakeStroops: string;
  secondsPerMove: number;
  creatorRating: number;
  createdLedger: number;
}

export interface IndexedMove {
  player: string;
  path: number[];
  ledger: number;
}

export interface MatchDetail {
  matchId: string;
  creator: string;
  opponent: string | null;
  variant: Variant;
  stakeStroops: string;
  secondsPerMove: number;
  status: "Open" | "Active" | "Finished" | "Cancelled";
  winner: string | null;
  finishReason: string | null;
  board: number[];
  moves: IndexedMove[];
  ratingChanges: Record<string, number> | null;
}

export interface PlayerProfile {
  address: string;
  rating: number;
  wins: number;
  losses: number;
  draws: number;
  matchesPlayed: number;
}

export interface HistoryEntry {
  matchId: string;
  variant: Variant;
  opponent: string | null;
  stakeStroops: string;
  status: string;
  result: "win" | "loss" | "draw" | "open" | "active" | "cancelled";
  ratingChange: number | null;
  createdLedger: number;
}

export interface LeaderboardEntry {
  address: string;
  rating: number;
  matchesPlayed: number;
}

export type BotBand = 1000 | 1200 | 1400 | 1600 | 1800;

export const BOT_BANDS: Array<{ band: BotBand; label: string }> = [
  { band: 1000, label: "1000 — Beginner" },
  { band: 1200, label: "1200 — Casual" },
  { band: 1400, label: "1400 — Club" },
  { band: 1600, label: "1600 — Strong" },
  { band: 1800, label: "1800 — Master" },
];

export interface BotSession {
  id: string;
  variant: Variant;
  band: BotBand;
  board: number[];
  turn: "light" | "dark";
  status: "active" | "finished";
  winner: "light" | "dark" | null;
  lastBotMove: number[] | null;
}

export interface OpenChallengesQuery {
  variant?: Variant;
  minStakeStroops?: bigint;
  maxStakeStroops?: bigint;
  sort?: "newest" | "stake" | "creator_rating";
}

export class BackendClient {
  private readonly baseUrl: string | null;
  private readonly fetchFn: typeof fetch;

  // The default wraps the global fetch in an arrow: browsers
  // throw "Illegal invocation" when fetch runs with a receiver
  // that is not the window, and request() calls this.fetchFn(...)
  // with the client as receiver. Storing bare `fetch` here made
  // every backend call fail in a real browser while unit tests
  // with an injected mock stayed green.
  constructor(
    baseUrl: string | null,
    fetchFn: typeof fetch = (input, init) => fetch(input, init),
  ) {
    this.baseUrl = baseUrl?.replace(/\/$/, "") ?? null;
    this.fetchFn = fetchFn;
  }

  get isConfigured(): boolean {
    return this.baseUrl !== null;
  }

  private async request<T>(
    path: string,
    init?: { method?: string; body?: unknown },
  ): Promise<T> {
    if (this.baseUrl === null) throw new BackendNotConfiguredError();
    let response: Response;
    try {
      const requestInit: RequestInit = {
        method: init?.method ?? "GET",
      };
      if (init?.body !== undefined) {
        requestInit.headers = { "content-type": "application/json" };
        requestInit.body = JSON.stringify(init.body);
      }
      response = await this.fetchFn(`${this.baseUrl}${path}`, requestInit);
    } catch {
      throw new BackendError(
        "backend_unreachable",
        "The CheckersMate backend is not responding — listings may be out of date.",
      );
    }
    const body = (await response.json().catch(() => null)) as
      | (T & { error?: string; message?: string })
      | null;
    if (!response.ok) {
      throw new BackendError(
        body?.error ?? "backend_error",
        body?.message ??
          `The backend returned an error (${response.status}).`,
      );
    }
    if (body === null) {
      throw new BackendError(
        "backend_error",
        "The backend returned an unreadable response.",
      );
    }
    return body;
  }

  health(): Promise<HealthStatus> {
    return this.request<HealthStatus>("/health");
  }

  async openChallenges(
    query: OpenChallengesQuery = {},
  ): Promise<OpenChallenge[]> {
    const params = new URLSearchParams();
    if (query.variant) params.set("variant", query.variant);
    if (query.minStakeStroops !== undefined) {
      params.set("min_stake", query.minStakeStroops.toString());
    }
    if (query.maxStakeStroops !== undefined) {
      params.set("max_stake", query.maxStakeStroops.toString());
    }
    if (query.sort) params.set("sort", query.sort);
    const suffix = params.size > 0 ? `?${params.toString()}` : "";
    const body = await this.request<{ challenges: OpenChallenge[] }>(
      `/matches/open${suffix}`,
    );
    return body.challenges;
  }

  matchDetail(matchId: string): Promise<MatchDetail> {
    return this.request<MatchDetail>(`/matches/${matchId}`);
  }

  player(address: string): Promise<PlayerProfile> {
    return this.request<PlayerProfile>(`/players/${address}`);
  }

  async playerMatches(address: string): Promise<HistoryEntry[]> {
    const body = await this.request<{ matches: HistoryEntry[] }>(
      `/players/${address}/matches`,
    );
    return body.matches;
  }

  async leaderboard(limit = 50): Promise<LeaderboardEntry[]> {
    const body = await this.request<{ players: LeaderboardEntry[] }>(
      `/leaderboard?limit=${limit}`,
    );
    return body.players;
  }

  createBotGame(variant: Variant, band: BotBand): Promise<BotSession> {
    return this.request<BotSession>("/bot-games", {
      method: "POST",
      body: { variant, band },
    });
  }

  botGame(id: string): Promise<BotSession> {
    return this.request<BotSession>(`/bot-games/${id}`);
  }

  botMove(id: string, path: number[]): Promise<BotSession> {
    return this.request<BotSession>(`/bot-games/${id}/move`, {
      method: "POST",
      body: { path },
    });
  }
}
