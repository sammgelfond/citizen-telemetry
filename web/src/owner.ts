import { mount } from "svelte";
import OwnerPage from "./OwnerPage.svelte";
import "./fonts/fonts.css";
import "./app.css";
import "./owner.css";

// The owner's page of the gallery (gallery/src/page.mjs). Its plain stop switches stay there until the data came.
async function start() {
  const address = location.pathname;
  const answer = await fetch(`${address}/all`);
  if (!answer.ok) return;
  const first = await answer.json();
  const target = document.getElementById("owner")!;
  target.replaceChildren();
  mount(OwnerPage, { target, props: { address, first } });
}
void start();
