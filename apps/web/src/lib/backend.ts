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

export interface BackendClientOptions {
  /**
   * Wake endpoint for a sleeping free-tier backend. Undefined
   * or null derives it from the backend host (SnapDeploy
   * containers only) — null is what config passes when
   * NEXT_PUBLIC_BACKEND_WAKE_URL is unset, so it must not
   * disable waking. A non-empty string overrides the
   * derivation; an empty string disables wake-and-retry
   * entirely.
   */
  wakeUrl?: string | null;
  /** Total time to wait for the backend to wake. Default 120s. */
  wakeTimeoutMs?: number;
  /** First health-poll delay; doubles up to 10s. Default 2s. */
  wakePollMs?: number;
  /** Injectable delay, for tests. */
  sleepFn?: (ms: number) => Promise<void>;
}

/**
 * The backend runs on a free tier that sleeps after ~15 minutes
 * idle. A sleeping SnapDeploy container answers API fetches with
 * a 503 "Container is Sleeping" HTML page, and the fetch itself
 * does not wake it — only a POST to SnapDeploy's wake endpoint
 * does (the sleeping page's own script does exactly that). That
 * sleeping response carries no Access-Control-Allow-Origin
 * header, so cross-origin the browser fetch rejects with a
 * TypeError instead of resolving with the 503 — a rejection
 * against a wakeable host is therefore also treated as
 * "sleeping" (verified live 2026-12-18).
 * Derive that endpoint from the container host:
 *   checkersmate-backend-2604d.containers.snapdeploy.app
 *     -> https://snapdeploy.dev/api/public/wake/checkersmate-backend-2604d
 * Any other host (local dev, a future paid host) returns null
 * and requests behave exactly as before. NEXT_PUBLIC_BACKEND_WAKE_URL
 * overrides the derivation when set.
 */
export function deriveWakeUrl(baseUrl: string | null): string | null {
  if (baseUrl === null) return null;
  let host: string;
  try {
    host = new URL(baseUrl).hostname;
  } catch {
    return null;
  }
  const match = /^([a-z0-9-]+)\.containers\.snapdeploy\.app$/i.exec(host);
  return match
    ? `https://snapdeploy.dev/api/public/wake/${match[1]}`
    : null;
}

// One in-flight wake per endpoint, shared across client
// instances: pages each build their own BackendClient, and a
// page load fires several requests at once — they must not each
// POST the wake endpoint and poll health separately.
const wakesInFlight = new Map<string, Promise<void>>();

export class BackendClient {
  private readonly baseUrl: string | null;
  private readonly fetchFn: typeof fetch;
  private readonly wakeUrl: string | null;
  private readonly wakeTimeoutMs: number;
  private readonly wakePollMs: number;
  private readonly sleepFn: (ms: number) => Promise<void>;

  /**
   * Called with true while a wake is in progress and false when
   * it settles, so the UI can say "waking up" instead of looking
   * hung. Assignable after construction; one listener per client.
   */
  onWakingChange: ((waking: boolean) => void) | null = null;

  // The default wraps the global fetch in an arrow: browsers
  // throw "Illegal invocation" when fetch runs with a receiver
  // that is not the window, and request() calls this.fetchFn(...)
  // with the client as receiver. Storing bare `fetch` here made
  // every backend call fail in a real browser while unit tests
  // with an injected mock stayed green.
  constructor(
    baseUrl: string | null,
    fetchFn: typeof fetch = (input, init) => fetch(input, init),
    options: BackendClientOptions = {},
  ) {
    this.baseUrl = baseUrl?.replace(/\/$/, "") ?? null;
    this.fetchFn = fetchFn;
    // Null means "not configured" (config.backendWakeUrl is
    // null when the env var is unset), so derive like
    // undefined; only an explicit empty string disables.
    this.wakeUrl =
      options.wakeUrl == null
        ? deriveWakeUrl(this.baseUrl)
        : options.wakeUrl.trim() === ""
          ? null
          : options.wakeUrl;
    this.wakeTimeoutMs = options.wakeTimeoutMs ?? 120_000;
    this.wakePollMs = options.wakePollMs ?? 2_000;
    this.sleepFn =
      options.sleepFn ??
      ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  }

  get isConfigured(): boolean {
    return this.baseUrl !== null;
  }

  private async attempt<T>(
    path: string,
    init?: { method?: string; body?: unknown },
  ): Promise<{ response: Response; body: (T & { error?: string; message?: string }) | null }> {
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
    return { response, body };
  }

  /**
   * POST the wake endpoint once, then poll /health until the
   * backend answers or the timeout runs out. Concurrent callers
   * share the same in-flight wake.
   */
  private wake(): Promise<void> {
    const wakeUrl = this.wakeUrl;
    if (wakeUrl === null || this.baseUrl === null) {
      return Promise.resolve();
    }
    const existing = wakesInFlight.get(wakeUrl);
    if (existing) return existing;
    const baseUrl = this.baseUrl;
    const waking = (async () => {
      // A failed wake POST is not fatal by itself: health
      // polling is the source of truth for "awake".
      await this.fetchFn(wakeUrl, { method: "POST" }).catch(() => null);
      const deadline = Date.now() + this.wakeTimeoutMs;
      let delay = this.wakePollMs;
      for (;;) {
        const healthy = await this.fetchFn(`${baseUrl}/health`, {
          method: "GET",
        })
          .then((response) => response.ok)
          .catch(() => false);
        if (healthy) return;
        if (Date.now() + delay > deadline) {
          throw new BackendError(
            "backend_waking_timeout",
            "The CheckersMate backend is still waking up — give it a moment and try again.",
          );
        }
        await this.sleepFn(delay);
        delay = Math.min(delay * 2, 10_000);
      }
    })();
    wakesInFlight.set(wakeUrl, waking);
    const clear = () => {
      if (wakesInFlight.get(wakeUrl) === waking) {
        wakesInFlight.delete(wakeUrl);
      }
    };
    waking.then(clear, clear);
    return waking;
  }

  private async wakeAndRetry<T>(
    path: string,
    init?: { method?: string; body?: unknown },
  ): Promise<{ response: Response; body: (T & { error?: string; message?: string }) | null }> {
    this.onWakingChange?.(true);
    try {
      await this.wake();
    } finally {
      this.onWakingChange?.(false);
    }
    return this.attempt<T>(path, init);
  }

  private async request<T>(
    path: string,
    init?: { method?: string; body?: unknown },
  ): Promise<T> {
    if (this.baseUrl === null) throw new BackendNotConfiguredError();
    let result: {
      response: Response;
      body: (T & { error?: string; message?: string }) | null;
    };
    try {
      result = await this.attempt<T>(path, init);
    } catch (error) {
      // The sleeping container's 503 has no CORS header, so the
      // browser rejects the fetch instead of resolving with it.
      // Against a wakeable host that rejection means "sleeping":
      // wake and retry once. A genuine network failure takes the
      // same path and ends in the waking-timeout error. Hosts
      // with no wake endpoint propagate the rejection unchanged.
      if (
        error instanceof BackendError &&
        error.code === "backend_unreachable" &&
        this.wakeUrl !== null
      ) {
        result = await this.wakeAndRetry<T>(path, init);
      } else {
        throw error;
      }
    }
    let { response, body } = result;
    // 503 with no JSON body is the sleeping container, not the
    // API. Wake it and retry the original request once — safe
    // even for POSTs, because a sleeping container never saw
    // the first attempt. A 503 from the API itself carries a
    // JSON error body and is not retried.
    if (response.status === 503 && body === null && this.wakeUrl !== null) {
      ({ response, body } = await this.wakeAndRetry<T>(path, init));
    }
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
