import type { ReadState } from "./schemas";

/** Warm pill styling for each reading state badge (no violet). */
export const STATE_BADGES: Record<ReadState, string> = {
  planned: "border-border bg-background/60 text-muted-foreground",
  reading: "border-amber/40 bg-amber/15 text-amber",
  resting: "border-teal/40 bg-teal/15 text-teal",
  finished: "border-lime/40 bg-lime/15 text-lime",
  dnf: "border-border bg-background/60 text-muted-foreground",
};
