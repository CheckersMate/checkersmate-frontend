// Variant metadata and rules text for the picker (app system
// prompt Section 6). The contract enforces these rules; this file
// only explains them.

import type { Variant } from "@checkersmate/sdk";

export interface VariantInfo {
  variant: Variant;
  boardSize: number;
  piecesPerSide: number;
  summary: string;
  manCapture: string;
  kingMovement: string;
  captureChoice: string;
  crowning: string;
  firstMover: "Light" | "Dark";
}

export const VARIANT_INFO: Record<Variant, VariantInfo> = {
  English: {
    variant: "English",
    boardSize: 8,
    piecesPerSide: 12,
    summary: "8x8, men capture forward only, short kings",
    manCapture: "Men move and capture forward only",
    kingMovement: "Kings move one square diagonally in any direction",
    captureChoice: "Any capture route is allowed",
    crowning:
      "A man reaching the back rank mid-chain is crowned and the move ends",
    firstMover: "Dark",
  },
  International: {
    variant: "International",
    boardSize: 10,
    piecesPerSide: 20,
    summary: "10x10, flying kings, majority capture",
    manCapture: "Men move forward but capture in all four diagonal directions",
    kingMovement: "Kings fly any distance diagonally",
    captureChoice: "You must take the capture that removes the most pieces",
    crowning:
      "A man reaching the back rank mid-chain keeps capturing as a man and is crowned only if it ends its move there",
    firstMover: "Light",
  },
  Brazilian: {
    variant: "Brazilian",
    boardSize: 8,
    piecesPerSide: 12,
    summary: "International rules on an 8x8 board",
    manCapture: "Men move forward but capture in all four diagonal directions",
    kingMovement: "Kings fly any distance diagonally",
    captureChoice: "You must take the capture that removes the most pieces",
    crowning:
      "A man reaching the back rank mid-chain keeps capturing as a man and is crowned only if it ends its move there",
    firstMover: "Light",
  },
  Russian: {
    variant: "Russian",
    boardSize: 8,
    piecesPerSide: 12,
    summary: "8x8, flying kings, any capture route",
    manCapture: "Men capture in all four diagonal directions",
    kingMovement: "Kings fly any distance diagonally",
    captureChoice: "Any capture route is allowed",
    crowning:
      "A man reaching the back rank mid-chain is crowned at once and keeps capturing as a king",
    firstMover: "Light",
  },
  Pool: {
    variant: "Pool",
    boardSize: 8,
    piecesPerSide: 12,
    summary: "8x8, flying kings, dark moves first",
    manCapture: "Men capture in all four diagonal directions",
    kingMovement: "Kings fly any distance diagonally",
    captureChoice: "Any capture route is allowed",
    crowning:
      "A man reaching the back rank mid-chain keeps capturing as a man and is crowned only if it ends its move there",
    firstMover: "Dark",
  },
  Italian: {
    variant: "Italian",
    boardSize: 8,
    piecesPerSide: 12,
    summary: "8x8, short kings, strict capture priority",
    manCapture: "Men move and capture forward only",
    kingMovement: "Kings move one square diagonally in any direction",
    captureChoice:
      "Strict priority: most pieces, then the capture must be made by a king if possible, then most kings captured, then the line meeting a king first",
    crowning:
      "A man reaching the back rank mid-chain is crowned and the move ends",
    firstMover: "Light",
  },
  Spanish: {
    variant: "Spanish",
    boardSize: 8,
    piecesPerSide: 12,
    summary: "8x8, flying kings, majority capture",
    manCapture: "Men move and capture forward only",
    kingMovement: "Kings fly any distance diagonally",
    captureChoice:
      "You must take the capture that removes the most pieces; ties go to the one capturing most kings",
    crowning:
      "A man reaching the back rank mid-chain is crowned and the move ends",
    firstMover: "Light",
  },
  Turkish: {
    variant: "Turkish",
    boardSize: 8,
    piecesPerSide: 16,
    summary: "8x8 orthogonal, all 64 squares, rook kings",
    manCapture:
      "Pieces move orthogonally: men forward and sideways, never backward",
    kingMovement: "Kings fly like rooks",
    captureChoice: "You must take the capture that removes the most pieces",
    crowning:
      "A man reaching the back rank mid-chain is crowned at once and keeps capturing as a king; captured pieces are removed at once",
    firstMover: "Light",
  },
};

export const TIME_CONTROL_PRESETS = [
  { seconds: 60, label: "1 minute per move" },
  { seconds: 300, label: "5 minutes per move" },
  { seconds: 900, label: "15 minutes per move" },
  { seconds: 3600, label: "1 hour per move" },
  { seconds: 86400, label: "1 day per move" },
  { seconds: 604800, label: "7 days per move" },
] as const;

export function formatTimeControl(seconds: number): string {
  const preset = TIME_CONTROL_PRESETS.find((p) => p.seconds === seconds);
  if (preset) return preset.label;
  if (seconds % 86400 === 0) {
    const days = seconds / 86400;
    return `${days} day${days === 1 ? "" : "s"} per move`;
  }
  if (seconds % 3600 === 0) {
    const hours = seconds / 3600;
    return `${hours} hour${hours === 1 ? "" : "s"} per move`;
  }
  if (seconds % 60 === 0) {
    const minutes = seconds / 60;
    return `${minutes} minute${minutes === 1 ? "" : "s"} per move`;
  }
  return `${seconds} seconds per move`;
}

export function shortAddress(address: string): string {
  if (address.length <= 12) return address;
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}
