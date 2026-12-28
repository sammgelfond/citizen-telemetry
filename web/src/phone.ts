/** Phone access helpers: parsing the server answers, the pairing link, and the QR drawing. */

export type RemoteDevice = { id: string; name: string; paired: number };

export type RemoteInfo = {
  enabled: boolean;
  listening: boolean;
  port: number;
  addresses: string[];
  devices: RemoteDevice[];
  pairing: { code: string; expiresIn: number } | null;
  error: string | null;
};

export type PhoneAccessState = {
  enabled: boolean;
  listening: boolean;
  /** Phones connected right now. */
  phones: number;
  /** Phones paired, connected or not. */
  paired: number;
  /** A pairing code is waiting to be used. */
  pairing: boolean;
  error: string | null;
};

/** "pc": the app on the PC. "pair": a phone that still needs a code. "phone": a paired phone. */
export type ClientMode = "pc" | "pair" | "phone";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseRemoteInfo(raw: unknown): RemoteInfo | null {
  if (!isRecord(raw) || typeof raw.enabled !== "boolean" || typeof raw.port !== "number") return null;
  const devices = Array.isArray(raw.devices)
    ? raw.devices.filter(
        (device): device is RemoteDevice =>
          isRecord(device) && typeof device.id === "string" && typeof device.name === "string"
      ).map((device) => ({ id: device.id, name: device.name, paired: typeof device.paired === "number" ? device.paired : 0 }))
    : [];
  const pairing =
    isRecord(raw.pairing) && typeof raw.pairing.code === "string" && typeof raw.pairing.expiresIn === "number"
      ? { code: raw.pairing.code, expiresIn: raw.pairing.expiresIn }
      : null;
  return {
    enabled: raw.enabled,
    listening: raw.listening === true,
    port: raw.port,
    addresses: Array.isArray(raw.addresses) ? raw.addresses.filter((item): item is string => typeof item === "string") : [],
    devices,
    pairing,
    error: typeof raw.error === "string" ? raw.error : null
  };
}

export function parsePhoneAccess(raw: unknown): PhoneAccessState {
  if (!isRecord(raw)) return { enabled: false, listening: false, phones: 0, paired: 0, pairing: false, error: null };
  return {
    enabled: raw.enabled === true,
    listening: raw.listening === true,
    phones: typeof raw.phones === "number" ? raw.phones : 0,
    paired: typeof raw.paired === "number" ? raw.paired : 0,
    pairing: raw.pairing === true,
    error: typeof raw.error === "string" ? raw.error : null
  };
}

/** Answer of /api/remote/whoami. Anything unexpected counts as the PC app. */
export function clientModeFrom(raw: unknown): ClientMode {
  if (!isRecord(raw) || raw.remote !== true) return "pc";
  return raw.paired === true ? "phone" : "pair";
}

/** The PC app only answers on its loopback name, so any other host is the phone server. */
export function isPcHost(hostname: string): boolean {
  return hostname === "127.0.0.1" || hostname === "localhost";
}

export function pairingUrl(address: string, port: number, code: string): string {
  return `http://${address}:${port}/?pair=${encodeURIComponent(code)}`;
}

/** The 6-digit code carried by a scanned QR link, if any. */
export function codeFromSearch(search: string): string | null {
  const code = new URLSearchParams(search).get("pair")?.replace(/\s/g, "") ?? "";
  return /^\d{6}$/.test(code) ? code : null;
}

/** One SVG path with a 1×1 square per dark module. */
export function qrPath(size: number, isDark: (row: number, col: number) => boolean): string {
  const parts: string[] = [];
  for (let row = 0; row < size; row += 1) {
    for (let col = 0; col < size; col += 1) {
      if (isDark(row, col)) parts.push(`M${col} ${row}h1v1h-1z`);
    }
  }
  return parts.join("");
}

/** The page the PC serves now has other files than the one shown (its `head`): the app was updated. */
export function pageChanged(served: string, head: string): boolean {
  const files = served.match(/\/assets\/[^"]+/g) ?? [];
  return files.some((file) => !head.includes(`"${file}"`));
}

/**
 * The page needs colours and sizes that browsers know since 2023 (Chrome and Edge 111, Firefox 113,
 * Safari 16.2). Without them the ship, the gauges and the rings are not drawn at all.
 */
export function browserTooOld(supports: (property: string, value: string) => boolean): boolean {
  return !supports("color", "color-mix(in srgb, red, blue)") || !supports("width", "1cqw");
}
