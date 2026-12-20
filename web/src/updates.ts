/** New versions of the app (app_updates.py): the state's `update`, and what the page says about it. */

export type UpdateStatus = "idle" | "checking" | "up-to-date" | "downloading" | "ready" | "available" | "error";

export type UpdateState = {
  current: string;
  latest: string | null;
  status: UpdateStatus;
  /** A github.com release page, opened in the browser. */
  page: string;
  error: string;
  enabled: boolean;
  /** The packaged CitizenTelemetry.exe: only it installs updates itself. */
  packaged: boolean;
};

const STATUSES: UpdateStatus[] = ["idle", "checking", "up-to-date", "downloading", "ready", "available", "error"];
export const RELEASES = "https://github.com/sammgelfond/citizen-telemetry/releases";

export function parseUpdate(raw: unknown): UpdateState | null {
  if (typeof raw !== "object" || raw === null) return null;
  const value = raw as Record<string, unknown>;
  if (typeof value.current !== "string") return null;
  const page = typeof value.page === "string" && value.page.startsWith("https://github.com/") ? value.page : RELEASES;
  return {
    current: value.current,
    latest: typeof value.latest === "string" ? value.latest : null,
    status: STATUSES.includes(value.status as UpdateStatus) ? (value.status as UpdateStatus) : "idle",
    page,
    error: typeof value.error === "string" ? value.error : "",
    enabled: value.enabled !== false,
    packaged: value.packaged === true
  };
}

/**
 * The strip under the header when there is something to do: INSTALL & RESTART once the build is
 * downloaded and checked, else a link to the release page. LATER hides it for that version.
 */
export function updateBanner(
  update: UpdateState | null,
  dismissed: string | null
): { text: string; action: "install" | "link" } | null {
  if (!update?.latest || update.latest === dismissed) return null;
  if (update.status === "ready") return { text: `VERSION ${update.latest} IS READY`, action: "install" };
  if (update.status === "available") {
    return {
      text: update.packaged
        ? `VERSION ${update.latest} IS OUT · DOWNLOAD IT FROM THE RELEASE PAGE`
        : `VERSION ${update.latest} IS OUT`,
      action: "link"
    };
  }
  return null;
}

/** SETTINGS → UPDATES: one line on where things stand. */
export function updateStatusText(update: UpdateState | null): string {
  if (!update) return "…";
  switch (update.status) {
    case "checking":
      return "CHECKING…";
    case "downloading":
      return `DOWNLOADING ${update.latest ?? ""}…`.replace(" …", "…");
    case "ready":
      return `${update.latest} DOWNLOADED · READY TO INSTALL`;
    case "available":
      return `${update.latest} IS OUT${update.error ? ` · ${update.error}` : ""}`;
    case "up-to-date":
      return "UP TO DATE";
    case "error":
      return update.error || "COULD NOT CHECK";
    default:
      return update.enabled ? "NOT CHECKED YET" : "AUTOMATIC CHECK OFF";
  }
}
