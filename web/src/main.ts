import { mount } from "svelte";
import App from "./App.svelte";
import HudView from "./HudView.svelte";
import StreamCardView from "./StreamCardView.svelte";
import StreamSummaryView from "./StreamSummaryView.svelte";
import { hudIdFromSearch } from "./huds";
import "./fonts/fonts.css";
import "./app.css";

// A HUD window (`?hud=ID`, opened by hud_windows.py) shows only its HUD, over a see-through page.
const hudId = hudIdFromSearch(location.search);
const target = document.getElementById("app")!;

if (location.pathname === "/card") {
  // The card for a stream, in a browser source of OBS (stream_card.rs, on a port of its own).
  mount(StreamCardView, { target });
} else if (location.pathname === "/summary") {
  mount(StreamSummaryView, { target });
} else if (hudId) {
  document.documentElement.classList.add("hud-window");
  mount(HudView, { target, props: { hudId } });
} else {
  mount(App, { target });
}
