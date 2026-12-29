<script lang="ts" module>
  /** "NOT NOW" to putting in the account what was sent before it, kept while the app runs. */
  let later = false;

  /** What the last one showed: the server is not asked again each time the player goes to another tab and back. */
  interface Kept {
    list: GalleryList;
    at: number;
    connected: boolean;
    what: What;
    kind: Kind | "ALL";
    sort: Sort;
    find: string;
    every: boolean;
    share: { mineId: string; about: string; by: string; mineKind: Kind; updating: Sent | null } | null;
    /** The dashboard being tried in its tab, and whether its own page was open: BACK comes back to it. */
    tried: { id: string; open: boolean } | null;
  }
  let kept: Kept | null = null;
  const KEPT_MS = 10 * 60_000;
</script>

<script lang="ts">
  import { onDestroy, onMount, setContext, untrack } from "svelte";
  import { PROBLEMS, askAccount, type AccountStatus } from "./account";
  import AccountBox from "./AccountBox.svelte";
  import { appTheme } from "./appThemes";
  import AccountDialog from "./AccountDialog.svelte";
  import { CARD_DATA, type CardData } from "./cards";
  import { gridOf, pageLayout, themeLabel, type CockpitButton, type CockpitPanel, type ThemeName } from "./cockpit";
  import {
    ANSWERS, changesOf, CHECKS, checkText, countText, dashboardOfShape, doesTag, forGallery, hasSomething, hudOfShape, inSentence, KINDS, kindsFor, makerText, MAX_ABOUT, MAX_AT_ONCE, MAX_BY, NAMES, newerPanels, newsText, parseAnswer, pressesOf,
    REASONS, REPORTS, RISK_TITLES, riskTag, riskText, SENT_STATUS, shapeOfDashboard, shapeOfHud, shapeOfTemplate, shapeOfTheme, shownPanels, showsOf, templateOfShape, themeKind, themeOfShape, UPDATED, widgetKind, whatOf, WHATS, whenShows, WORDS,
    type Answer, type GalleryList, type Kind, type Maker, type Mark, type PanelShelf, type Press, type Sent, type Shape, type SharedPanel, type Sort, type What
  } from "./gallery";
  import { BACK_NAMES, freshName, MAX_DASHBOARDS, NO_DASHBOARDS, parseDashboards, partsOf, type Dashboard, type Dashboards } from "./dashboards";
  import { wordsOf } from "./dashboards/pieces";
  import { VIEW_NAMES } from "./dashboardViews";
  import { sampleCardData } from "./hudSample";
  import { freshId, hudIds, MAX_HUDS, newHudPlace, parseHuds, parseScreens, type Hud } from "./huds";
  import { OURS } from "./ours";
  import SharedPicture from "./SharedPicture.svelte";
  import { MAX_TEMPLATE_NAME, MAX_USER_TEMPLATES, parseUserTemplates, templateFrom, type UserTemplate } from "./templates";
  import ThemeFrame from "./ThemeFrame.svelte";
  import { themeProblems } from "./themeMaker";
  import { lookText, MAX_THEMES, parseThemes, type MadeTheme } from "./themeShapes";
  import { themeTrial } from "./themeTrial";

  /**
   * The GALLERY (PC only): cockpit panels, HUDs, dashboards, widgets and app themes to add to one's own, and one's own to share. Ours come
   * first and with the app; the players' are read from our server.
   */
  let { first = null, toShare = null, cockpit, account, oncloudsave, hudsAvailable, here, format, fields, enumLabels, back, cansee, onsee, ontry = null, onclose }: {
    /** What it opens on; null: what it showed last. */
    first?: What | null;
    /** The player's own it opens SHARE MINE on, one of `first`. */
    toShare?: string | null;
    /** The cockpit's own panels. */
    cockpit: PanelShelf;
    /** The state's `account`; null until the app says. */
    account: AccountStatus | null;
    /** Opens SETTINGS → CLOUD SAVE; null in a window without SETTINGS. */
    oncloudsave: (() => void) | null;
    /** This app can open HUDs over the game. */
    hudsAvailable: boolean;
    here: CardData["here"];
    format: (value: unknown) => string;
    /** The names of the game's values, for when a HUD shows. */
    fields: { path: string; label: string }[];
    enumLabels: Record<string, string>;
    /** Where the player came from for one of `first`: BACK TO it, and adding one leads there. Null: they are only looking. */
    back: string | null;
    /** Whether this window can show one of the player's own, and does it; `added`: its name, when it was just added. */
    cansee: (what: What) => boolean;
    onsee: (what: What, id: string, added?: string) => void;
    /** Shows a dashboard in its tab, on the real values, until the player keeps it or comes back. */
    ontry?: ((dashboard: Dashboard, keep: (dashboard: Dashboard) => Promise<string>) => void) | null;
    onclose: () => void;
  } = $props();

  const sample = $derived(sampleCardData(here));
  setContext(CARD_DATA, {
    get data(): CardData {
      return sample;
    }
  });

  let view = $state<"list" | "panel" | "share" | "answer">("list");
  let what = $state<What>(untrack(() => first ?? kept?.what ?? "panel"));
  let list = $state.raw<GalleryList | null>(null);
  let problem = $state("");
  let reading = $state(false);
  let kind = $state<Kind | "ALL">("ALL");
  let sort = $state<Sort>("MOST ADDED");
  let find = $state("");
  let working = $state(false);

  const said = (error: unknown) => (error instanceof Error ? error.message : String(error));
  async function call(path: string, body?: unknown): Promise<Record<string, unknown>> {
    const response = await fetch(path, body === undefined
      ? { cache: "no-store" }
      : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : `Request failed (${response.status}).`);
    return data;
  }
  const ask = (path: string, body?: unknown) => call(`/api/gallery${path}`, body);

  // --- what the player has already -------------------------------------------------------------------------------------

  let huds = $state.raw<Hud[]>([]);
  let templates = $state.raw<UserTemplate[]>([]);
  let themes = $state.raw<MadeTheme[]>([]);
  let dashboards = $state.raw<Dashboards>(NO_DASHBOARDS);
  /** Another window may have changed them. */
  const readHuds = async () => (huds = parseHuds(await call("/api/huds")));
  const readTemplates = async () => (templates = parseUserTemplates(await call("/api/templates")));
  const readDashboards = async () => (dashboards = parseDashboards(await call("/api/dashboards")));
  const readThemes = async () => (themes = parseThemes(await call("/api/themes")));
  /** A new one without `id`; the answer is its identifier. */
  async function writeTheme(theme: Omit<MadeTheme, "id">, id: string | null): Promise<string> {
    const data = await call("/api/themes", { theme: { ...theme, id } });
    themes = parseThemes(data);
    return String(data.id);
  }
  const writeHuds = async (next: Hud[]) => (huds = parseHuds(await call("/api/huds", { huds: next })));
  const writeDashboards = async (next: Dashboard[]) => (dashboards = parseDashboards(await call("/api/dashboards", { ...dashboards, dashboards: next })));
  const writeTemplates = async (next: UserTemplate[]) => (templates = parseUserTemplates(await call("/api/templates", { templates: next })));

  const own = $derived<Record<What, Shape[]>>({ panel: cockpit.panels, hud: huds.map(shapeOfHud), dashboard: dashboards.dashboards.map(shapeOfDashboard), widget: templates.map(shapeOfTemplate), theme: themes.map(shapeOfTheme) });
  const ownIds = $derived(new Set(WHATS.flatMap((one) => own[one].map((shape) => shape.id))));
  /** Why nothing more can be added. */
  const full = $derived<Record<What, { title: string; text: string } | null>>({
    panel: null,
    hud: huds.length >= MAX_HUDS ? { title: `You have ${MAX_HUDS} HUDs, the most there can be`, text: "Delete one in HUDS, then come back." } : null,
    dashboard: dashboards.dashboards.length >= MAX_DASHBOARDS ? { title: `You have ${MAX_DASHBOARDS} dashboards, the most there can be`, text: "Delete one in DASHBOARD → DASHBOARDS ▾, then come back." } : null,
    widget: templates.length >= MAX_USER_TEMPLATES ? { title: `You have ${MAX_USER_TEMPLATES} templates, the most there can be`, text: "Delete some in INSERT → MINE, then come back." } : null,
    theme: themes.length >= MAX_THEMES ? { title: `You have ${MAX_THEMES} themes, the most there can be`, text: "Delete one in SETTINGS → APPEARANCE, then come back." } : null
  });
  const sureFull = (one: What) => {
    if (full[one]) throw new Error(`${full[one].title}. ${full[one].text}`);
  };

  type Done = { id: string } | { error: string };
  async function addOwn(shape: Shape): Promise<Done> {
    const sort = whatOf(shape);
    if (sort === "panel") return cockpit.add(shape);
    if (sort === "theme") {
      await readThemes();
      sureFull(sort);
      return { id: await writeTheme(themeOfShape(shape), null) };
    }
    if (sort === "dashboard") {
      await readDashboards();
      sureFull(sort);
      const mine = dashboards.dashboards;
      const one = dashboardOfShape(shape, freshId("dash", new Set(mine.map(({ id }) => id))));
      await writeDashboards([...mine, { ...one, name: freshName(one.name, mine) }]);
      return { id: one.id };
    }
    if (sort === "hud") {
      await readHuds();
      sureFull(sort);
      const hud = hudOfShape(shape, hudIds(huds));
      // Over the game at once, where no other one is.
      const place = newHudPlace(hud, huds.filter((one) => one.shown), parseScreens(await call("/api/huds/screens").catch(() => null)));
      await writeHuds([...huds, { ...hud, shown: hudsAvailable, ...(place ?? {}) }]);
      return { id: hud.id };
    }
    await readTemplates();
    sureFull(sort);
    const template = templateOfShape(shape, freshId("tpl", new Set(templates.map((one) => one.id))));
    await writeTemplates([...templates, template]);
    return { id: template.id };
  }

  /** In the place of the player's own with the same identifier; a HUD stays where it is on the screen. */
  async function putOwn(shape: Shape): Promise<boolean> {
    const sort = whatOf(shape);
    if (sort === "panel") return cockpit.put(shape);
    if (sort === "theme") {
      await writeTheme(themeOfShape(shape), shape.id);
      return true;
    }
    if (sort === "hud") {
      await readHuds();
      await writeHuds(huds.map((one) => (one.id === shape.id ? { ...hudOfShape(shape, hudIds(huds)), id: one.id, shown: one.shown, x: one.x, y: one.y } : one)));
    } else if (sort === "dashboard") {
      await readDashboards();
      // Whether its screens change by themselves is the player's.
      await writeDashboards(dashboards.dashboards.map((one) => (one.id === shape.id ? { ...dashboardOfShape(shape), auto: one.auto } : one)));
    } else {
      await readTemplates();
      await writeTemplates(templates.map((one) => (one.id === shape.id ? templateOfShape(shape, one.id) : one)));
    }
    return true;
  }

  async function replaceOwn(mine: Shape, next: Shape): Promise<{ old: Shape; file: string } | { error: string }> {
    const sort = whatOf(next);
    if (sort === "panel") return cockpit.replace(mine.id, next);
    let file = "";
    if ((sort === "hud" || sort === "dashboard") && mine.buttons.length > 0) file = String((await call(`/api/${sort}s/export`, { id: mine.id })).file);
    await putOwn({ ...next, id: mine.id });
    return { old: mine, file };
  }

  async function removeOwn(sort: What, id: string): Promise<boolean> {
    if (sort === "panel") return cockpit.remove(id);
    if (sort === "theme") {
      themes = parseThemes(await call("/api/themes/delete", { id }));
      return true;
    }
    if (sort === "hud") {
      await readHuds();
      await writeHuds(huds.filter((one) => one.id !== id));
    } else if (sort === "dashboard") {
      await readDashboards();
      await writeDashboards(dashboards.dashboards.filter((one) => one.id !== id));
    } else {
      await readTemplates();
      await writeTemplates(templates.filter((one) => one.id !== id));
    }
    return true;
  }

  // --- the list ------------------------------------------------------------------------------------------------------------

  /** Only the favourites, only what the player hid, or only what has a new version. */
  let only = $state<Mark | "newer" | null>(null);
  /** Only what this maker made. */
  let maker = $state.raw<Maker | null>(null);

  const marks = $derived(list?.marks ?? {});
  /** Ours come with the app: the server only says how often they were added. */
  const OUR_SHAPES = new Map(OURS.map(({ panel, shape }) => [panel.id, shape]));
  const entries = $derived.by(() => {
    const told = new Map(list?.panels.map((panel) => [panel.id, panel]));
    return [...OURS.map(({ panel }) => ({ ...panel, added: told.get(panel.id)?.added ?? 0 })), ...(list?.panels ?? []).filter(({ id }) => !OUR_SHAPES.has(id))].filter((panel) => panel.what === what);
  });
  const marked = (mark: Mark) => entries.filter((panel) => marks[panel.id] === mark).length;
  /** Those of the gallery the player has. */
  const haveIds = $derived(new Set(Object.entries(list?.added ?? {}).filter(([, id]) => ownIds.has(id)).map(([id]) => id)));
  const newer = $derived(list ? newerPanels({ ...list, panels: entries }, haveIds) : new Set<string>());
  const shown = $derived(shownPanels(entries, { kind, find, sort, marks, only, newer, maker }));
  /** In our order; one this app does not know yet comes last. */
  const PLACES = new Map(OURS.map(({ panel }, index) => [panel.id, index]));
  const ours = $derived(shown.filter((panel) => panel.ours).sort((a, b) => (PLACES.get(a.id) ?? OURS.length) - (PLACES.get(b.id) ?? OURS.length)));
  const theirs = $derived(shown.filter((panel) => !panel.ours));
  /** The player's own choices or one maker: only what is there. */
  const narrowed = $derived(only !== null || maker !== null);
  const filtered = $derived(narrowed || kind !== "ALL" || find.trim() !== "");
  /** All of ours, or one row: the players' are then in sight. */
  let every = $state(false);
  let wide = $state(0);
  /** The cards of one row, as `.cards` lays them out. */
  const across = $derived(Math.max(1, Math.floor((wide + 14) / (330 + 14))));

  function choose(next: What) {
    if (next === what) return;
    [what, kind, find, only, maker, every] = [next, "ALL", "", null, null, false];
    justHidden = toast = null;
  }

  let readAt = 0;
  // Without them, the gallery still opens: it only does not say what is here already.
  const readOwn = () => void Promise.allSettled([readHuds(), readDashboards(), readTemplates(), readThemes()]);

  /** Until the server answers, and when it does not: what the player has of ours. */
  const readKept = () => ask("/kept").then((found) => (list ??= { open: false, sends: false, panels: [], mine: [], marks: {}, added: {}, versions: {}, ...found }), () => undefined);

  async function load() {
    problem = "";
    reading = true;
    readOwn();
    if (!list) void readKept();
    try {
      const before = new Map(list?.panels.map((panel) => [panel.id, panel.version]));
      list = (await ask("")) as GalleryList;
      readAt = Date.now();
      drawAgain(list.panels.filter((panel) => before.has(panel.id) && before.get(panel.id) !== panel.version).map((panel) => panel.id));
    } catch (error) {
      if (!list?.open) problem = said(error);
    } finally {
      reading = false;
    }
  }
  onMount(() => {
    const last = kept;
    if (last?.list.open && last.connected === (account?.connected ?? false) && Date.now() - last.at < KEPT_MS) {
      [list, readAt] = [last.list, last.at];
      readOwn();
    } else void load();
    if (toShare) void (what === "dashboard" ? readDashboards() : readThemes()).then(() => (mineId = toShare), () => undefined).then(share);
    else if (last && (!first || last.tried)) {
      [kind, sort, find, every] = [last.kind, last.sort, last.find, last.every];
      const tried = last.tried?.open && entries.find(({ id }) => id === last.tried?.id);
      if (tried) open(tried);
      if (last.share) {
        ({ mineId, about, by, mineKind, updating } = last.share);
        view = "share";
      }
    }
  });
  onDestroy(() => {
    if (list) kept = { list, at: readAt, connected: account?.connected ?? false, what, kind, sort, find, every, share: view === "share" ? { mineId, about, by, mineKind, updating } : null, tried };
  });

  // --- the player's favourites, and what they hid ------------------------------------------------------------------------

  /** The last one hidden from the list, to bring it back at once, still a favourite if it was one. */
  let justHidden = $state.raw<{ panel: SharedPanel; before: Mark | null } | null>(null);

  async function setMark(panel: SharedPanel, mark: Mark | null) {
    if (working) return;
    working = true;
    failed = "";
    const before = marks[panel.id] ?? null;
    try {
      await ask("/mark", { id: panel.id, mark });
      if (list) {
        const { [panel.id]: _, ...others } = list.marks;
        list = { ...list, marks: mark ? { ...others, [panel.id]: mark } : others };
      }
      justHidden = mark === "hidden" ? { panel, before } : null;
      if (only === "newer" ? newer.size === 0 : only && marked(only) === 0) only = null;
    } catch (error) {
      failed = said(error);
    } finally {
      working = false;
    }
  }

  // --- the panels themselves, read when their card comes near the screen -------------------------------------------------

  let drawings = $state.raw<Record<string, Shape>>(Object.fromEntries(OUR_SHAPES));
  /** Asked for already; one the app did not take stays without a picture. */
  let missing = $state.raw<Set<string>>(new Set());
  const asked = new Set<string>();
  let waiting: string[] = [];

  async function readDrawings() {
    const ids = waiting.splice(0, MAX_AT_ONCE);
    if (ids.length === 0) return;
    let found: Record<string, Shape> = {};
    try {
      found = (await ask(`/panels?ids=${ids.join(",")}`)).panels as Record<string, Shape>;
    } catch {
      // Asked again when the card is seen again.
      ids.forEach((id) => asked.delete(id));
    }
    drawings = { ...drawings, ...found };
    missing = new Set([...missing, ...ids].filter((id) => !drawings[id]));
    void readDrawings();
  }
  function want(id: string) {
    if (asked.has(id) || OUR_SHAPES.has(id)) return;
    asked.add(id);
    waiting.push(id);
    if (waiting.length === 1) window.setTimeout(readDrawings, 60);
  }
  /** Those their maker changed since. */
  function drawAgain(ids: string[]) {
    if (ids.length === 0) return;
    drawings = Object.fromEntries(Object.entries(drawings).filter(([id]) => !ids.includes(id)));
    missing = new Set([...missing].filter((id) => !ids.includes(id)));
    ids.forEach((id) => asked.delete(id));
    ids.filter((id) => near.has(id)).forEach(want);
  }
  /** Draws a card only near the screen: a page of widgets each. */
  let near = $state.raw<Set<string>>(new Set());
  function seen(node: HTMLElement, id: string) {
    const observer = new IntersectionObserver(
      ([entry]) => {
        const next = new Set(near);
        if (entry.isIntersecting) next.add(id);
        else next.delete(id);
        near = next;
        if (entry.isIntersecting) want(id);
      },
      { rootMargin: "300px" }
    );
    observer.observe(node);
    return { destroy: () => observer.disconnect() };
  }

  // --- one of them ----------------------------------------------------------------------------------------------------------

  let one = $state.raw<SharedPanel | null>(null);
  let page = $state(0);
  let toast = $state.raw<
    | { kind: "added"; item: SharedPanel; id: string; before: Had | null }
    | { kind: "replaced"; item: SharedPanel; old: Shape; file: string; before: Had }
    | { kind: "widget"; template: UserTemplate; from: string }
    | { kind: "kept" } | { kind: "reported" } | null
  >(null);
  /** The player's own before a new version came: its identifier among theirs, and which version it was. */
  type Had = { panel: string; version: number };
  /** The player's beside the gallery's; `side`: the one in the picture. */
  let comparing = $state(false);
  let side = $state<"new" | "mine">("new");
  /** A HUD in its real size on a screen, or close, where one widget can be picked. */
  let closeUp = $state(false);
  /** The panel's theme a widget is shown in. */
  let theme = $state<ThemeName>("standard");
  const WIDGET_THEMES: readonly ThemeName[] = ["standard", "military", "holo", "luxury", "starfighter", "fast-jet"];
  let failed = $state("");
  let reporting = $state(false);
  let why = $state(REPORTS[0].id);

  const drawing = $derived(one ? drawings[one.id] : undefined);
  const mine = $derived(one && list ? (own[one.what].find((shape) => shape.id === list!.added[one!.id]) ?? null) : null);
  const changes = $derived(comparing && mine && drawing ? changesOf(mine, drawing) : []);
  const pictured = $derived(comparing && side === "mine" ? mine : drawing);
  const pages = $derived(pictured && whatOf(pictured) === "panel" ? pageLayout(pictured.buttons, gridOf(pictured)).length : 0);
  const presses = $derived(drawing ? pressesOf(drawing) : []);
  const dangers = $derived(presses.filter((press) => press.risk));
  const added = $derived(one !== null && haveIds.has(one.id));
  /** The colours of a widget's value, each with where it starts. */
  const bands = $derived(drawing && one?.what === "widget" && drawing.buttons[0].type === "display" ? (drawing.buttons[0].display.thresholds ?? []) : []);

  const showsText = (shape: Shape) => (shape.hud ? whenShows(shape.hud.show, fields, enumLabels) : "");
  const showsWhen = (shape: Shape) => inSentence(showsText(shape));

  /** The widget picked in the picture, to keep it alone. */
  let pickedId = $state<string | null>(null);
  let keepName = $state("");
  /** Those kept since the gallery opened. */
  let keptWidgets = $state.raw<Set<string>>(new Set());
  const picked = $derived(drawing && pictured === drawing ? (drawing.buttons.find((button) => button.id === pickedId) ?? null) : null);
  const pickedPresses = $derived(picked ? pressesOf({ buttons: [picked] }) : []);
  const keptAs = (button: CockpitButton) => `${one?.id} ${one?.version} ${button.id}`;

  function pick(id: string | null) {
    pickedId = id;
    keepName = "";
  }

  /** One thing at a time; why it did not work is said on the page. */
  async function run(work: () => Promise<void>) {
    if (working) return;
    working = true;
    failed = "";
    try {
      await work();
    } catch (error) {
      failed = said(error);
    } finally {
      working = false;
    }
  }

  /** One widget of a panel or a HUD in INSERT → MINE, without the rest. */
  const keepOne = () => run(async () => {
    if (!drawing || !picked) return;
    const from = keptAs(picked);
    await readTemplates();
    sureFull("widget");
    const grid = gridOf(drawing);
    // Its size is the place it takes there, even when placed automatically.
    const place = pageLayout(drawing.buttons, grid).flat().find((item) => item.button.id === picked.id)?.pos ?? null;
    const template = templateFrom(picked, place, grid, keepName.trim() || picked.label.trim() || "My widget", freshId("tpl", new Set(templates.map((item) => item.id))));
    await writeTemplates([...templates, template]);
    toast = { kind: "widget", template, from };
    keptWidgets = new Set([...keptWidgets, from]);
  });

  const dropOne = (template: string, from: string) => run(async () => {
    await removeOwn("widget", template);
    toast = null;
    keptWidgets = new Set([...keptWidgets].filter((widget) => widget !== from));
  });

  function go(next: typeof view) {
    view = next;
    failed = "";
    toast = null;
    justHidden = null;
    reporting = false;
    told = "";
    pick(null);
    if (next === "list") void load();
    window.scrollTo(0, 0);
  }

  function seeMaker(panel: SharedPanel) {
    [maker, kind, find, only] = [{ by: panel.by, ours: panel.ours }, "ALL", "", null];
    go("list");
  }

  function open(panel: SharedPanel) {
    one = panel;
    page = 0;
    closeUp = false;
    want(panel.id);
    comparing = newer.has(panel.id);
    side = "new";
    go("panel");
  }

  const wear = async (id: string) => String((await call("/api/app-theme", { theme: id })).theme);

  /** On the whole app, until the player keeps it or puts theirs back. */
  function tryOn(panel: SharedPanel, shape: Shape | undefined) {
    if (!shape?.look) return;
    themeTrial.set({
      title: panel.title, by: panel.by, text: lookText({ ...shape.look, id: "trial" }),
      keep: async () => {
        try {
          const before = had(panel.id);
          if (before) return { worn: await wear(before.panel) };
          const done = await addOwn(shape);
          if ("error" in done) return done;
          await has(panel.id, { panel: done.id, version: panel.version });
          return { worn: await wear(done.id) };
        } catch (error) {
          return { error: said(error) };
        }
      }
    });
  }

  let tried: Kept["tried"] = null;
  /** A dashboard in its tab. Taken there, in the colour the player gave it, it is theirs as from here. */
  function tryDashboard(panel: SharedPanel, shape: Shape | undefined) {
    if (!shape?.dash || !ontry) return;
    tried = { id: panel.id, open: one !== null };
    ontry(dashboardOfShape(shape), async (taken) => {
      const done = await addOwn({ ...shape, buttons: taken.buttons });
      if ("error" in done) throw new Error(done.error);
      if (kept) kept.tried = null;
      await has(panel.id, { panel: done.id, version: panel.version });
      return done.id;
    });
  }

  /** Which one is among the player's own now, here and in the app's file. */
  async function has(id: string, had: Had) {
    if (list) list = { ...list, added: { ...list.added, [id]: had.panel }, versions: { ...list.versions, [id]: had.version } };
    // It is there whatever the app says.
    await ask("/added", { id, ...had }).catch(() => {});
  }
  const had = (id: string): Had | null => (haveIds.has(id) && list ? { panel: list.added[id], version: list.versions[id] ?? 0 } : null);
  /** The player's own of it. One of ours may have come without the gallery (the first cockpit, the HUDs before 2.12.0): it has its name. */
  const mineOf = (panel: SharedPanel): string | null =>
    had(panel.id)?.panel ?? (panel.ours ? own[panel.what].find(({ title }) => title === panel.title || title === `${panel.title} HUD`)?.id : undefined) ?? null;

  /** Saving takes a moment: the player may be back in the list, or on another one, when it ends. */
  const stillOn = (item: SharedPanel) => (view === "panel" ? one?.id === item.id : view === "list" && what === item.what);

  const replace = () => run(async () => {
    if (!one || !drawing || !mine) return;
    const item = one;
    const before = had(item.id)!;
    const done = await replaceOwn(mine, drawing);
    if ("error" in done) throw new Error(done.error);
    await has(item.id, { panel: before.panel, version: item.version });
    if (!stillOn(item)) return;
    toast = { kind: "replaced", item, ...done, before };
    comparing = false;
  });

  const keepMine = () => run(async () => {
    if (!one) return;
    const { id, version } = one;
    await ask("/keep", { id, version });
    if (list) list = { ...list, versions: { ...list.versions, [id]: version } };
    toast = { kind: "kept" };
    comparing = false;
  });

  const add = (item: SharedPanel, shape: Shape | undefined) => run(async () => {
    if (!shape) return;
    const before = had(item.id);
    const on = view;
    const done = await addOwn(shape);
    if ("error" in done) throw new Error(done.error);
    const told = has(item.id, { panel: done.id, version: item.version });
    if (view !== on || !stillOn(item)) return told;
    // They came for one of these: back where they were, with it.
    if (back && first === item.what && cansee(item.what)) return onsee(item.what, done.id, item.title);
    toast = { kind: "added", item, id: done.id, before };
    comparing = false;
    await told;
  });

  const undo = () => run(async () => {
    const last = toast;
    if (last?.kind !== "added" && last?.kind !== "replaced") return;
    const { item } = last;
    const done = last.kind === "added" ? await removeOwn(item.what, last.id) : await putOwn(last.old);
    if (!done) return;
    if (last.before) await has(item.id, last.before);
    if (!stillOn(item)) return;
    toast = null;
    comparing = newer.has(item.id);
    side = "new";
  });

  const report = () => run(async () => {
    if (!one) return;
    const id = one.id;
    try {
      await ask("/report", { id, why });
      toast = { kind: "reported" };
      if (list) list = { ...list, marks: { ...list.marks, [id]: "hidden" } };
    } finally {
      reporting = false;
    }
  });

  // --- share ----------------------------------------------------------------------------------------------------------------

  let mineId = $state("");
  let about = $state("");
  let mineKind = $state<Kind>("FLYING");
  let by = $state("");
  let answer = $state.raw<Answer | null>(null);
  /** The one already sent that this is a new version of. */
  let updating = $state.raw<Sent | null>(null);
  const isThere = (sent: Sent) => sent.status !== null && sent.status !== "gone";
  /** The one chosen was sent already: a new version is most often what is wanted. */
  const already = $derived(updating ? null : (list?.mine.find((sent) => sent.panel === mineId && isThere(sent)) ?? null));

  /** The first of the player's own with something in it. */
  function chooseMine(next: What) {
    what = next;
    page = 0;
    updating = null;
    mineId = (own[next].find(hasSomething) ?? own[next][0])?.id ?? "";
    mineKind = KINDS[next][0];
    about = "";
  }

  function share() {
    // The one chosen before stays, with what was written about it.
    if (!own[what].some((shape) => shape.id === mineId)) chooseMine(what);
    page = 0;
    updating = null;
    half = "send";
    go("share");
  }

  function update(sent: Sent) {
    [what, kind] = [sent.what, "ALL"];
    updating = sent;
    half = "send";
    told = "";
    page = 0;
    mineId = (own[what].find((shape) => shape.id === sent.panel) ?? own[what].find(hasSomething))?.id ?? "";
    [about, by, mineKind] = [sent.about ?? "", sent.by ?? "", sent.kind ?? KINDS[what][0]];
    failed = "";
    window.scrollTo(0, 0);
  }
  const sharing = $derived(own[what].find((shape) => shape.id === mineId) ?? null);
  const ready = $derived(sharing && forGallery(sharing));
  const readyPages = $derived(ready && what === "panel" ? pageLayout(ready.panel.buttons, gridOf(ready.panel)).length : 0);
  /** Without its picture, a widget is another one. */
  const pictureInIt = $derived(what === "widget" && ready !== null && ready.left.length > 0);
  /** The robot would not take it: said here first. */
  const unreadable = $derived(ready?.panel.look ? themeProblems(ready.panel.look.colors) : []);
  const sendable = $derived(ready !== null && hasSomething(ready.panel) && !pictureInIt && unreadable.length === 0);
  /** A widget's kind is found, never asked, and so is a theme's. */
  const kindSent = $derived<Kind>(ready?.panel.look ? themeKind(ready.panel.look) : what === "widget" && ready?.panel.buttons.length ? widgetKind(ready.panel.buttons[0]) : mineKind);
  const kindChoices = $derived(kindsFor(what, sharing));
  $effect(() => {
    if (view === "share" && !kindChoices.includes(mineKind)) mineKind = kindChoices[0];
  });

  const send = () => run(async () => {
    if (!ready || !sendable) return;
    const told = parseAnswer(await ask("/share", { panel: ready.panel, kind: kindSent, about, by, update: updating?.id ?? null }), what);
    if (!told) throw new Error("The gallery's answer could not be read.");
    answer = told;
    go("answer");
    void load();
  });

  const takeBack = (id: string) => run(async () => {
    const sent = list?.mine.find((one) => one.id === id);
    told = "";
    await ask("/take-back", { id });
    if (updating?.id === id) updating = null;
    await load();
    if (sent && sent.status !== "gone" && sent.status !== "refused") told = `${sent.title} is out of the gallery. Players who added it keep it.`;
  });

  // --- what the player shared, from this PC or with their account ---------------------------------------------------------

  let half = $state<"send" | "mine">("send");
  /** What was just done there. */
  let told = $state("");
  let dialog = $state<"connect" | "delete" | null>(null);
  let notNow = $state(later);
  const shares = (count: number) => `${count} ${count === 1 ? "share" : "shares"}`;
  /** Sent from this PC, and not in the account they are connected to. */
  const loose = $derived(account?.connected && list ? list.mine.filter((sent) => sent.here && !sent.tied && isThere(sent)) : []);
  const copyOf = (sent: Sent) => own[sent.what].find((shape) => shape.id === sent.panel) ?? null;
  /** The gallery gives its picture, and the thing itself. */
  const readable = (sent: Sent) => sent.status === "online" || (sent.tied && isThere(sent));

  function seenMine(node: HTMLElement, sent: Sent) {
    return readable(sent) ? seen(node, sent.id) : {};
  }

  const attach = (id: string | null) => run(async () => {
    told = "";
    await ask("/attach", { id });
    await load();
    told = "Done: you will find what you shared on any PC where you connect.";
  });

  function putOff() {
    later = notNow = true;
  }

  /** Their own back on this PC, to use it or to change it. */
  const getBack = (sent: Sent) => run(async () => {
    told = "";
    const found = drawings[sent.id] ?? ((await ask(`/panels?ids=${sent.id}`)).panels as Record<string, Shape>)[sent.id];
    if (!found) throw new Error("It cannot be read now. Try again later.");
    const done = await addOwn(found);
    if ("error" in done) throw new Error(done.error);
    await has(sent.id, { panel: done.id, version: sent.version ?? 0 });
    // The next one added from this picture is another one.
    drawAgain([sent.id]);
    await load();
    told = `${sent.title} is on this PC: you can use it and change it.${sent.what === "panel" && cockpit.editing ? " Press DONE in the editor to keep it." : ""}`;
  });

  // Connected or not any more, here, in SETTINGS or in the browser.
  let was = untrack(() => account?.connected === true);
  $effect(() => {
    const on = account?.connected === true;
    if (on === was) return;
    was = on;
    untrack(() => void follow(on));
  });
  async function follow(on: boolean) {
    await load();
    const far = list?.mine.filter((sent) => !sent.here && isThere(sent)).length ?? 0;
    if (on && far) told = `Your ${shares(far)} from your other PCs ${far === 1 ? "is" : "are"} here.`;
  }

  const SENT: Record<What, { yes: string[]; no: string[] }> = {
    panel: { yes: ["The buttons, their names, keys and colours"], no: ["Your player name, your ship, your settings", "Your own pictures: a panel is shared without them"] },
    hud: { yes: ["What the HUD shows, its colours and its size", "When it shows"], no: ["Your player name, your ship, your settings", "Where it is on your screen, your HUD key", "Your own pictures: a HUD is shared without them"] },
    dashboard: { yes: ["Its instruments and their places", "What is behind them, and the theme it wears"], no: ["Your player name, your ship, your settings", "What your instruments show: everyone sees their own values", "A theme you made, and your own pictures"] },
    widget: { yes: ["The widget: its look, its size, what it shows", "The keys it presses"], no: ["Your player name, your ship, your settings", "The panel it comes from", "Your own pictures: a widget with one cannot be shared"] },
    theme: { yes: ["The 13 colours, the letters, the corners, the background", "Its name"], no: ["Your player name, your ship, your settings", "Any picture or file: a theme has none"] }
  };
</script>

<!-- Back from another window: what the gallery removed or accepted meanwhile. -->
<svelte:window onfocus={() => { if (view === "list") void load(); }}
  onkeydown={(event) => { if (event.key === "Escape" && reporting) { event.preventDefault(); reporting = false; } }} />

{#snippet makerName(panel: SharedPanel)}
  {#if panel.by}<button class="maker" class:ours={panel.ours} title={`Everything by ${panel.by}`} onclick={() => seeMaker(panel)}>{panel.ours ? "★ " : ""}{panel.by}</button>{:else}<span>{makerText(panel)}</span>{/if}
{/snippet}

{#snippet warnings(dangers: Press[], name: "panel" | "button")}
  {#each [...new Set(dangers.map((press) => press.risk))] as risk (risk)}
    {#if risk}
      <div class="warn"><b>⚠ This {name} {RISK_TITLES[risk]}</b>{#each dangers.filter((press) => press.risk === risk) as press, index (index)}<span>{riskText(press)}</span>{/each}</div>
    {/if}
  {/each}
{/snippet}

{#snippet markButtons(panel: SharedPanel, hides = true)}
  {@const mark = marks[panel.id]}
  <button class="button mark star" class:on={mark === "favourite"} disabled={working} aria-pressed={mark === "favourite"} aria-label={`Favourite: ${panel.title}`}
    title={mark === "favourite" ? "Take it out of your favourites" : "Add it to your favourites"} onclick={() => setMark(panel, mark === "favourite" ? null : "favourite")}>{mark === "favourite" ? "★" : "☆"}</button>
  {#if hides || mark === "hidden"}<button class="button mark" disabled={working} aria-label={`${mark === "hidden" ? "Show" : "Hide"} ${panel.title}`}
    title={mark === "hidden" ? "Show it in the gallery again" : "Hide it, on this PC only"} onclick={() => setMark(panel, mark === "hidden" ? null : "hidden")}>{mark === "hidden" ? "SHOW" : "HIDE"}</button>{/if}
{/snippet}

{#snippet addedToast(item: SharedPanel, id: string)}
  {@const sort = item.what}
  <div class="toast" role="status">
    <span>{#if sort === "hud"}{item.title} is in your HUDS. {hudsAvailable && drawings[item.id] ? `It shows ${showsWhen(drawings[item.id])}, and MOVE HUDS puts it where you want.` : "Switch it on there to show it over the game."}
      {:else if sort === "widget"}{item.title} is in INSERT → MINE. Drag it onto any of your panels, as often as you want.
      {:else if sort === "dashboard"}{item.title} is with your dashboards: DASHBOARD → DASHBOARDS ▾.
      {:else if sort === "theme"}{item.title} is with your themes, in SETTINGS → APPEARANCE.
      {:else}{item.title} is in your cockpit. {cockpit.editing ? "Press DONE in the editor to keep it." : "Your other panels did not change."}{/if}</span><span class="grow"></span>
    {#if sort === "theme"}<button class="button accent-button" disabled={working} onclick={() => run(async () => { await wear(id); toast = null; })}>WEAR IT</button>
    {:else if cansee(sort)}<button class="button accent-button" onclick={() => onsee(sort, id)}>SEE IT</button>{/if}
    <button class="button" disabled={working || cockpit.busy} onclick={undo}>UNDO</button>
  </div>
{/snippet}

{#snippet pagePicker(count: number)}
  {#if count > 1}
    <div class="pick" role="group" aria-label="Pages">
      {#each { length: count }, index}<button class:on={page === index} aria-pressed={page === index} onclick={() => { page = index; pick(null); }}>PAGE {index + 1}</button>{/each}
    </div>
  {/if}
{/snippet}

{#snippet whatPicker(names: "many" | "a", choose: (what: What) => void)}
  <div class="whats" role="group" aria-label="What to look at">
    {#each WHATS as name (name)}<button class:on={what === name} aria-pressed={what === name} onclick={() => choose(name)}>{WORDS[name][names]}</button>{/each}
  </div>
{/snippet}

{#snippet whatIShared()}
  {#if account?.problem && !account.connected}
    {@const problem = PROBLEMS[account.problem]}
    <div class="toast warnish" role="alert">
      <span><b>{problem.title}</b> {problem.text}</span><span class="grow"></span>
      <button class="button accent-button" onclick={() => (dialog = "connect")}>{problem.again}</button>
      <button class="button" title="Close" aria-label="Close" onclick={() => void askAccount("cancel", {}).catch(() => {})}>✕</button>
    </div>
  {/if}
  {#if told}
    <div class="toast" role="status"><span>{told}</span><span class="grow"></span><button class="button" onclick={() => (told = "")}>OK</button></div>
  {/if}
  {#if loose.length && !notNow}
    <div class="offer">
      <div><b>Put {loose.length === 1 ? "this share" : `these ${shares(loose.length)}`} in your account?</b><span>{loose.length === 1 ? "It was" : "They were"} sent from this PC before you connected. Nothing changes in the gallery.</span></div>
      <button class="button" onclick={putOff}>NOT NOW</button>
      <button class="button accent-button go" disabled={working} onclick={() => attach(null)}>ADD {loose.length === 1 ? "IT" : `ALL ${loose.length}`}</button>
    </div>
  {/if}
  <div class="detail">
    <div>
      {#if list?.mine.length}
        <ul class="shares">
          {#each list.mine as sent (sent.id)}
            {@const status = sent.status && SENT_STATUS[sent.status]}
            {@const copy = copyOf(sent)}
            {@const drawn = drawings[sent.id] ?? copy}
            <li>
              <!-- Read again once it is readable: put in the account, or accepted. -->
              {#key readable(sent)}
                <div class="shot" use:seenMine={sent}>{#if drawn && (near.has(sent.id) || !readable(sent))}<SharedPicture shape={drawn} {format} />{:else if !readable(sent) || missing.has(sent.id)}<small>NO PICTURE</small>{/if}</div>
              {/key}
              <div class="about-it">
                <b>{sent.title}</b>
                <span class="by"><span class={status ? status.tone : "quiet"}>{status ? status.text : "NO NEWS: THE GALLERY DOES NOT ANSWER"}</span>{#if sent.at !== null && isThere(sent)}{" · "}{newsText({ added: sent.added ?? 0, at: sent.at }, Date.now())}{/if}</span>
                {#if sent.reason}<span class="note">{REASONS[sent.reason]}</span>{/if}
                <div class="tags">
                  <span class="tag gold">{WORDS[sent.what].one}</span>{#if sent.kind}<span class="tag">{sent.kind}</span>{/if}
                  {#if account?.connected && isThere(sent)}<span class="tag" class:good={sent.tied}>{sent.tied ? "✓ IN YOUR ACCOUNT" : "ONLY ON THIS PC"}</span>{/if}
                  {#if !copy}<span class="tag">NOT ON THIS PC</span>{/if}
                </div>
              </div>
              <div class="acts">
                {#if !copy && readable(sent)}<button class="button accent-button" disabled={working || cockpit.busy || full[sent.what] !== null} title={full[sent.what]?.title ?? "Put your own copy back on this PC, to use it or change it"} onclick={() => getBack(sent)}>GET IT HERE</button>
                {:else if isThere(sent)}<button class="button" disabled={working || !list.sends} title="Send a new version of it: it keeps how many times it was added" onclick={() => update(sent)}>UPDATE</button>{/if}
                {#if loose.includes(sent)}<button class="button accent-button" disabled={working} onclick={() => attach(sent.id)}>ADD TO ACCOUNT</button>{/if}
                <button class="button" disabled={working} title={sent.status === "gone" || sent.status === "refused" ? "Take it off this list" : "Take it out of the gallery; players who added it keep it"} onclick={() => takeBack(sent.id)}>{sent.status === "gone" || sent.status === "refused" ? "CLEAR" : "TAKE BACK"}</button>
              </div>
            </li>
          {/each}
        </ul>
      {:else}
        <div class="blank"><b>Nothing here yet</b><span>{account?.connected ? "What you share will be here, on all your PCs." : "What you share from this PC will be here. What your account has comes back when you connect."}</span></div>
      {/if}
    </div>
    {#if account}
      <AccountBox {account} empty={!list?.mine.length} {oncloudsave} onconnect={() => (dialog = "connect")} ondelete={() => (dialog = "delete")}
        onsaid={(text, good) => ([told, failed] = good ? [text, ""] : ["", text])} />
    {/if}
  </div>
{/snippet}

{#snippet card(panel: SharedPanel)}
  {@const drawn = drawings[panel.id]}
  {@const mine = mineOf(panel)}
  <div class="card" use:seen={panel.id}>
    <button class="open" onclick={() => open(panel)}>
      <span class="shot" class:page={what === "dashboard"}>
        {#if drawn && near.has(panel.id)}<SharedPicture shape={drawn} {format} />{:else if missing.has(panel.id)}<small>NO PICTURE</small>{/if}
      </span>
      <span class="text">
        <span class="line"><b>{panel.title}</b></span>
        <span class="about">{panel.about}</span>
        <span class="tags">
          {#if newer.has(panel.id)}<span class="tag new">NEW VERSION</span>{:else if mine}<span class="tag good">{WORDS[panel.what].added}</span>{/if}
          <span class="tag gold">{panel.kind}</span>
          {#if drawn?.hud}<span class="tag">SHOWS: {(showsText(drawn) || "always").toUpperCase()}</span><span class="tag">{drawn.hud.width} × {drawn.hud.height}</span>
          {:else if drawn?.dash}<span class="tag">{VIEW_NAMES[drawn.dash.view]}</span><span class="tag">{BACK_NAMES[drawn.dash.back.kind][0].toUpperCase()}</span>
          {:else if drawn?.size}<span class="tag">{doesTag(drawn)}</span>
          {:else if drawn && !drawn.look}{@const count = pageLayout(drawn.buttons, gridOf(drawn)).length}<span class="tag">{countText(drawn.buttons.length, "WIDGET")} · {countText(count, "PAGE")}</span>{/if}
          {#each panel.risks as risk (risk)}<span class="tag red">{riskTag(risk, panel.what)}</span>{/each}
        </span>
      </span>
    </button>
    <div class="foot"><span class="by who">{@render makerName(panel)}{#if !panel.ours}<span>{newsText(panel, Date.now())}</span>{/if}</span><span class="grow"></span>
      {@render markButtons(panel, !panel.ours)}
      {#if panel.what === "theme"}<button class="button" disabled={!drawn} aria-label={`Try ${panel.title}`} title="On the whole app, until you say no" onclick={() => tryOn(panel, drawn)}>TRY IT</button>
      {:else if panel.what === "dashboard" && ontry && !mine}<button class="button" disabled={!drawn} aria-label={`Try ${panel.title}`} title="In your DASHBOARD tab, on the real values" onclick={() => tryDashboard(panel, drawn)}>TRY IT</button>
      {:else if mine && !newer.has(panel.id) && cansee(panel.what)}<button class="button" aria-label={`See your ${panel.title}`} title="Yours, where you use it" onclick={() => onsee(panel.what, mine)}>SEE MINE</button>
      {:else if !panel.ours}<button class="button" aria-label={`See ${panel.title}`} onclick={() => open(panel)}>SEE IT</button>{/if}
      {#if panel.ours && !mine}<button class="button accent-button" disabled={!drawn || working || cockpit.busy || full[panel.what] !== null} aria-label={`Add ${panel.title}`} title={full[panel.what]?.title ?? (cockpit.busy ? "Your cockpit is being read or saved" : undefined)} onclick={() => add(panel, drawn)}>+ ADD</button>{/if}</div>
  </div>
{/snippet}

<div class="gallery">
  {#if view === "list"}
    <header>
      <div><p class="eye">EVERYTHING READY TO USE</p><h2>GALLERY</h2></div>
      {@render whatPicker("many", choose)}
      <span class="grow"></span>
      {#if back}<button class="button" onclick={onclose}>← BACK TO {back}</button>{/if}
      {#if list?.open}
        <button class="button accent-button" title={`Share ${WORDS[what].a.toLowerCase().replace("hud", "HUD")}, or see how yours stand`} onclick={share}>SHARE MINE</button>
      {/if}
    </header>
    <div class="row">
      <input type="search" placeholder="Find by name or by player" aria-label={`Find a ${NAMES[what]} by name or by player`} bind:value={find} />
      <div class="pick" role="group" aria-label="Kind">
        {#each ["ALL", ...KINDS[what]] as const as name (name)}<button class:on={kind === name} aria-pressed={kind === name} onclick={() => (kind = name)}>{name}</button>{/each}
      </div>
      {#if newer.size > 0}
        <button class="button" class:accent-button={only !== "newer"} aria-pressed={only === "newer"} title="Yours that their maker changed" onclick={() => (only = only === "newer" ? null : "newer")}>NEW VERSION · {newer.size}</button>
      {/if}
      {#if marked("favourite") || marked("hidden")}
        <div class="pick" role="group" aria-label="My choices">
          {#each [["favourite", "★ FAVOURITES"], ["hidden", "HIDDEN"]] as const as [mark, name] (mark)}
            {@const count = marked(mark)}
            {#if count}<button class:on={only === mark} aria-pressed={only === mark} onclick={() => (only = only === mark ? null : mark)}>{name} · {count}</button>{/if}
          {/each}
        </div>
      {/if}
    </div>
    {#if maker}
      <div class="row"><span class="tag gold">BY {maker.by.toUpperCase()} · {countText(shown.length, WORDS[what].one)}</span><button class="button" onclick={() => (maker = null)}>✕ EVERY MAKER</button></div>
    {/if}
    {#if justHidden}
      {@const { panel, before } = justHidden}
      <div class="toast" role="status">
        <span>{panel.title} is hidden, for you only. HIDDEN shows it again.</span><span class="grow"></span>
        <button class="button" disabled={working} onclick={() => setMark(panel, before)}>UNDO</button>
      </div>
    {/if}
    {#if failed}<p class="problem" role="alert">{failed}</p>{/if}
    {#if toast?.kind === "added"}{@render addedToast(toast.item, toast.id)}{/if}
    <div class="lists" bind:clientWidth={wide}>
      {#if ours.length || !narrowed}
        <section aria-label="Ours">
          <div class="title"><h3>★ OURS</h3><span>Made by Citizen Telemetry. They come with the app, even without Internet.</span><i></i></div>
          <div class="cards">
            {#each filtered || every ? ours : ours.slice(0, across) as panel (panel.id)}{@render card(panel)}{:else}<p class="note">None of ours like that.</p>{/each}
          </div>
          {#if !filtered && ours.length > across}
            <button class="button more" aria-expanded={every} onclick={() => (every = !every)}>{every ? "SHOW LESS ▴" : `SHOW ALL ${ours.length} OF OURS ▾`}</button>
          {/if}
        </section>
      {/if}
      {#if theirs.length || !narrowed}
        <section aria-label="Made by players">
          <div class="title"><h3>MADE BY PLAYERS</h3><span>Shared by those who use the app.</span><i></i>
            {#if theirs.length > 1}
              <div class="pick" role="group" aria-label="Order">
                {#each ["MOST ADDED", "NEWEST"] as const as name (name)}<button class:on={sort === name} aria-pressed={sort === name} onclick={() => (sort = name)}>{name}</button>{/each}
              </div>
            {/if}
          </div>
          {#if problem}
            <div class="blank" role="alert"><b>THEY CANNOT BE READ NOW</b><span>{problem}</span><button class="button" onclick={load}>TRY AGAIN</button></div>
          {:else if !list || (reading && !list.open)}
            <div class="blank" role="status"><span>Reading what players shared…</span></div>
          {:else if !list.open}
            <div class="blank"><b>THE GALLERY IS PAUSED</b><span>What you already added stays yours and keeps working.</span></div>
          {:else}
            <div class="cards">
              {#each theirs as panel (panel.id)}{@render card(panel)}
              {:else}<p class="note">{entries.some((panel) => !panel.ours) ? `No player shared a ${NAMES[what]} like that yet.` : `No player shared a ${NAMES[what]} yet: SHARE MINE puts the first one.`}</p>{/each}
            </div>
          {/if}
        </section>
      {/if}
    </div>
  {:else if view === "panel" && one}
    <header><button class="button" onclick={() => go("list")}>← GALLERY</button></header>
    {#if toast?.kind === "added"}
      {@render addedToast(toast.item, toast.id)}
    {:else if toast?.kind === "replaced"}
      <div class="toast" role="status">
        <span>{one.title} is the new version now.
          {#if one.what === "hud"}{toast.file ? `Yours is saved in ${toast.file}: HUDS → IMPORT FROM FILE brings it back.` : ""}
          {:else if one.what === "dashboard"}{toast.file ? `Yours is saved in ${toast.file}: DASHBOARDS ▾ → IMPORT brings it back.` : ""}
          {:else if one.what === "widget"}Those you already put on a panel did not change.
          {:else if one.what === "theme"}UNDO brings yours back.
          {:else}{toast.file ? `Yours is saved in ${toast.file}: + PANEL → IMPORT FROM FILE brings it back.` : ""} {cockpit.editing ? "Press DONE in the editor to keep the new one." : ""}{/if}</span><span class="grow"></span>
        <button class="button" disabled={working || cockpit.busy} onclick={undo}>UNDO</button>
      </div>
    {:else if toast?.kind === "widget"}
      {@const { template, from } = toast}
      <div class="toast" role="status">
        <span>{template.name} is in your templates: INSERT → MINE, in the editor of your panels{one.what === "hud" ? " and of your HUDs" : ""}.</span><span class="grow"></span>
        <button class="button" disabled={working} onclick={() => dropOne(template.id, from)}>UNDO</button>
      </div>
    {:else if toast?.kind === "kept"}
      <div class="toast" role="status"><span>Yours stays as it is. The gallery tells you when there is another version.</span></div>
    {:else if toast}
      <div class="toast" role="status"><span>Thank you. This {NAMES[one.what]} is hidden for you, and we will look at it. HIDDEN, above the list, shows it again.</span></div>
    {/if}
    {#if failed}<p class="problem" role="alert">{failed}</p>{/if}
    <div class="detail">
      <div class="box">
        <div class="row">
          {#if comparing && mine}
            <div class="pick" role="group" aria-label="Compare">
              {#each [["new", "THE GALLERY'S"], ["mine", "YOURS"]] as const as [name, text] (name)}<button class:on={side === name} aria-pressed={side === name} onclick={() => { side = name; page = 0; pick(null); }}>{text}</button>{/each}
            </div>
          {/if}
          {#if one.what === "hud"}
            <div class="pick" role="group" aria-label="Look">
              {#each [[false, "ON A SCREEN"], [true, "CLOSE UP"]] as const as [close, text] (text)}<button class:on={closeUp === close} aria-pressed={closeUp === close} onclick={() => { closeUp = close; pick(null); }}>{text}</button>{/each}
            </div>
            {#if !closeUp}<span class="by">ITS REAL SIZE ON A 1920 × 1080 SCREEN</span>{/if}
          {:else if one.what === "widget"}
            <span class="by">IN A PANEL OF THE THEME</span>
            <div class="pick" role="group" aria-label="Theme">
              {#each WIDGET_THEMES as name (name)}<button class:on={theme === name} aria-pressed={theme === name} onclick={() => (theme = name)}>{themeLabel(name)}</button>{/each}
            </div>
          {/if}
          {@render pagePicker(pages)}
        </div>
        {#if pictured?.look}<ThemeFrame look={pictured.look} />
        {:else if pictured}<div class="big"><SharedPicture shape={pictured} {page} {format} theme={one.what === "widget" ? theme : null} real={one.what === "hud" && !closeUp} picked={pickedId}
          onpick={pictured === drawing && (one.what === "panel" || (one.what === "hud" && closeUp)) ? pick : null} /></div>
        {:else}<div class="blank">{missing.has(one.id) ? "It cannot be read." : "Reading it…"}</div>{/if}
        {#if picked}
          {@const kept = keptWidgets.has(keptAs(picked))}
          <div class="keep" role="group" aria-label="Keep one widget">
            <div class="row"><b>ONLY THIS ONE: {picked.label.trim() || "WIDGET WITHOUT A NAME"}</b><span class="grow"></span><button class="button" onclick={() => pick(null)}>CLOSE</button></div>
            {@render warnings(pickedPresses.filter((press) => press.risk), "button")}
            {#if pickedPresses.length}<ul class="keys">{#each pickedPresses as press, index (index)}<li class:red={press.risk !== null}><span>{press.name}</span><kbd>{press.does}</kbd></li>{/each}</ul>
            {:else}<span class="note">It presses nothing: it only shows something.</span>{/if}
            <div class="row">
              <input maxlength={MAX_TEMPLATE_NAME} bind:value={keepName} placeholder={picked.label.trim() || "My widget"} aria-label="Name in your templates" autocomplete="off" disabled={kept}
                onkeydown={(event) => { if (event.key === "Enter" && !kept) void keepOne(); }} />
              <button class="button accent-button" disabled={kept || working} onclick={keepOne}>{kept ? "✓ IN YOUR TEMPLATES" : "SAVE AS TEMPLATE"}</button>
            </div>
            <span class="note">It keeps its keys, look and size, and takes the theme of the panel you put it on.</span>
          </div>
        {:else if one.what === "widget"}<p class="note">A widget takes the look of the panel you put it in. Its own colours stay.</p>
        {:else if one.what === "dashboard"}<p class="note">Once added, it is yours: every instrument, its place, its size, what is behind.</p>
        {:else if one.what === "hud" && !closeUp}<p class="note">Once added, you can move it, resize it and change everything in it.</p>
        {:else if one.what === "panel" && pictured && pictured === drawing}<p class="note"><b>Only want one widget of it?</b> Click it in the picture.</p>{/if}
        <p class="note">Drawn by your own app, with made-up values{one.what === "dashboard" ? "" : ": no picture is downloaded"}.</p>
      </div>
      <div class="side">
        <div class="box">
          <div><p class="eye">{WORDS[one.what].one} · {one.kind}</p><h2>{one.title}</h2><span class="by">by {@render makerName(one)} · {one.ours ? "COMES WITH THE APP" : newsText(one, Date.now())}</span></div>
          {#if one.about}<p>{one.about}</p>{/if}
          {@render warnings(dangers, one.what === "widget" ? "button" : "panel")}
          {#if one.what === "hud"}<div class="safe"><b>✓ It presses nothing.</b> A HUD only shows values: no key, no eject, no self-destruct.</div>
          {:else if one.what === "dashboard"}<div class="safe"><b>✓ It presses nothing.</b> A dashboard only shows values: no key, no eject, no self-destruct.</div>
          {:else if one.what === "theme"}<div class="safe"><b>✓ Only colours.</b> Everything in it can be read, and a danger cannot be missed.</div>
          {:else if one.what === "widget" && drawing && !presses.length}<div class="safe"><b>✓ It presses nothing.</b></div>{/if}
          {#if one.what === "theme"}<button class="button" disabled={!drawing} title="On the whole app, until you say no" onclick={() => one && tryOn(one, drawing)}>TRY IT ON THE WHOLE APP</button>
          {:else if !toast && mineOf(one) && cansee(one.what)}<button class="button" title="Yours, where you use it" onclick={() => one && onsee(one.what, mineOf(one)!)}>SEE MINE</button>
          {:else if one.what === "dashboard" && ontry}<button class="button" disabled={!drawing} title="In your DASHBOARD tab" onclick={() => one && tryDashboard(one, drawing)}>TRY IT LIVE</button>{/if}
          {#if comparing && mine}
            <div class="changes">
              <b>{newer.has(one.id) ? "Its maker made a new version" : "The gallery's and yours"}</b>
              {#if drawing}
                {#if changes.length}<ul class="keys">{#each changes as change (change.name)}
                  <li><span>{change.name}</span><kbd>{change.was === null ? `NEW: ${change.now}` : change.now === null ? "NOT IN IT" : `${change.was} → ${change.now}`}</kbd></li>
                {/each}</ul>{:else if one.what === "hud" || one.what === "dashboard" || one.what === "theme"}<span class="note">See them in the pictures.</span>
                {:else}<span class="note">{one.what === "widget" ? "It presses" : "Its buttons press"} the same keys as yours. The rest is in the pictures.</span>{/if}
              {/if}
            </div>
            <button class="button accent-button go" disabled={!drawing || working || cockpit.busy} onclick={replace}>REPLACE MINE</button>
            <button class="button" disabled={!drawing || working || cockpit.busy || full[one.what] !== null} title={full[one.what]?.title} onclick={() => one && add(one, drawing)}>ADD IT NEXT TO MINE</button>
            {#if newer.has(one.id)}<button class="button" disabled={working} onclick={keepMine}>KEEP MINE</button>{/if}
            <p class="note">{one.what === "widget" ? "REPLACE MINE changes your template, with the changes you made to it. Those you already put on a panel stay." : one.what === "theme" ? "REPLACE MINE changes your theme, with the changes you made to it." : "REPLACE MINE saves yours in a file first, with the changes you made to it."}</p>
          {:else}
            {#if !added && full[one.what]}<div class="warn"><b>{full[one.what]?.title}</b><span>{full[one.what]?.text}</span></div>{/if}
            <button class="button accent-button go" disabled={added || full[one.what] !== null || !drawing || working || cockpit.busy} onclick={() => one && add(one, drawing)}>{added ? WORDS[one.what].added : WORDS[one.what].add}</button>
            {#if added && !toast}<button class="button" disabled={!drawing} onclick={() => { comparing = true; side = "new"; }}>COMPARE WITH MINE</button>{/if}
          {/if}
          <div class="row">
            {@render markButtons(one)}<span class="grow"></span>
            {#if !one.ours}<button class="button" disabled={toast?.kind === "reported"} onclick={() => (reporting = true)}>REPORT…</button>{/if}
          </div>
        </div>
        {#if one.what === "hud"}
          {#if drawing}
            {@const names = showsOf(drawing)}
            <div class="box"><h3>WHAT IT SHOWS · {names.length}</h3><ul class="keys">{#each names as name (name)}<li><span>{name}</span></li>{/each}</ul></div>
            <div class="box"><h3>WHEN IT SHOWS</h3><ul class="keys"><li><span>{showsWhen(drawing)[0].toUpperCase() + showsWhen(drawing).slice(1)}</span></li></ul><p class="note">You can change it in EDIT, once it is yours.</p></div>
          {/if}
        {:else if one.what === "dashboard"}
          {#if drawing?.dash}
            {@const parts = partsOf(drawing, wordsOf)}
            <div class="box"><h3>WHAT IT SHOWS · {parts.length}</h3><ul class="keys">{#each parts as part (part)}<li><span>{part}</span></li>{/each}</ul></div>
            <div class="box"><h3>HOW IT LOOKS</h3><ul class="keys">
              <li><span>For</span><kbd>{VIEW_NAMES[drawing.dash.view]}</kbd></li><li><span>Behind</span><kbd>{BACK_NAMES[drawing.dash.back.kind][0]}</kbd></li>
              <li><span>Theme, only while it is shown</span><kbd>{drawing.dash.theme ? appTheme(drawing.dash.theme).label : "YOURS"}</kbd></li>
            </ul><p class="note">You can change all of it in EDIT, once it is yours.</p></div>
          {/if}
        {:else if one.what === "panel" || presses.length}
          <div class="box">
            <h3>{one.what === "widget" ? "WHAT IT PRESSES" : "WHAT ITS BUTTONS PRESS"} · {presses.length}</h3>
            <ul class="keys">
              {#each presses as press, index (index)}<li class:red={press.risk !== null}><span>{press.name}</span><kbd>{press.does}</kbd></li>{/each}
            </ul>
            <p class="note">These are the keys its maker has, most often the game's default ones. {one.what === "widget" ? "Once it is on a panel" : "Once the panel is added"}, the app says if yours are different.</p>
          </div>
        {/if}
        {#if bands.length}
          <div class="box"><h3>ITS COLOURS</h3><ul class="keys bands">
            {#each bands as band, index (index)}
              {@const unit = drawing?.buttons[0].display.unit ?? ""}
              <li><i style={`--band:${band.color}`}></i><span>{band.label || " "}{band.blink ? " · BLINKS" : ""}</span><kbd>{index + 1 < bands.length ? `${band.from} to ${bands[index + 1].from}` : `${band.from} and more`} {unit}</kbd></li>
            {/each}
          </ul></div>
        {/if}
      </div>
    </div>
    {#if reporting}
      <div class="veil" role="presentation">
        <div class="modal" role="dialog" aria-modal="true" aria-labelledby="report-title">
          <h3 id="report-title">What is wrong with {one.title}?</h3>
          {#each REPORTS as reason (reason.id)}<label><input type="radio" name="gallery-report" value={reason.id} bind:group={why} />{reason.text}</label>{/each}
          <footer><button class="button" onclick={() => (reporting = false)}>CANCEL</button><button class="button accent-button" disabled={working} onclick={report}>SEND</button></footer>
        </div>
      </div>
    {/if}
  {:else if view === "share"}
    <header>
      <div><p class="eye">GALLERY</p><h2>{updating ? `NEW VERSION OF ${updating.title}` : "SHARE MINE"}</h2></div>
      <div class="whats" role="group" aria-label="Share, or see what was shared">
        {#each [["send", "SEND ONE"], ["mine", `WHAT I SHARED · ${list?.mine.length ?? 0}`]] as const as [name, text] (name)}
          <button class:on={half === name} aria-pressed={half === name} onclick={() => { half = name; failed = told = ""; updating = null; }}>{text}</button>
        {/each}
      </div>
      <span class="grow"></span>
      <button class="button" onclick={() => go("list")}>← GALLERY</button>
    </header>
    {#if failed}<p class="problem" role="alert">{failed}</p>{/if}
    {#if half === "mine"}{@render whatIShared()}{:else}
    {#if !updating}<div class="row">{@render whatPicker("a", chooseMine)}</div>{/if}
    <div class="detail">
      <div class="box">
        {#if ready?.panel.look}
          <ThemeFrame look={ready.panel.look} />
          <p class="note">This is what the others will see, with made-up values.</p>
        {:else if ready && ready.panel.buttons.length > 0}
          {@render pagePicker(readyPages)}
          <div class="big"><SharedPicture shape={ready.panel} page={Math.min(page, Math.max(0, readyPages - 1))} {format} /></div>
          <p class="note">This is what the others will see, with made-up values.{#if ready.left.length} Left out: {ready.left.join(" and ")}.{/if}</p>
        {:else if pictureInIt}<div class="blank">This template is only a picture of yours.</div>
        {:else}<div class="blank">{own[what].length ? `This ${NAMES[what]} is empty.` : what === "widget" ? "You have no template yet: pick a widget of your cockpit, then SAVE AS TEMPLATE." : what === "theme" ? "You have no theme of your own yet: SETTINGS → APPEARANCE → MAKE YOURS." : what === "dashboard" ? "You have no dashboard of your own yet: DASHBOARD → DASHBOARDS ▾ → READY-MADE or EMPTY." : `You have no ${NAMES[what]} yet.`}</div>{/if}
      </div>
      <div class="side">
        <div class="box form">
          {#if updating}
            {#if updating.reason}<div class="warn"><b>Why it was not accepted</b><span>{REASONS[updating.reason]}</span></div>{/if}
            <p class="note">It takes the place of the one in the gallery, and keeps how many times it was added.</p>
          {:else if already}
            {@const sent = already}
            <div class="row"><span class="note">You already sent this {NAMES[what]}.</span><button class="button" onclick={() => update(sent)}>UPDATE IT</button></div>
          {/if}
          <label>{WORDS[what].mine}<select bind:value={mineId} onchange={() => (page = 0)}>{#each own[what] as shape (shape.id)}<option value={shape.id}>{shape.title || WORDS[what].one}</option>{/each}</select></label>
          <label>{what === "theme" ? "WHAT IT IS LIKE" : "WHAT IT IS FOR"}<textarea maxlength={MAX_ABOUT} rows="2" bind:value={about} placeholder="In a few words, for the other players"></textarea></label>
          {#if what === "widget" || what === "theme"}{#if sendable}<p class="note">Its kind, {kindSent}, is found by the app.</p>{/if}
          {:else}<label>KIND<select bind:value={mineKind}>{#each kindChoices as name (name)}<option>{name}</option>{/each}</select></label>{/if}
          <label>A NAME TO SHOW (OPTIONAL)<input maxlength={MAX_BY} bind:value={by} placeholder="ANONYMOUS" autocomplete="off" /></label>
          {#if unreadable.length}<div class="warn"><b>It would not be accepted</b>{#each unreadable as { what, text } (what)}<span>{text}</span>{/each}<span>FIX IT, in the THEME MAKER, does it for you: SETTINGS → APPEARANCE → EDIT.</span></div>{/if}
          {#if pictureInIt}<div class="warn"><b>It holds a picture of yours</b><span>A widget with one cannot be shared: take the picture out of its look, then SAVE AS TEMPLATE again.</span></div>{/if}
          <button class="button accent-button go" disabled={working || !list?.sends || !sendable} onclick={send}>{list && !list.sends ? "SHARING IS PAUSED FOR NOW" : working ? "SENDING…" : updating ? "SEND THE NEW VERSION" : "SEND TO THE GALLERY"}</button>
          {#if updating}<button class="button" disabled={working} onclick={() => (updating = null)}>SEND A NEW {WORDS[what].one} INSTEAD</button>{/if}
        </div>
        <div class="box">
          <h3>WHAT IS SENT</h3>
          <ul class="sent">
            {#each [...SENT[what].yes, "What you wrote above"] as text (text)}<li class="yes">{text}</li>{/each}
            {#each SENT[what].no as text (text)}<li>{text}</li>{/each}
          </ul>
        </div>
      </div>
    </div>
    {/if}
  {:else if view === "answer" && answer}
    {@const end = { ...ANSWERS[answer.answer], ...(updating ? UPDATED[answer.answer] : {}) }}
    <header>
      <div><p class="eye">SHARE A {WORDS[what].one}</p><h2>{ready?.panel.title}</h2></div><span class="grow"></span>
      {#if answer.answer === "refused"}<button class="button" onclick={() => go("share")}>← CHANGE IT</button>{/if}
      <button class="button accent-button" onclick={() => go("list")}>GALLERY</button>
    </header>
    <div class="detail">
      <div class="side">
        <div class="answer" style={`--tone:var(--${end.tone})`} role="status"><b>{end.title}</b><p>{end.text}</p></div>
        {#if ready && hasSomething(ready.panel)}<div class="box"><div class="big"><SharedPicture shape={ready.panel} {format} /></div></div>{/if}
      </div>
      <div class="box">
        <h3>WHAT WAS CHECKED</h3>
        <ul class="checks">{#each answer.checks as check (check.id)}<li><span>{CHECKS[what].find((entry) => entry.id === check.id)?.text}</span><em class={check.state}>{checkText(check)}</em></li>{/each}</ul>
      </div>
    </div>
  {/if}
</div>

{#if dialog}
  <AccountDialog what={dialog} onclose={() => (dialog = null)} ondeleted={(end) => {
    void load().then(() => (told = `Your account is deleted.${end === "all" ? " Your shares are out of the gallery." : end === "keep" ? " Your shares stay in the gallery." : ""}`));
  }} />
{/if}

<style>
  .gallery {
    display: grid;
    gap: 14px;
    min-width: 0;
  }

  header,
  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: 8px 10px;
  }

  .row {
    align-items: center;
  }

  .grow {
    flex: 1;
  }

  h2 {
    margin: 2px 0 0;
    font: 700 1.5rem var(--font-ui);
    letter-spacing: 0.03em;
  }

  .eye {
    margin: 0;
    color: var(--accent);
    font: 700 0.68rem var(--font-mono);
    letter-spacing: 0.1em;
  }

  .pick {
    display: flex;
    flex-wrap: wrap;
    overflow: hidden;
    border: 1px solid var(--edge);
    border-radius: calc(4px * var(--round));
  }

  .pick button {
    padding: 8px 12px;
    border: 0;
    border-right: 1px solid var(--edge);
    background: none;
    color: var(--muted);
    font: 700 0.68rem var(--font-mono);
    letter-spacing: 0.05em;
    cursor: pointer;
  }

  .pick button:last-child {
    border-right: 0;
  }

  .pick button.on {
    background: color-mix(in srgb, var(--accent) 18%, transparent);
    color: var(--accent-bright);
  }

  /* Panels, HUDs or widgets: the first thing to choose. */
  .whats {
    display: flex;
    flex-wrap: wrap;
    overflow: hidden;
    border: 1px solid var(--accent);
    border-radius: calc(5px * var(--round));
  }

  .whats button {
    padding: 10px 18px;
    border: 0;
    background: none;
    color: var(--muted);
    font: 700 0.84rem var(--font-ui);
    letter-spacing: 0.05em;
    cursor: pointer;
  }

  .whats button.on {
    background: var(--accent);
    color: var(--background);
  }

  .whats button:focus-visible {
    outline: 2px solid var(--accent-bright);
    outline-offset: -3px;
  }

  .pick button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }

  input:not([type="radio"]),
  textarea,
  select {
    box-sizing: border-box;
    min-width: 0;
    padding: 9px 11px;
    border: 1px solid var(--edge);
    border-radius: calc(4px * var(--round));
    background: var(--panel-deep);
    color: var(--text);
    font: 600 0.86rem var(--font-ui);
  }

  textarea {
    resize: vertical;
  }

  .row input {
    width: 250px;
  }

  .lists {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 22px;
  }

  .title {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 12px;
    min-height: 33px;
    margin-bottom: 10px;
  }

  .title h3 {
    margin: 0;
    color: var(--accent-bright);
    font: 700 1.12rem var(--font-ui);
    letter-spacing: 0.06em;
  }

  .title span {
    color: var(--muted);
    font: 0.88rem var(--font-ui);
  }

  .title i {
    flex: 1;
    height: 1px;
    background: var(--edge);
  }

  .more {
    display: block;
    margin: 12px auto 0;
  }

  /* `across` counts on the 330px and the 14px. */
  .cards {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(330px, 100%), 1fr));
    gap: 14px;
  }

  .card {
    display: grid;
    grid-template-rows: 1fr auto;
    overflow: hidden;
    border: 1px solid var(--edge);
    border-radius: calc(7px * var(--round));
    background: var(--panel);
  }

  .card:hover,
  .card:has(.open:focus-visible) {
    border-color: var(--accent);
  }

  .open {
    display: grid;
    grid-template-rows: auto 1fr;
    min-width: 0;
    padding: 0;
    border: 0;
    background: none;
    color: var(--text);
    text-align: left;
    cursor: pointer;
  }

  .open:focus-visible {
    outline: none;
  }

  .foot {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 0 12px 10px;
  }

  .mark {
    min-width: 34px;
    min-height: 30px;
    padding: 4px 9px;
  }

  .star {
    padding: 0 8px;
    font-size: 1.15rem;
    line-height: 1;
  }

  .mark.on {
    color: var(--accent-bright);
  }

  .shot {
    display: grid;
    place-items: center;
    aspect-ratio: 1180 / 580;
    overflow: hidden;
    border-bottom: 1px solid var(--edge);
    background: var(--background);
    color: var(--muted);
  }

  /* The shape of the DASHBOARD tab. */
  .shot.page {
    aspect-ratio: 1440 / 838;
  }

  .text {
    display: grid;
    align-content: start;
    gap: 6px;
    padding: 10px 12px 8px;
  }

  .line {
    display: flex;
    align-items: baseline;
    gap: 8px;
  }

  .line b {
    font: 700 1.06rem var(--font-ui);
    letter-spacing: 0.03em;
  }

  .about {
    font: 0.86rem/1.35 var(--font-ui);
    overflow-wrap: anywhere;
  }

  .by {
    color: var(--muted);
    font: 600 0.74rem var(--font-ui);
  }

  .who {
    display: grid;
    justify-items: start;
    gap: 2px;
    min-width: 0;
  }

  .maker {
    max-width: 100%;
    padding: 0;
    border: 0;
    background: none;
    color: var(--text);
    font: inherit;
    text-align: left;
    overflow-wrap: anywhere;
    cursor: pointer;
  }

  .maker.ours {
    color: var(--accent);
  }

  .maker:hover,
  .maker:focus-visible {
    outline: none;
    text-decoration: underline;
  }

  .tags {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
  }

  .tag {
    padding: 3px 7px;
    border: 1px solid var(--edge);
    border-radius: calc(3px * var(--round));
    color: var(--muted);
    font: 700 0.62rem var(--font-mono);
    letter-spacing: 0.04em;
  }

  .tag.gold {
    color: var(--accent);
  }

  .tag.new {
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 18%, transparent);
    color: var(--accent-bright);
  }

  .changes {
    display: grid;
    gap: 6px;
    padding: 10px 12px;
    border: 1px solid var(--accent);
    border-left-width: 4px;
    border-radius: calc(5px * var(--round));
  }

  .keep {
    display: grid;
    gap: 8px;
    padding: 10px 12px;
    border: 1px solid var(--accent);
    border-left-width: 4px;
    border-radius: calc(5px * var(--round));
  }

  .keep .keys {
    max-height: 130px;
  }

  .note b {
    color: var(--text);
  }

  .changes .keys {
    max-height: 200px;
  }

  .tag.good {
    color: var(--signal);
  }

  .tag.red {
    border-color: var(--error);
    color: var(--ink-error);
  }

  .detail {
    display: grid;
    grid-template-columns: minmax(0, 1.75fr) minmax(300px, 1fr);
    align-items: start;
    gap: 14px;
  }

  .side,
  .box {
    display: grid;
    gap: 12px;
    min-width: 0;
  }

  .box {
    padding: 14px;
    border: 1px solid var(--edge);
    border-radius: calc(7px * var(--round));
    background: var(--panel);
  }

  .box p {
    margin: 0;
    overflow-wrap: anywhere;
  }

  .box .pick {
    justify-self: start;
  }

  .big {
    overflow: hidden;
    border: 1px solid var(--edge-soft);
    border-radius: calc(6px * var(--round));
  }

  h3 {
    margin: 0;
    color: var(--accent);
    font: 700 0.72rem var(--font-mono);
    letter-spacing: 0.08em;
  }

  .note,
  .box .note {
    margin: 0;
    color: var(--muted);
    font: 0.8rem/1.45 var(--font-ui);
  }

  .problem {
    margin: 0;
    color: var(--ink-error);
    font: 600 0.88rem var(--font-ui);
  }

  .go {
    padding: 12px 18px;
  }

  .warn {
    display: grid;
    gap: 3px;
    padding: 10px 12px;
    border: 1px solid var(--error);
    border-left-width: 4px;
    border-radius: calc(5px * var(--round));
    background: color-mix(in srgb, var(--error) 9%, transparent);
    font: 0.84rem/1.4 var(--font-ui);
  }

  .safe {
    padding: 10px 12px;
    border: 1px solid color-mix(in srgb, var(--signal) 60%, var(--edge));
    border-left-width: 4px;
    border-radius: calc(5px * var(--round));
    font: 0.86rem/1.4 var(--font-ui);
  }

  .safe b {
    color: var(--ink-ok);
  }

  .bands li {
    justify-content: start;
  }

  .bands i {
    width: 12px;
    height: 12px;
    border-radius: calc(3px * var(--round));
    background: var(--band);
  }

  .bands kbd {
    margin-left: auto;
  }

  .warn b {
    color: var(--ink-error);
    font-size: 0.92rem;
  }

  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .keys {
    max-height: 340px;
    overflow: auto;
  }

  .keys li,
  .checks li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    min-height: 30px;
    border-top: 1px solid var(--edge-soft);
    font: 600 0.84rem var(--font-ui);
  }

  .keys li:first-child,
  .checks li:first-child {
    border-top: 0;
  }

  kbd {
    padding: 2px 7px;
    border: 1px solid var(--edge);
    border-radius: calc(3px * var(--round));
    background: var(--panel-deep);
    color: var(--accent-bright);
    font: 700 0.68rem var(--font-mono);
    text-align: right;
  }

  .keys .red,
  .keys .red kbd {
    color: var(--ink-error);
  }

  .keys .red kbd {
    border-color: var(--error);
  }

  .form label {
    display: grid;
    gap: 5px;
    color: var(--muted);
    font: 700 0.68rem var(--font-mono);
    letter-spacing: 0.06em;
  }

  .sent {
    font: 0.86rem/1.7 var(--font-ui);
  }

  .sent li::before {
    content: "✕ ";
    color: var(--error);
    font-weight: 700;
  }

  .sent li.yes::before {
    content: "✓ ";
    color: var(--signal);
  }

  .shares {
    display: grid;
    gap: 10px;
  }

  .shares li {
    display: grid;
    grid-template-columns: 190px minmax(0, 1fr) auto;
    align-items: center;
    gap: 14px;
    padding: 10px;
    border: 1px solid var(--edge);
    border-radius: calc(7px * var(--round));
    background: var(--panel);
  }

  .shares .shot {
    border: 1px solid var(--edge-soft);
    border-radius: calc(5px * var(--round));
  }

  .about-it {
    display: grid;
    gap: 5px;
  }

  .about-it b {
    font: 700 1.08rem var(--font-ui);
    letter-spacing: 0.03em;
    overflow-wrap: anywhere;
  }

  .acts {
    display: grid;
    gap: 6px;
    min-width: 128px;
  }

  .offer {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 14px;
    padding: 13px 15px;
    border: 1px solid var(--accent);
    border-left-width: 4px;
    border-radius: calc(6px * var(--round));
    background: color-mix(in srgb, var(--accent) 9%, var(--panel));
  }

  .offer div {
    display: grid;
    flex: 1 1 320px;
    gap: 3px;
  }

  .offer b {
    font: 700 1.05rem var(--font-ui);
  }

  .offer span {
    font: 0.88rem/1.4 var(--font-ui);
  }

  .checks em {
    font: 700 0.68rem var(--font-mono);
  }

  .checks li {
    min-height: 36px;
  }

  .checks em {
    max-width: 55%;
    text-align: right;
  }

  .ok {
    color: var(--ink-ok);
  }

  .maybe,
  .doubt {
    color: var(--warning);
  }

  .bad {
    color: var(--ink-error);
  }

  .quiet,
  .skipped {
    color: var(--muted);
  }

  .answer {
    display: grid;
    gap: 6px;
    padding: 14px;
    border: 1px solid var(--tone);
    border-left-width: 5px;
    border-radius: calc(7px * var(--round));
    background: color-mix(in srgb, var(--tone) 8%, var(--panel));
  }

  .answer b {
    color: var(--tone);
    font: 700 1.2rem var(--font-ui);
  }

  .answer p {
    margin: 0;
    font: 0.92rem/1.45 var(--font-ui);
  }

  .toast {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 12px;
    padding: 10px 14px;
    border: 1px solid var(--signal);
    border-left-width: 4px;
    border-radius: calc(5px * var(--round));
    background: color-mix(in srgb, var(--signal) 9%, var(--panel));
    font: 600 0.92rem var(--font-ui);
  }

  .toast.warnish {
    border-color: var(--warning);
    background: color-mix(in srgb, var(--warning) 9%, var(--panel));
  }

  .blank {
    display: grid;
    justify-items: center;
    gap: 8px;
    padding: 60px 20px;
    border: 1px dashed var(--edge);
    border-radius: calc(8px * var(--round));
    color: var(--muted);
    text-align: center;
  }

  .blank b {
    color: var(--text);
    font: 700 1.3rem var(--font-ui);
  }

  .veil {
    position: fixed;
    z-index: 50;
    inset: 0;
    display: grid;
    place-items: center;
    background: #000a;
  }

  .modal {
    width: min(460px, 92vw);
    padding: 18px;
    border: 1px solid var(--accent);
    border-radius: calc(8px * var(--round));
    background: var(--panel);
  }

  .modal h3 {
    margin-bottom: 8px;
    color: var(--text);
    font: 700 1.15rem var(--font-ui);
    letter-spacing: 0;
  }

  .modal label {
    display: flex;
    align-items: center;
    gap: 9px;
    padding: 9px 0;
    border-top: 1px solid var(--edge-soft);
    font: 600 0.9rem var(--font-ui);
  }

  .modal input {
    accent-color: var(--accent);
  }

  .modal footer {
    display: flex;
    justify-content: end;
    gap: 8px;
    margin-top: 12px;
  }

  @media (max-width: 1000px) {
    .detail {
      grid-template-columns: minmax(0, 1fr);
    }

    .shares li {
      grid-template-columns: 130px minmax(0, 1fr);
    }

    .acts {
      grid-column: 1 / -1;
      display: flex;
      flex-wrap: wrap;
    }
  }
</style>
