"use client";

import { VARIANTS, type Variant } from "@checkersmate/sdk";
import { VARIANT_INFO } from "@/lib/variants";

export interface VariantPickerProps {
  value: Variant;
  onChange: (variant: Variant) => void;
}

export function VariantPicker({ value, onChange }: VariantPickerProps) {
  return (
    <fieldset>
      <legend className="mb-2 font-semibold">Variant</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        {VARIANTS.map((variant) => {
          const info = VARIANT_INFO[variant];
          const selected = variant === value;
          return (
            <label
              key={variant}
              className={`cursor-pointer rounded border p-3 ${
                selected
                  ? "border-gold bg-navy-light"
                  : "border-cream/25 hover:border-cream/50"
              }`}
            >
              <span className="flex items-center gap-2">
                <input
                  type="radio"
                  name="variant"
                  value={variant}
                  checked={selected}
                  onChange={() => onChange(variant)}
                />
                <span className="font-semibold">{variant}</span>
                <span className="text-xs text-cream/60">
                  {info.boardSize}x{info.boardSize} · {info.piecesPerSide}{" "}
                  pieces each · {info.firstMover} moves first
                </span>
              </span>
              <span className="mt-1 block text-sm text-cream/80">
                {info.summary}
              </span>
              {selected ? (
                <span className="mt-2 block space-y-1 text-xs text-cream/70">
                  <span className="block">Captures are mandatory.</span>
                  <span className="block">{info.manCapture}.</span>
                  <span className="block">{info.kingMovement}.</span>
                  <span className="block">{info.captureChoice}.</span>
                  <span className="block">{info.crowning}.</span>
                </span>
              ) : null}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
