/** The keys on screen: what each shows, and what a press of one does. One press of a key, one press of its button. */
import { HOLD_RING_MS, parseRunningMacro, type CockpitPanel } from "../../web/src/cockpit.ts";
import { buttonFace, buttonGroups, fieldsOf, findDisplay, findPressable, pressStyle, valueFace, valueGroups, type Kind, type Mark, type Readings, type Settings } from "./choices.ts";
import { asImage, drawFace, type Face } from "./face.ts";
import type { AppMessage, LinkStatus, Pressed } from "./link.ts";

export const BUTTON = "com.citizentelemetry.cockpit.button";
export const VALUE = "com.citizentelemetry.cockpit.value";
/** As in the cockpit (GuardedFace). */
const GUARD_OPEN_MS = 4000;
const SENT_MS = 300;

export type App = {
  readonly status: LinkStatus;
  want(wanted: boolean): void;
  watch(fields: readonly string[]): void;
  press(buttonId: string, action: string): Promise<Pressed>;
};
/** An event of the Stream Deck software. */
export type DeckEvent = { event: string; action?: string; context?: string; payload?: { settings?: unknown; [key: string]: unknown } };

type Key = { kind: Kind; settings: Settings; shown: string; mark: Mark; timer: ReturnType<typeof setTimeout> | undefined; busy: boolean };

function readSettings(raw: unknown): Settings {
  const { pick, name } = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return { ...(typeof pick === "string" ? { pick } : {}), ...(typeof name === "string" ? { name } : {}) };
}

const NOTHING: Readings = { connected: false, values: {}, running: null };

export class Keys {
  private send: (message: object) => void;
  private app: App;
  private keys = new Map<string, Key>();
  /** The keys whose settings are open, with their kind. */
  private open = new Map<string, Kind>();
  private panels: CockpitPanel[] = [];
  private readings: Readings = NOTHING;

  constructor(send: (message: object) => void, app: App) {
    this.send = send;
    this.app = app;
  }

  // --- from the app -----------------------------------------------------------------------------------------

  linkChanged(): void {
    if (this.app.status !== "online") {
      this.panels = [];
      this.readings = NOTHING;
      for (const key of this.keys.values()) this.unmark(key);
    }
    this.refresh();
    this.tellSettings();
  }

  told(message: AppMessage): void {
    if (message.type === "controls") {
      this.panels = Array.isArray(message.panels) ? (message.panels as CockpitPanel[]) : [];
      this.refresh();
      this.tellSettings();
    } else if (message.type === "readings") {
      const values = message.values && typeof message.values === "object" ? (message.values as Record<string, unknown>) : {};
      this.readings = { connected: message.connected === true, values, running: parseRunningMacro(message.running) };
      this.draw();
    }
  }

  // --- from the Stream Deck software ------------------------------------------------------------------------

  heard({ event, action, context, payload }: DeckEvent): void {
    const kind: Kind | null = action === BUTTON ? "button" : action === VALUE ? "value" : null;
    if (!kind || !context) return;
    const key = this.keys.get(context);
    switch (event) {
      case "willAppear":
        if (key) this.unmark(key);
        this.keys.set(context, { kind, settings: readSettings(payload?.settings), shown: "", mark: null, timer: undefined, busy: false });
        return this.refresh();
      case "willDisappear":
        if (key) this.unmark(key);
        this.keys.delete(context);
        return this.refresh();
      case "didReceiveSettings":
        if (!key) return;
        this.unmark(key);
        key.settings = readSettings(payload?.settings);
        return this.refresh();
      case "propertyInspectorDidAppear":
        this.open.set(context, kind);
        this.refresh();
        return this.tellSettings();
      case "propertyInspectorDidDisappear":
        this.open.delete(context);
        return this.refresh();
      case "sendToPlugin": // its page is ready
        this.open.set(context, kind);
        return this.tellSettings();
      case "keyDown":
        return key && this.down(context, key);
      case "keyUp":
        // Let go before the ring was full: nothing is sent.
        if (key?.mark === "holding") {
          this.unmark(key);
          this.draw();
        }
    }
  }

  private down(context: string, key: Key): void {
    if (key.kind === "value") return;
    const found = findPressable(this.panels, key.settings);
    if (!found) return this.send({ event: "showAlert", context });
    const style = pressStyle(found);
    if (style === "press") return void this.press(context, key);
    if (key.mark === "lifted") {
      this.unmark(key);
      return void this.press(context, key);
    }
    const lifted = style === "guarded";
    this.mark(key, lifted ? "lifted" : "holding", lifted ? GUARD_OPEN_MS : HOLD_RING_MS, lifted ? undefined : () => void this.press(context, key));
  }

  private async press(context: string, key: Key): Promise<void> {
    const found = findPressable(this.panels, key.settings);
    const sequence = found?.button.press === "sequence";
    // The second press of a sequence stops it; any other waits for its answer.
    if (!found || (key.busy && !sequence)) return;
    key.busy = true;
    const { ok, error } = await this.app.press(found.button.id, found.action);
    key.busy = false;
    if (this.keys.get(context) !== key) return;
    if (ok) return this.mark(key, "sent", SENT_MS);
    this.send({ event: "showAlert", context });
    this.send({ event: "logMessage", payload: { message: `${found.name}: ${error ?? "not sent"}` } });
  }

  private mark(key: Key, mark: Mark, time: number, then?: () => void): void {
    clearTimeout(key.timer);
    key.mark = mark;
    key.timer = setTimeout(() => {
      key.mark = null;
      then?.();
      this.draw();
    }, time);
    this.draw();
  }

  private unmark(key: Key): void {
    clearTimeout(key.timer);
    key.mark = null;
  }

  // --- what they show -----------------------------------------------------------------------------------------

  private refresh(): void {
    this.app.want(this.keys.size > 0 || this.open.size > 0);
    this.app.watch(fieldsOf(this.keys.values(), this.panels));
    this.draw();
  }

  private face({ kind, settings, mark }: Key): Face {
    if (this.app.status === "version") return { name: "UPDATE NEEDED", text: "APP OR PLUGIN", dim: true };
    if (this.app.status === "offline") return { name: settings.name ?? "CITIZEN TELEMETRY", text: "OFFLINE", dim: true };
    if (!settings.pick) return { name: kind === "button" ? "PICK A BUTTON" : "PICK A VALUE" };
    if (kind === "value") {
      const display = findDisplay(this.panels, settings);
      if (display) return valueFace(display, this.readings);
    } else {
      const button = findPressable(this.panels, settings);
      if (button) return buttonFace(button, this.readings, mark);
    }
    return { name: settings.name ?? "GONE", text: "NOT IN COCKPIT", dim: true };
  }

  private draw(): void {
    for (const [context, key] of this.keys) {
      const svg = drawFace(this.face(key));
      if (svg === key.shown) continue;
      key.shown = svg;
      this.send({ event: "setImage", context, payload: { image: asImage(svg) } });
    }
  }

  /** The lists of the settings page. */
  private tellSettings(): void {
    for (const [context, kind] of this.open) {
      const groups = kind === "button" ? buttonGroups(this.panels) : valueGroups(this.panels);
      this.send({ event: "sendToPropertyInspector", context, payload: { status: this.app.status, groups } });
    }
  }
}
