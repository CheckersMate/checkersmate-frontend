import { Address, Keypair, nativeToScVal, xdr } from "@stellar/stellar-sdk";
import { describe, expect, it, vi } from "vitest";
import type {
  EventsPage,
  EventsRequest,
  RawContractEvent,
  RpcTransport,
} from "../src/client";
import { decodeEvent, subscribeEvents } from "../src/events";
import type { ContractEvent } from "../src/types";

const LIGHT = Keypair.random().publicKey();
const DARK = Keypair.random().publicKey();

function rawEvent(
  id: string,
  ledger: number,
  name: string,
  value: xdr.ScVal,
): RawContractEvent {
  return {
    id,
    ledger,
    txHash: `hash-${id}`,
    topic: [xdr.ScVal.scvSymbol(name)],
    value,
  };
}

function tuple(items: xdr.ScVal[]): xdr.ScVal {
  return xdr.ScVal.scvVec(items);
}

const created = rawEvent(
  "1",
  100,
  "match_created",
  tuple([
    nativeToScVal(7n, { type: "u64" }),
    new Address(LIGHT).toScVal(),
    xdr.ScVal.scvVoid(),
    nativeToScVal(25_000_000n, { type: "i128" }),
    nativeToScVal(300n, { type: "u64" }),
  ]),
);
const accepted = rawEvent(
  "2",
  101,
  "match_accepted",
  tuple([nativeToScVal(7n, { type: "u64" }), new Address(DARK).toScVal()]),
);
const moved = rawEvent(
  "3",
  102,
  "move_made",
  tuple([
    nativeToScVal(7n, { type: "u64" }),
    new Address(LIGHT).toScVal(),
    xdr.ScVal.scvVec([
      nativeToScVal(40, { type: "u32" }),
      nativeToScVal(33, { type: "u32" }),
    ]),
  ]),
);
const finished = rawEvent(
  "4",
  103,
  "match_finished",
  tuple([
    nativeToScVal(7n, { type: "u64" }),
    new Address(LIGHT).toScVal(),
    xdr.ScVal.scvSymbol("resign"),
  ]),
);
const rating = rawEvent(
  "5",
  103,
  "rating_updated",
  tuple([
    new Address(LIGHT).toScVal(),
    nativeToScVal(1000, { type: "u32" }),
    nativeToScVal(1016, { type: "u32" }),
  ]),
);
const malformed = rawEvent(
  "6",
  104,
  "match_created",
  nativeToScVal(42, { type: "u32" }),
);
const unknown = rawEvent(
  "7",
  104,
  "something_else",
  tuple([nativeToScVal(7n, { type: "u64" })]),
);

function transportWithPages(pages: EventsPage[]): {
  transport: RpcTransport;
  requests: EventsRequest[];
} {
  const requests: EventsRequest[] = [];
  let index = 0;
  const transport: RpcTransport = {
    getAccountSequence: vi.fn(async () => "100"),
    simulate: vi.fn(async () => ({ latestLedger: 104 })),
    send: vi.fn(async () => ({ hash: "h", status: "PENDING" as const })),
    getTransaction: vi.fn(async () => ({ status: "SUCCESS" as const })),
    getEvents: vi.fn(async (request: EventsRequest) => {
      requests.push(request);
      const page = pages[Math.min(index, pages.length - 1)] as EventsPage;
      index++;
      return page;
    }),
  };
  return { transport, requests };
}

describe("decodeEvent", () => {
  it("decodes every contract event shape", () => {
    expect(decodeEvent(created)).toMatchObject({
      type: "match_created",
      matchId: 7n,
      creator: LIGHT,
      opponent: null,
      stake: 25_000_000n,
      secondsPerMove: 300n,
      ledger: 100,
    });
    expect(decodeEvent(accepted)).toMatchObject({
      type: "match_accepted",
      opponent: DARK,
    });
    expect(decodeEvent(moved)).toMatchObject({
      type: "move_made",
      path: [40, 33],
    });
    expect(decodeEvent(finished)).toMatchObject({
      type: "match_finished",
      winner: LIGHT,
      reason: "resign",
    });
    expect(decodeEvent(rating)).toMatchObject({
      type: "rating_updated",
      oldRating: 1000,
      newRating: 1016,
    });
  });

  it("returns null for malformed and unknown events", () => {
    expect(decodeEvent(malformed)).toBeNull();
    expect(decodeEvent(unknown)).toBeNull();
    expect(
      decodeEvent({ ...created, topic: [] }),
    ).toBeNull();
  });
});

describe("subscribeEvents", () => {
  it("delivers in ledger order, skips malformed, dedupes, resumes by cursor", async () => {
    const { transport, requests } = transportWithPages([
      {
        // Deliberately out of order within the page.
        events: [accepted, created, malformed, unknown],
        latestLedger: 104,
        cursor: "cursor-1",
      },
      {
        // Same events again plus a new one: exactly-once delivery.
        events: [created, accepted, moved],
        latestLedger: 105,
        cursor: "cursor-2",
      },
      { events: [], latestLedger: 106, cursor: "cursor-3" },
    ]);
    const delivered: ContractEvent[] = [];
    const malformedSeen: string[] = [];
    const cursors: string[] = [];
    let sleeps = 0;
    const sub = subscribeEvents({
      transport,
      contractId: "CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD2KM",
      fromLedger: 100,
      onEvent: (event) => delivered.push(event),
      onMalformed: (raw) => malformedSeen.push(raw.id),
      onCursor: (cursor) => cursors.push(cursor),
      sleep: async () => {
        sleeps++;
        if (sleeps >= 3) sub.stop();
      },
    });
    await vi.waitFor(() => expect(sleeps).toBeGreaterThanOrEqual(3));
    sub.stop();
    expect(delivered.map((e) => e.type)).toEqual([
      "match_created",
      "match_accepted",
      "move_made",
    ]);
    expect(malformedSeen.sort()).toEqual(["6", "7"]);
    expect(requests[0]).toMatchObject({ startLedger: 100 });
    expect(requests[1]).toMatchObject({ cursor: "cursor-1" });
    expect(requests[2]).toMatchObject({ cursor: "cursor-2" });
    expect(cursors).toEqual(["cursor-1", "cursor-2", "cursor-3"]);
    expect(sub.cursor()).toBe("cursor-3");
    expect(sub.latestLedger()).toBe(106);
  });

  it("resumes from a persisted cursor, never from the beginning", async () => {
    const { transport, requests } = transportWithPages([
      { events: [finished, rating], latestLedger: 103, cursor: "next" },
    ]);
    const delivered: ContractEvent[] = [];
    let sleeps = 0;
    const sub = subscribeEvents({
      transport,
      contractId: "CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD2KM",
      cursor: "persisted-cursor",
      onEvent: (event) => delivered.push(event),
      sleep: async () => {
        sleeps++;
        sub.stop();
      },
    });
    await vi.waitFor(() => expect(sleeps).toBeGreaterThanOrEqual(1));
    expect(requests[0]).toMatchObject({ cursor: "persisted-cursor" });
    expect(requests[0]?.startLedger).toBeUndefined();
    expect(delivered.map((e) => e.type)).toEqual([
      "match_finished",
      "rating_updated",
    ]);
  });

  it("reports poll errors and keeps going", async () => {
    const { transport } = transportWithPages([
      { events: [created], latestLedger: 100, cursor: "c1" },
    ]);
    let calls = 0;
    const baseGetEvents = transport.getEvents;
    transport.getEvents = vi.fn(async (request: EventsRequest) => {
      calls++;
      if (calls === 1) throw new Error("RPC down");
      return baseGetEvents(request);
    });
    const errors: unknown[] = [];
    const delivered: ContractEvent[] = [];
    let sleeps = 0;
    const sub = subscribeEvents({
      transport,
      contractId: "CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD2KM",
      fromLedger: 100,
      onEvent: (event) => delivered.push(event),
      onError: (error) => errors.push(error),
      sleep: async () => {
        sleeps++;
        if (sleeps >= 2) sub.stop();
      },
    });
    await vi.waitFor(() => expect(sleeps).toBeGreaterThanOrEqual(2));
    sub.stop();
    expect(errors).toHaveLength(1);
    expect(delivered.map((e) => e.type)).toEqual(["match_created"]);
  });
});
