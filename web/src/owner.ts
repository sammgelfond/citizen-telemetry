import { mount } from "svelte";
import OwnerPanel from "./OwnerPanel.svelte";
import "./fonts/fonts.css";
import "./app.css";

// The owner's page of the panel gallery (gallery/src/page.mjs): the panel is in the page, and its simple drawing stays if this fails.
const target = document.getElementById("real")!;
mount(OwnerPanel, { target, props: { panel: JSON.parse(document.getElementById("panel")!.textContent!) } });
document.getElementById("simple")!.hidden = true;
