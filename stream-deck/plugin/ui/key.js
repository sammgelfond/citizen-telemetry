/* The settings of a key: one list, sent by the plugin (keys.ts), which has it from the app. */
const pick = document.getElementById("pick");
const hint = document.getElementById("hint");

const HINTS = {
  offline: "Open Citizen Telemetry, then turn on SETTINGS → STREAM DECK.",
  version: "Update Citizen Telemetry and this plugin: they are not made for each other.",
  button: "The buttons of your COCKPIT. Add or change them in Citizen Telemetry: this list follows.",
  value: "The ready-made screens, then those of your COCKPIT. For another value, add a screen there (INSERT → SCREENS)."
};

window.connectElgatoStreamDeckSocket = (port, uuid, registerEvent, _info, actionInfo) => {
  const { action, context, payload } = JSON.parse(actionInfo);
  const kind = action.endsWith(".value") ? "value" : "button";
  let settings = payload.settings ?? {};
  const socket = new WebSocket(`ws://127.0.0.1:${port}`);
  // As in the docs: the page speaks with its own identifier.
  const send = (event, content) => socket.send(JSON.stringify({ event, action, context: uuid, payload: content }));
  document.getElementById("what").textContent = kind === "value" ? "Value" : "Button";

  function show({ status, groups }) {
    hint.textContent = HINTS[status] ?? HINTS[kind];
    hint.className = status === "online" ? "" : "problem";
    pick.disabled = status !== "online";
    const known = groups.some((group) => group.choices.some((choice) => choice.id === settings.pick));
    const first = new Option(settings.pick ? `${settings.name ?? "?"} (not in this cockpit)` : `Pick a ${kind}`, settings.pick ?? "");
    first.disabled = true;
    pick.replaceChildren(
      ...(known ? [] : [first]),
      ...groups.map((group) => {
        const list = document.createElement("optgroup");
        list.label = group.label;
        list.append(...group.choices.map((choice) => new Option(choice.name, choice.id)));
        return list;
      })
    );
    pick.value = settings.pick ?? "";
  }

  pick.onchange = () => {
    settings = { pick: pick.value, name: pick.selectedOptions[0].text };
    send("setSettings", settings);
  };
  socket.onopen = () => {
    socket.send(JSON.stringify({ event: registerEvent, uuid }));
    send("sendToPlugin", { type: "ready" });
  };
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (message.event === "sendToPropertyInspector") show(message.payload);
    if (message.event === "didReceiveSettings") settings = message.payload.settings ?? {};
  };
};
