/** The FEEDBACK window: what it asks, and what leaves the PC (feedback.rs cleans and checks it, then sends it). */

export type FeedbackKind = "bug" | "idea";

export const FEEDBACK_KINDS: readonly { id: FeedbackKind; label: string; hint: string }[] = [
  { id: "bug", label: "BUG", hint: "What happened, what you expected instead, and how to make it happen again." },
  { id: "idea", label: "IDEA", hint: "What you would like to do, and what is missing today." }
];

/** The same limits as feedback.rs. */
export const MIN_TEXT = 10;
export const MAX_TEXT = 4000;

/** The very fields that are sent. */
export type FeedbackMessage = { kind: FeedbackKind; text: string; app: string; windows: string };

/** Characters as the server counts them: an emoji is one. */
export function textLength(text: string): number {
  return [...text.trim()].length;
}

export function canReview(text: string): boolean {
  const length = textLength(text);
  return length >= MIN_TEXT && length <= MAX_TEXT;
}

export function parseMessage(raw: unknown): FeedbackMessage | null {
  if (!raw || typeof raw !== "object") return null;
  const { kind, text, app, windows } = raw as Record<string, unknown>;
  if ((kind !== "bug" && kind !== "idea") || typeof text !== "string" || typeof app !== "string" || typeof windows !== "string") return null;
  return { kind, text, app, windows };
}

/** The form on GitHub, for a player with an account. */
export function githubForm(kind: FeedbackKind): string {
  return `https://github.com/sammgelfond/citizen-telemetry/issues/new?template=${kind === "bug" ? "bug_report" : "feature_request"}.yml`;
}
