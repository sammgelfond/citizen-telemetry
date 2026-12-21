/** The connection to the app (stream_deck.rs), on this PC only. The app writes its port and a token in its settings folder. */
import { readFile } from "node:fs/promises";
import { join } from "node:path";

export const PROTOCOL = 1;
/** Missing in the tests, which run the sources. */
const VERSION = typeof PLUGIN_VERSION === "string" ? PLUGIN_VERSION : "0.0.0";
const FILE = "stream-deck.json";
const RETRY_MS = 2000;

/** "version": the app or this plugin must be updated. */
export type LinkStatus = "offline" | "online" | "version";
export type AppMessage = { type: string; [key: string]: unknown };
export type Pressed = { ok: boolean; error: string | null };

/** The app players install, then a build made from its sources. */
export const settingsFolders = (local: string | undefined) => (local ? ["CitizenTelemetry", "CitizenTelemetryRust"].map((name) => join(local, name)) : []);

type Door = { port: number; token: string };

/** Where the app listens now; null when it is not installed, or when STREAM DECK is off. */
async function door(folder: string): Promise<Door | null> {
  try {
    const { enabled, port, token } = JSON.parse(await readFile(join(folder, FILE), "utf8"));
    const valid = enabled === true && Number.isInteger(port) && port > 0 && port < 65536 && typeof token === "string" && /^[0-9a-f]{64}$/.test(token);
    return valid ? { port, token } : null;
  } catch {
    return null;
  }
}

export class Link {
  private folders: readonly string[];
  private tell: (message: AppMessage) => void;
  private change: (status: LinkStatus) => void;
  private retry: number;
  private socket: WebSocket | null = null;
  private wanted = false;
  private looking = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private presses = new Map<number, (answer: Pressed) => void>();
  private count = 0;
  private fields: readonly string[] = [];
  status: LinkStatus = "offline";

  constructor(folders: readonly string[], tell: (message: AppMessage) => void, change: (status: LinkStatus) => void, retry = RETRY_MS) {
    this.folders = folders;
    this.tell = tell;
    this.change = change;
    this.retry = retry;
  }

  /** Looks for the app only while a key, or its settings, is on screen. */
  want(wanted: boolean): void {
    if (this.wanted === wanted) return;
    this.wanted = wanted;
    if (wanted) void this.look();
    else {
      clearTimeout(this.timer);
      this.socket?.close();
    }
  }

  watch(fields: readonly string[]): void {
    if (fields.join() === this.fields.join()) return;
    this.fields = fields;
    if (this.status === "online") this.send({ type: "watch", fields });
  }

  press(buttonId: string, action: string): Promise<Pressed> {
    if (this.status !== "online") return Promise.resolve({ ok: false, error: "Citizen Telemetry is not connected." });
    const id = ++this.count;
    return new Promise((resolve) => {
      this.presses.set(id, resolve);
      this.send({ type: "press", id, buttonId, action });
    });
  }

  private send(message: object): void {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message));
  }

  private async look(): Promise<void> {
    clearTimeout(this.timer);
    if (this.looking || this.socket) return;
    this.looking = true;
    for (const folder of this.folders) {
      const found = await door(folder);
      if (found && this.wanted && (await this.open(found))) break;
    }
    this.looking = false;
    if (this.wanted && !this.socket) this.timer = setTimeout(() => void this.look(), this.retry);
  }

  /** Whether the app answered: the file of one that crashed names a port nobody listens to. */
  private open({ port, token }: Door): Promise<boolean> {
    return new Promise((resolve) => {
      // Node's own WebSocket takes headers; the types know the browser's only.
      const options = { headers: { authorization: `Bearer ${token}`, "x-plugin-version": VERSION } } as unknown as string[];
      const socket = new WebSocket(`ws://127.0.0.1:${port}/deck`, options);
      socket.onopen = () => {
        this.socket = socket;
        if (!this.wanted) socket.close();
        resolve(true);
      };
      socket.onmessage = ({ data }) => this.receive(String(data));
      socket.onclose = () => {
        resolve(false);
        if (this.socket !== socket) return;
        this.socket = null;
        for (const answer of this.presses.values()) answer({ ok: false, error: "Citizen Telemetry closed." });
        this.presses.clear();
        this.set("offline");
        if (this.wanted) this.timer = setTimeout(() => void this.look(), this.retry);
      };
      socket.onerror = () => {};
    });
  }

  private set(status: LinkStatus): void {
    if (this.status === status) return;
    this.status = status;
    this.change(status);
  }

  private receive(text: string): void {
    const message = JSON.parse(text) as AppMessage;
    if (message.type === "hello") {
      if (message.protocol !== PROTOCOL) return this.set("version");
      this.set("online");
      this.send({ type: "watch", fields: this.fields });
    } else if (message.type === "pressed") {
      const answer = this.presses.get(Number(message.id));
      this.presses.delete(Number(message.id));
      answer?.({ ok: message.ok === true, error: typeof message.error === "string" ? message.error : null });
    } else if (this.status === "online") this.tell(message);
  }
}
