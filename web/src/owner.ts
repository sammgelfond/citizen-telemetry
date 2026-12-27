import { mount } from "svelte";
import OwnerPanel from "./OwnerPanel.svelte";
import "./fonts/fonts.css";
import "./app.css";

// The owner's pages of the gallery (gallery/src/page.mjs). They work the same if this fails.

// One panel, HUD or widget: it is in the page, and its simple drawing leaves its place.
const held = document.getElementById("panel");
if (held) {
  mount(OwnerPanel, { target: document.getElementById("real")!, props: { panel: JSON.parse(held.textContent!) } });
  document.getElementById("simple")!.hidden = true;
}

// The list: each picture is asked for and drawn when it comes near the screen.
const near = new IntersectionObserver((seen) => {
  for (const { target, isIntersecting } of seen) {
    if (!isIntersecting) continue;
    near.unobserve(target);
    void draw(target as HTMLElement);
  }
}, { rootMargin: "300px" });
async function draw(target: HTMLElement) {
  const answer = await fetch(target.dataset.panel!);
  if (answer.ok) mount(OwnerPanel, { target, props: { panel: await answer.json(), first: true } });
}
document.querySelectorAll(".thumb").forEach((thumb) => near.observe(thumb));
