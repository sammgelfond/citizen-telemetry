/** A player's message: the limits, the checks, and the issue made of it. */

export const MIN_TEXT = 10;
export const MAX_TEXT = 4000;
/** Messages a day: for one address, and for everyone. */
export const DAILY_EACH = 5;
export const DAILY_ALL = 60;
const LINE = 100;
const KINDS = { bug: { title: "[Bug]", label: "bug" }, idea: { title: "[Idea]", label: "enhancement" } };

/** The message with only the fields we know, or null. */
export function checked(data) {
  if (!data || typeof data !== "object" || !Object.hasOwn(KINDS, data.kind)) return null;
  if (typeof data.text !== "string" || data.text.length > 2 * MAX_TEXT) return null;
  // Control characters, and those that turn the direction of the text.
  const text = data.text.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, "").trim();
  const length = [...text].length;
  if (length < MIN_TEXT || length > MAX_TEXT) return null;
  const { app, windows } = data;
  if (typeof app !== "string" || !/^[0-9A-Za-z.+-]{1,40}$/.test(app)) return null;
  if (typeof windows !== "string" || !/^\d{1,6}(\.\d{1,6}){1,3}$/.test(windows)) return null;
  return { kind: data.kind, text, app, windows };
}

/** A code block does not wrap on GitHub: long lines are cut between words. */
function wrapped(line) {
  const lines = [];
  while (line.length > LINE) {
    const space = line.lastIndexOf(" ", LINE);
    const end = space > LINE / 2 ? space : LINE;
    lines.push(line.slice(0, end));
    line = line.slice(space > LINE / 2 ? end + 1 : end);
  }
  return [...lines, line].join("\n");
}

/** The player's text goes in a code block: no mention, link, picture or HTML of theirs works in the issue. */
export function issue({ kind, text, app, windows }) {
  const first = [...text.split("\n", 1)[0].replace(/\s+/g, " ")];
  const title = first.length > 80 ? `${first.slice(0, 79).join("").trimEnd()}…` : first.join("");
  const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map((run) => run.length));
  const fence = "`".repeat(Math.max(3, longest + 1));
  return {
    title: `${KINDS[kind].title} ${title}`,
    body: `${fence}text\n${text.split("\n").map(wrapped).join("\n")}\n${fence}\n\nApp ${app} · Windows ${windows}\n\n_Sent from the app's FEEDBACK window._`,
    labels: [KINDS[kind].label]
  };
}

/** An IPv6 home has a whole /64: it counts as one address. */
export function sender(address) {
  if (!address.includes(":")) return address;
  const [head, tail] = address.split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const zeros = tail === undefined ? 0 : Math.max(0, 8 - left.length - right.length);
  return [...left, ...Array(zeros).fill("0"), ...right].slice(0, 4).map((part) => part.replace(/^0+(?=.)/, "")).join(":");
}
