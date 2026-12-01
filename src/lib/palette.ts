// Colors that give file types, people and workspaces a recognizable look.
// Full class strings (never built dynamically) so Tailwind keeps them.
import type { FileKind } from "@/lib/file-types";

export type KindStyle = {
  label: string;
  /** Vivid gradient, for small solid tiles. */
  solid: string;
  /** Soft gradient wash, for large previews without a picture. */
  wash: string;
  /** Tinted icon chip. */
  chip: string;
};

export const KIND_STYLE: Record<FileKind, KindStyle> = {
  video: {
    label: "Video",
    solid: "from-indigo-500 to-violet-500",
    wash: "from-indigo-500/25 via-violet-500/15 to-fuchsia-500/10",
    chip: "bg-indigo-500/12 text-indigo-600 dark:text-indigo-300",
  },
  image: {
    label: "Photo",
    solid: "from-emerald-500 to-teal-500",
    wash: "from-emerald-500/25 via-teal-500/15 to-cyan-500/10",
    chip: "bg-emerald-500/12 text-emerald-600 dark:text-emerald-300",
  },
  audio: {
    label: "Audio",
    solid: "from-amber-500 to-orange-500",
    wash: "from-amber-500/25 via-orange-500/15 to-rose-500/10",
    chip: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  },
  pdf: {
    label: "PDF",
    solid: "from-rose-500 to-red-500",
    wash: "from-rose-500/25 via-red-500/15 to-orange-500/10",
    chip: "bg-rose-500/12 text-rose-600 dark:text-rose-300",
  },
  document: {
    label: "Document",
    solid: "from-sky-500 to-blue-500",
    wash: "from-sky-500/25 via-blue-500/15 to-indigo-500/10",
    chip: "bg-sky-500/12 text-sky-600 dark:text-sky-300",
  },
  archive: {
    label: "Archive",
    solid: "from-fuchsia-500 to-purple-500",
    wash: "from-fuchsia-500/25 via-purple-500/15 to-violet-500/10",
    chip: "bg-fuchsia-500/12 text-fuchsia-600 dark:text-fuchsia-300",
  },
  other: {
    label: "File",
    solid: "from-slate-500 to-zinc-600",
    wash: "from-slate-500/20 via-zinc-500/10 to-slate-400/5",
    chip: "bg-slate-500/12 text-slate-600 dark:text-slate-300",
  },
};

const GRADIENTS = [
  "from-indigo-500 to-violet-500",
  "from-emerald-500 to-teal-500",
  "from-amber-500 to-orange-500",
  "from-rose-500 to-pink-500",
  "from-sky-500 to-cyan-500",
  "from-fuchsia-500 to-purple-500",
  "from-lime-500 to-green-600",
  "from-blue-500 to-indigo-600",
] as const;

/** A stable gradient for a person or workspace (same seed → same colors). */
export function gradientFor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  return GRADIENTS[hash % GRADIENTS.length];
}

/** "Asha Gurung" → "AG", "ben" → "BE" */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  const letters = parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : parts[0].slice(0, 2);
  return letters.toUpperCase();
}

/** 154 → "2:34", 3725 → "1:02:05" */
export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  const hours = Math.floor(s / 3600);
  const minutes = Math.floor((s % 3600) / 60);
  const seconds = String(s % 60).padStart(2, "0");
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, "0")}:${seconds}` : `${minutes}:${seconds}`;
}
