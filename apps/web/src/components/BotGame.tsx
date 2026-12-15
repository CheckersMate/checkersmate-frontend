"use client";

import type { Variant } from "@checkersmate/sdk";
import { useState } from "react";
import {
  BOT_BANDS,
  BackendClient,
  type BotBand,
  type BotSession,
} from "@/lib/backend";
import { PlayableBoard } from "./PlayableBoard";
import { VariantPicker } from "./VariantPicker";

export interface BotGameProps {
  backend: BackendClient;
}

export function PracticeBadge() {
  return (
    <span className="rounded bg-gold px-2 py-0.5 text-xs font-bold text-navy">
      Practice — free, unrated, no stakes
    </span>
  );
}

export function BotGame({ backend }: BotGameProps) {
  const [variant, setVariant] = useState<Variant>("English");
  const [band, setBand] = useState<BotBand>(1200);
  const [session, setSession] = useState<BotSession | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start() {
    setBusy(true);
    setError(null);
    try {
      setSession(await backend.createBotGame(variant, band));
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "The bot game could not be started.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function onMove(path: number[]) {
    if (!session) return;
    setBusy(true);
    setError(null);
    try {
      setSession(await backend.botMove(session.id, path));
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "That move was rejected.",
      );
    } finally {
      setBusy(false);
    }
  }

  const resultText =
    session?.status === "finished"
      ? session.winner === "light"
        ? "You won the practice game."
        : session.winner === "dark"
          ? "The bot won this practice game."
          : "Practice game finished."
      : null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <PracticeBadge />
        <span className="text-sm text-cream/80">
          No wallet needed. Bot games never touch the contract, never
          move your rating, and never appear in history or on the
          leaderboard. You play light.
        </span>
      </div>

      {!session ? (
        <div className="space-y-5">
          <VariantPicker value={variant} onChange={setVariant} />
          <fieldset>
            <legend className="mb-2 font-semibold">
              Bot strength (difficulty label, not a rating you hold)
            </legend>
            <div className="flex flex-wrap gap-2">
              {BOT_BANDS.map((option) => (
                <label
                  key={option.band}
                  className={`cursor-pointer rounded border px-3 py-2 ${
                    band === option.band
                      ? "border-gold bg-navy-light"
                      : "border-cream/25"
                  }`}
                >
                  <input
                    type="radio"
                    name="bot-band"
                    value={option.band}
                    checked={band === option.band}
                    onChange={() => setBand(option.band)}
                    className="mr-2"
                  />
                  {option.label}
                </label>
              ))}
            </div>
          </fieldset>
          <button
            type="button"
            onClick={() => void start()}
            disabled={busy}
            className="rounded bg-gold px-5 py-2.5 font-semibold text-navy disabled:opacity-60"
          >
            {busy ? "Starting…" : "Start practice game"}
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          <p className="flex flex-wrap items-center gap-3 text-sm text-cream/80">
            <PracticeBadge />
            <span>
              {session.variant} vs the {session.band} bot.
              {session.status === "active"
                ? session.turn === "light"
                  ? " Your move."
                  : " Bot is thinking…"
                : ""}
            </span>
          </p>
          <PlayableBoard
            board={new Uint8Array(session.board)}
            variant={session.variant}
            side="light"
            enabled={
              session.status === "active" &&
              session.turn === "light" &&
              !busy
            }
            orientation="light"
            lastMove={session.lastBotMove ?? undefined}
            onMove={(path) => void onMove(path)}
          />
          {resultText ? (
            <p role="status" className="rounded border border-gold/60 px-4 py-3 font-semibold">
              {resultText}
            </p>
          ) : null}
          <button
            type="button"
            onClick={() => {
              setSession(null);
              setError(null);
            }}
            className="rounded border border-cream/40 px-4 py-2 font-semibold"
          >
            New game
          </button>
        </div>
      )}

      {error ? (
        <p role="alert" className="rounded border border-gold/50 px-4 py-3 text-sm">
          {error}
        </p>
      ) : null}
    </div>
  );
}
