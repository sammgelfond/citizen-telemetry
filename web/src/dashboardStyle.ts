/**
 * STYLE: two dashboards to choose from. ORIGINAL is the one everybody has; BRIDGE puts the flight in a band on
 * top and says what matters now. Each keeps its own layouts (`/api/grid?style=…`): trying one never touches the other.
 * Chosen on the PC. The page of a phone follows on a wide screen (a tablet, another PC); a small one shows ORIGINAL.
 */

export type DashboardStyleId = "original" | "bridge";

/** Keep in step with DASHBOARD_STYLES in preferences.rs. */
export const DASHBOARD_STYLES: readonly { id: DashboardStyleId; label: string; hint: string }[] = [
  { id: "original", label: "ORIGINAL", hint: "The dashboard you know, with your layout" },
  { id: "bridge", label: "BRIDGE", hint: "The flight in a band on top, and a card that follows the moment" }
];

export function dashboardStyleOf(raw: unknown): DashboardStyleId {
  return DASHBOARD_STYLES.find((style) => style.id === raw)?.id ?? "original";
}

const KEY = "dashboard-style";

/** The last one shown here, to start in it: the PC says the real one a moment later. */
export function storedDashboardStyle(): DashboardStyleId {
  return dashboardStyleOf(localStorage.getItem(KEY));
}

export function storeDashboardStyle(id: DashboardStyleId): void {
  localStorage.setItem(KEY, id);
}

/** Wide enough for BRIDGE on the phone's page. */
export const WIDE_QUERY = "(min-width: 1000px)";
