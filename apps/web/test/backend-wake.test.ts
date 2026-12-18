import { describe, expect, it, vi } from "vitest";
import { BackendClient, BackendError, deriveWakeUrl } from "@/lib/backend";

const BACKEND = "https://checkersmate-backend-2604d.containers.snapdeploy.app";
const WAKE = "https://snapdeploy.dev/api/public/wake/checkersmate-backend-2604d";

function jsonResponse(status: number, body: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(body),
  } as Response;
}

function sleepingResponse(): Response {
  return {
    ok: false,
    status: 503,
    json: () => Promise.reject(new Error("not json")),
  } as Response;
}

const noSleep = () => Promise.resolve();

describe("deriveWakeUrl", () => {
  it("derives the wake endpoint from a SnapDeploy container host", () => {
    expect(deriveWakeUrl(BACKEND)).toBe(WAKE);
  });

  it("returns null for other hosts and unconfigured backends", () => {
    expect(deriveWakeUrl("http://localhost:3000")).toBeNull();
    expect(deriveWakeUrl("https://api.example.com")).toBeNull();
    expect(deriveWakeUrl(null)).toBeNull();
    expect(deriveWakeUrl("not a url")).toBeNull();
  });
});

describe("wake-and-retry", () => {
  it("wakes on a sleeping 503, polls health, then retries once", async () => {
    const calls: string[] = [];
    let openCalls = 0;
    let healthCalls = 0;
    const fetchFn = vi.fn((input: string | URL | Request) => {
      const url = String(input);
      calls.push(url);
      if (url === WAKE) return Promise.resolve(jsonResponse(200, {}));
      if (url === `${BACKEND}/health`) {
        healthCalls += 1;
        return Promise.resolve(
          healthCalls < 2
            ? sleepingResponse()
            : jsonResponse(200, { latestLedger: 1, lag: 0, gap: null }),
        );
      }
      openCalls += 1;
      return Promise.resolve(
        openCalls === 1
          ? sleepingResponse()
          : jsonResponse(200, { challenges: [] }),
      );
    }) as unknown as typeof fetch;
    const client = new BackendClient(BACKEND, fetchFn, {
      sleepFn: noSleep,
      wakePollMs: 1,
    });
    const wakingStates: boolean[] = [];
    client.onWakingChange = (waking) => wakingStates.push(waking);

    await expect(client.openChallenges()).resolves.toEqual([]);
    expect(calls.filter((url) => url === WAKE)).toHaveLength(1);
    expect(openCalls).toBe(2);
    expect(wakingStates).toEqual([true, false]);
  });

  it("dedupes concurrent wakes into one wake POST", async () => {
    let wakeCalls = 0;
    let awake = false;
    const fetchFn = vi.fn((input: string | URL | Request) => {
      const url = String(input);
      if (url === WAKE) {
        wakeCalls += 1;
        awake = true;
        return Promise.resolve(jsonResponse(200, {}));
      }
      if (!awake) return Promise.resolve(sleepingResponse());
      if (url.endsWith("/health")) {
        return Promise.resolve(
          jsonResponse(200, { latestLedger: 1, lag: 0, gap: null }),
        );
      }
      return Promise.resolve(jsonResponse(200, { challenges: [] }));
    }) as unknown as typeof fetch;
    const client = new BackendClient(BACKEND, fetchFn, {
      sleepFn: noSleep,
      wakePollMs: 1,
    });

    const [list, health] = await Promise.all([
      client.openChallenges(),
      client.health(),
    ]);
    expect(list).toEqual([]);
    expect(health.latestLedger).toBe(1);
    expect(wakeCalls).toBe(1);
  });

  it("gives a clear error when the backend never wakes", async () => {
    const fetchFn = vi.fn((input: string | URL | Request) => {
      const url = String(input);
      if (url === WAKE) return Promise.resolve(jsonResponse(200, {}));
      return Promise.resolve(sleepingResponse());
    }) as unknown as typeof fetch;
    const client = new BackendClient(BACKEND, fetchFn, {
      sleepFn: noSleep,
      wakePollMs: 1,
      wakeTimeoutMs: 5,
    });

    const error = await client.openChallenges().catch((cause) => cause);
    expect(error).toBeInstanceOf(BackendError);
    expect((error as BackendError).code).toBe("backend_waking_timeout");
  });

  it("does not wake on a JSON 503 from the API itself", async () => {
    const fetchFn = vi.fn(() =>
      Promise.resolve(
        jsonResponse(503, { error: "indexer_down", message: "Indexer down." }),
      ),
    ) as unknown as typeof fetch;
    const client = new BackendClient(BACKEND, fetchFn, { sleepFn: noSleep });

    const error = await client.openChallenges().catch((cause) => cause);
    expect((error as BackendError).code).toBe("indexer_down");
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it("does not wake on non-503 errors", async () => {
    const fetchFn = vi.fn(() =>
      Promise.resolve(jsonResponse(500, { error: "boom", message: "Boom." })),
    ) as unknown as typeof fetch;
    const client = new BackendClient(BACKEND, fetchFn, { sleepFn: noSleep });

    const error = await client.openChallenges().catch((cause) => cause);
    expect((error as BackendError).code).toBe("boom");
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it("never wakes a non-SnapDeploy backend", async () => {
    const fetchFn = vi.fn(() =>
      Promise.resolve(sleepingResponse()),
    ) as unknown as typeof fetch;
    const client = new BackendClient("http://localhost:3000", fetchFn, {
      sleepFn: noSleep,
    });

    const error = await client.openChallenges().catch((cause) => cause);
    expect(error).toBeInstanceOf(BackendError);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it("honours an explicit wake URL override", async () => {
    const customWake = "https://example.com/wake";
    let awake = false;
    const fetchFn = vi.fn((input: string | URL | Request) => {
      const url = String(input);
      if (url === customWake) {
        awake = true;
        return Promise.resolve(jsonResponse(200, {}));
      }
      if (!awake) return Promise.resolve(sleepingResponse());
      if (url.endsWith("/health")) {
        return Promise.resolve(
          jsonResponse(200, { latestLedger: 1, lag: 0, gap: null }),
        );
      }
      return Promise.resolve(jsonResponse(200, { challenges: [] }));
    }) as unknown as typeof fetch;
    const client = new BackendClient("https://api.example.com", fetchFn, {
      wakeUrl: customWake,
      sleepFn: noSleep,
      wakePollMs: 1,
    });

    await expect(client.openChallenges()).resolves.toEqual([]);
  });

  // Live failure 2026-12-18: the sleeping 503 has no CORS
  // header, so the browser fetch rejects with a TypeError
  // instead of resolving — the wake must trigger on rejection.
  it("wakes when the fetch rejects, health rejects while asleep, then retries", async () => {
    const calls: string[] = [];
    let openCalls = 0;
    let healthCalls = 0;
    const fetchFn = vi.fn((input: string | URL | Request) => {
      const url = String(input);
      calls.push(url);
      if (url === WAKE) return Promise.resolve(jsonResponse(200, {}));
      if (url === `${BACKEND}/health`) {
        healthCalls += 1;
        return healthCalls < 3
          ? Promise.reject(new TypeError("Failed to fetch"))
          : Promise.resolve(
              jsonResponse(200, { latestLedger: 1, lag: 0, gap: null }),
            );
      }
      openCalls += 1;
      return openCalls === 1
        ? Promise.reject(new TypeError("Failed to fetch"))
        : Promise.resolve(jsonResponse(200, { challenges: [] }));
    }) as unknown as typeof fetch;
    const client = new BackendClient(BACKEND, fetchFn, {
      sleepFn: noSleep,
      wakePollMs: 1,
    });
    const wakingStates: boolean[] = [];
    client.onWakingChange = (waking) => wakingStates.push(waking);

    await expect(client.openChallenges()).resolves.toEqual([]);
    expect(calls.filter((url) => url === WAKE)).toHaveLength(1);
    expect(healthCalls).toBe(3);
    expect(openCalls).toBe(2);
    expect(wakingStates).toEqual([true, false]);
  });

  it("still polls health when the wake POST itself rejects", async () => {
    let awake = false;
    const fetchFn = vi.fn((input: string | URL | Request) => {
      const url = String(input);
      if (url === WAKE) {
        awake = true;
        return Promise.reject(new TypeError("Failed to fetch"));
      }
      if (!awake) return Promise.reject(new TypeError("Failed to fetch"));
      if (url.endsWith("/health")) {
        return Promise.resolve(
          jsonResponse(200, { latestLedger: 1, lag: 0, gap: null }),
        );
      }
      return Promise.resolve(jsonResponse(200, { challenges: [] }));
    }) as unknown as typeof fetch;
    const client = new BackendClient(BACKEND, fetchFn, {
      sleepFn: noSleep,
      wakePollMs: 1,
    });

    await expect(client.openChallenges()).resolves.toEqual([]);
  });

  it("does not wake on rejection from a non-SnapDeploy backend", async () => {
    const fetchFn = vi.fn(() =>
      Promise.reject(new TypeError("Failed to fetch")),
    ) as unknown as typeof fetch;
    const client = new BackendClient("http://localhost:3000", fetchFn, {
      sleepFn: noSleep,
    });

    const error = await client.openChallenges().catch((cause) => cause);
    expect(error).toBeInstanceOf(BackendError);
    expect((error as BackendError).code).toBe("backend_unreachable");
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  // Regression 2026-12-18: every call site passes
  // wakeUrl: config.backendWakeUrl, which is null when
  // NEXT_PUBLIC_BACKEND_WAKE_URL is unset. Null must derive
  // the wake endpoint, not disable waking — treating it as
  // "disabled" left the live site erroring on a sleeping
  // backend despite the wake code being deployed.
  it("derives the wake endpoint when wakeUrl is null, as call sites pass it", async () => {
    const calls: string[] = [];
    let awake = false;
    const fetchFn = vi.fn((input: string | URL | Request) => {
      const url = String(input);
      calls.push(url);
      if (url === WAKE) {
        awake = true;
        return Promise.resolve(jsonResponse(200, {}));
      }
      if (!awake) return Promise.reject(new TypeError("Failed to fetch"));
      if (url.endsWith("/health")) {
        return Promise.resolve(
          jsonResponse(200, { latestLedger: 1, lag: 0, gap: null }),
        );
      }
      return Promise.resolve(jsonResponse(200, { challenges: [] }));
    }) as unknown as typeof fetch;
    const client = new BackendClient(BACKEND, fetchFn, {
      wakeUrl: null,
      sleepFn: noSleep,
      wakePollMs: 1,
    });

    await expect(client.openChallenges()).resolves.toEqual([]);
    expect(calls.filter((url) => url === WAKE)).toHaveLength(1);
  });

  it("empty-string wakeUrl disables wake-and-retry explicitly", async () => {
    const fetchFn = vi.fn(() =>
      Promise.resolve(sleepingResponse()),
    ) as unknown as typeof fetch;
    const client = new BackendClient(BACKEND, fetchFn, {
      wakeUrl: "",
      sleepFn: noSleep,
    });

    const error = await client.openChallenges().catch((cause) => cause);
    expect(error).toBeInstanceOf(BackendError);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it("times out clearly when rejection-path health never answers", async () => {
    const fetchFn = vi.fn((input: string | URL | Request) => {
      const url = String(input);
      if (url === WAKE) return Promise.resolve(jsonResponse(200, {}));
      return Promise.reject(new TypeError("Failed to fetch"));
    }) as unknown as typeof fetch;
    const client = new BackendClient(BACKEND, fetchFn, {
      sleepFn: noSleep,
      wakePollMs: 1,
      wakeTimeoutMs: 5,
    });

    const error = await client.openChallenges().catch((cause) => cause);
    expect(error).toBeInstanceOf(BackendError);
    expect((error as BackendError).code).toBe("backend_waking_timeout");
  });
});
