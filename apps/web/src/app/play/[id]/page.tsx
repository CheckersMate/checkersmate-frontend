"use client";

import {
  bracketFor,
  createRpcTransport,
  formatUsdc,
  subscribeEvents,
  type Match,
} from "@checkersmate/sdk";
import Link from "next/link";
import { use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Board } from "@/components/Board";
import { DrawOfferBanner } from "@/components/DrawOfferBanner";
import { MatchActions } from "@/components/MatchActions";
import { MatchClock } from "@/components/MatchClock";
import { PlayableBoard } from "@/components/PlayableBoard";
import { useWallet } from "@/components/WalletProvider";
import { BackendClient, type MatchDetail } from "@/lib/backend";
import { formatRatingChange } from "@/lib/ratings";
import { VARIANT_INFO, shortAddress } from "@/lib/variants";

export default function PlayPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const { config, wallet, client, sign } = useWallet();
  const backend = useMemo(
    () => new BackendClient(config.backendApiUrl, undefined, {
        wakeUrl: config.backendWakeUrl,
      }),
    [config.backendApiUrl, config.backendWakeUrl],
  );
  const [match, setMatch] = useState<Match | null>(null);
  const [detail, setDetail] = useState<MatchDetail | null>(null);
  const [ratings, setRatings] = useState<Record<string, number>>({});
  const [error, setError] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [nowSeconds, setNowSeconds] = useState(() =>
    Math.floor(Date.now() / 1000),
  );
  const matchId = useMemo(() => {
    try {
      return BigInt(id);
    } catch {
      return null;
    }
  }, [id]);
  const refreshRef = useRef<() => Promise<void>>(async () => undefined);

  const refresh = useCallback(async () => {
    if (matchId === null) {
      setError("That match id is not a number.");
      return;
    }
    if (!client.isDeployed) {
      setError(
        config.contractDisabledReason ??
          "The CheckersGame contract is not deployed yet.",
      );
      return;
    }
    try {
      const fresh = await client.getMatch(matchId);
      setMatch(fresh);
      setError(null);
      const players = [fresh.playerLight, fresh.playerDark].filter(
        (player): player is string => player !== null,
      );
      const entries = await Promise.all(
        players.map(async (player) => {
          try {
            return [player, await client.getRating(player)] as const;
          } catch {
            return null;
          }
        }),
      );
      setRatings(
        Object.fromEntries(
          entries.filter(
            (entry): entry is readonly [string, number] => entry !== null,
          ),
        ),
      );
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "The match could not be loaded from the contract.",
      );
    }
    if (backend.isConfigured) {
      backend
        .matchDetail(id)
        .then(setDetail)
        .catch(() => setDetail(null));
    }
  }, [backend, client, config.contractDisabledReason, id, matchId]);
  refreshRef.current = refresh;

  useEffect(() => {
    void refresh();
    const poll = setInterval(() => void refreshRef.current(), 5000);
    const clock = setInterval(
      () => setNowSeconds(Math.floor(Date.now() / 1000)),
      1000,
    );
    return () => {
      clearInterval(poll);
      clearInterval(clock);
    };
  }, [refresh]);

  // Live updates: opponent moves appear without a refresh. If the
  // event stream drops, the 5-second get_match poll above is the
  // fallback and the page says the board may be briefly stale.
  useEffect(() => {
    if (!config.contractId || !config.rpcUrl || matchId === null) return;
    const transport = createRpcTransport(
      config.rpcUrl,
      config.networkPassphrase,
    );
    const subscription = subscribeEvents({
      transport,
      contractId: config.contractId,
      fromLedger: 1,
      pollIntervalMs: 5000,
      onEvent: (event) => {
        if ("matchId" in event && event.matchId === matchId) {
          setStale(false);
          void refreshRef.current();
        }
      },
      onError: () => setStale(true),
    });
    return () => subscription.stop();
  }, [config.contractId, config.networkPassphrase, config.rpcUrl, matchId]);

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setActionError(null);
    try {
      await action();
      await refresh();
    } catch (cause) {
      setActionError(
        cause instanceof Error ? cause.message : "That action failed.",
      );
    } finally {
      setBusy(false);
    }
  }

  if (error && match === null) {
    return (
      <section className="space-y-4">
        <h1 className="text-2xl font-bold">Match {id}</h1>
        <p role="alert" className="rounded border border-gold/50 px-4 py-3">
          {error}
        </p>
        <Link href="/challenges" className="text-gold underline">
          Back to open challenges
        </Link>
      </section>
    );
  }
  if (match === null || matchId === null) {
    return <p className="text-cream/70">Loading match {id} from the contract…</p>;
  }

  const ownAddress = wallet.address;
  const mySide =
    ownAddress === match.playerLight
      ? "light"
      : ownAddress !== null && ownAddress === match.playerDark
        ? "dark"
        : null;
  const myTurn =
    match.status === "Active" &&
    ownAddress !== null &&
    match.turn === ownAddress;
  const info = VARIANT_INFO[match.variant];
  const lastMove =
    detail && detail.moves.length > 0
      ? detail.moves[detail.moves.length - 1]?.path
      : undefined;
  const resultText =
    match.status === "Finished"
      ? match.winner === null
        ? "Draw — the pot was split."
        : `${shortAddress(match.winner)} won${detail?.finishReason ? ` by ${detail.finishReason}` : ""} and took the pot.`
      : match.status === "Cancelled"
        ? "Cancelled — the creator's stake was refunded."
        : null;

  return (
    <section className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">
          Match {match.id.toString()} — {match.variant}
        </h1>
        <p className="mt-1 text-cream/80">
          {info.summary}. Stake {formatUsdc(match.stake)} each, pot{" "}
          {formatUsdc(match.stake * 2n)}. Status: {match.status}.
        </p>
        <p className="mt-1 text-sm text-cream/70">
          Light:{" "}
          <Link
            href={`/profile/${match.playerLight}`}
            className="font-mono underline"
          >
            {shortAddress(match.playerLight)}
          </Link>
          {ratings[match.playerLight] !== undefined
            ? ` · rating ${ratings[match.playerLight]} (${bracketFor(ratings[match.playerLight] as number).label})`
            : ""}
          {"  ·  "}Dark:{" "}
          {match.playerDark ? (
            <>
              <Link
                href={`/profile/${match.playerDark}`}
                className="font-mono underline"
              >
                {shortAddress(match.playerDark)}
              </Link>
              {ratings[match.playerDark] !== undefined
                ? ` · rating ${ratings[match.playerDark]} (${bracketFor(ratings[match.playerDark] as number).label})`
                : ""}
            </>
          ) : (
            "waiting for an opponent"
          )}
        </p>
        <MatchClock
          moveDeadline={match.moveDeadline}
          secondsPerMove={match.secondsPerMove}
          running={match.status === "Active"}
          nowSeconds={nowSeconds}
        />
        {match.status === "Active" ? (
          <p className="text-sm text-cream/80">
            {myTurn
              ? "Your move."
              : `Waiting for ${shortAddress(match.turn)} to move.`}
          </p>
        ) : null}
        {stale ? (
          <p role="status" className="text-sm text-gold">
            The live event stream dropped — the board may be briefly
            stale while polling catches up.
          </p>
        ) : null}
      </div>

      <DrawOfferBanner
        match={match}
        ownAddress={ownAddress}
        accepting={busy}
        onAcceptDraw={() =>
          void run(async () => {
            if (!ownAddress) throw new Error("Connect Freighter first.");
            await client.acceptDraw(ownAddress, matchId, { sign });
          })
        }
      />

      {mySide !== null && match.status === "Active" ? (
        <PlayableBoard
          board={match.board}
          variant={match.variant}
          side={mySide}
          enabled={myTurn && !busy}
          orientation={mySide}
          lastMove={lastMove}
          onMove={(path) =>
            void run(async () => {
              if (!ownAddress) throw new Error("Connect Freighter first.");
              await client.makeMove(ownAddress, matchId, path, { sign });
            })
          }
        />
      ) : (
        <Board
          board={match.board}
          variant={match.variant}
          orientation={mySide ?? "light"}
          lastMove={lastMove}
        />
      )}

      {resultText ? (
        <div className="rounded border border-gold/60 px-4 py-3">
          <p className="font-semibold">{resultText}</p>
          {detail?.ratingChanges ? (
            <p className="mt-1 text-sm text-cream/80">
              Rating changes:{" "}
              {Object.entries(detail.ratingChanges)
                .map(
                  ([player, change]) =>
                    `${shortAddress(player)} ${formatRatingChange(change)}`,
                )
                .join(" · ")}
            </p>
          ) : null}
        </div>
      ) : null}

      {actionError ? (
        <p role="alert" className="rounded border border-piece-red px-4 py-3 text-sm">
          {actionError}
        </p>
      ) : null}

      <MatchActions
        match={match}
        ownAddress={ownAddress}
        contractDisabledReason={config.contractDisabledReason}
        busy={busy}
        nowSeconds={nowSeconds}
        onAcceptChallenge={() =>
          void run(async () => {
            if (!ownAddress) throw new Error("Connect Freighter first.");
            await client.acceptMatch(ownAddress, matchId, { sign });
          })
        }
        onCancel={() =>
          void run(async () => {
            if (!ownAddress) throw new Error("Connect Freighter first.");
            await client.cancelMatch(ownAddress, matchId, { sign });
          })
        }
        onOfferDraw={() =>
          void run(async () => {
            if (!ownAddress) throw new Error("Connect Freighter first.");
            await client.offerDraw(ownAddress, matchId, { sign });
          })
        }
        onResign={() =>
          void run(async () => {
            if (!ownAddress) throw new Error("Connect Freighter first.");
            await client.resign(ownAddress, matchId, { sign });
          })
        }
        onClaimTimeout={() =>
          void run(async () => {
            if (!ownAddress) throw new Error("Connect Freighter first.");
            await client.claimTimeout(ownAddress, matchId, { sign });
          })
        }
      />

      {detail && detail.moves.length > 0 ? (
        <section>
          <h2 className="mb-2 font-semibold">Moves</h2>
          <ol className="list-decimal space-y-1 pl-6 text-sm text-cream/80">
            {detail.moves.map((move, index) => (
              <li key={`${move.ledger}-${index}`}>
                {shortAddress(move.player)}: {move.path.join(" → ")}
              </li>
            ))}
          </ol>
        </section>
      ) : null}
    </section>
  );
}
