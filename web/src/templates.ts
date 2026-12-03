/**
 * Widgets the INSERT gallery offers. Each one is only a starting point: once inserted, the
 * widget is the player's own and every setting can change. Data only: cockpit.ts builds the
 * widget (fromTemplate) and finds its place (insertPlace).
 */
import type { TemplateWidget } from "./cockpit";

export type GalleryTab = "buttons" | "switches" | "screens" | "decor";

export const GALLERY_TABS: readonly { id: GalleryTab; label: string; empty: string }[] = [
  { id: "buttons", label: "BUTTONS", empty: "No button yet." },
  { id: "switches", label: "SWITCHES", empty: "No switch yet." },
  { id: "screens", label: "SCREENS", empty: "No screen yet." },
  { id: "decor", label: "DECOR", empty: "Frames, dividers, plates and pictures come in a later version." }
];

export type WidgetTemplate = {
  id: string;
  tab: GalleryTab;
  /** Name in the gallery. */
  name: string;
  /** Size in cells of the 8×5 grid (doubled on a 16×10 panel). */
  size: { w: number; h: number };
  /** What the widget starts with; everything else takes the defaults of a new button. */
  widget: TemplateWidget;
};

const NO_DISPLAY = { style: "number" as const, min: null, max: null, unit: "" };

export const TEMPLATES: readonly WidgetTemplate[] = [
  { id: "push", tab: "buttons", name: "Push button", size: { w: 2, h: 1 }, widget: { label: "BUTTON" } },
  { id: "push-big", tab: "buttons", name: "Big button", size: { w: 2, h: 2 }, widget: { label: "BUTTON", style: { accent: null, backlight: null, textSize: "large", shape: "rounded" } } },
  { id: "push-round", tab: "buttons", name: "Round button", size: { w: 1, h: 1 }, widget: { label: "BTN", style: { accent: null, backlight: null, textSize: "normal", shape: "round" } } },
  { id: "push-hold", tab: "buttons", name: "Hold button", size: { w: 2, h: 1 }, widget: { label: "HOLD", press: "hold" } },
  { id: "toggle", tab: "switches", name: "Toggle switch", size: { w: 2, h: 2 }, widget: { label: "SWITCH", type: "toggle" } },
  { id: "guarded", tab: "switches", name: "Guarded switch", size: { w: 2, h: 2 }, widget: { label: "GUARDED", type: "guarded" } },
  { id: "screen-number", tab: "screens", name: "Number", size: { w: 2, h: 1 }, widget: { label: "VALUE", type: "display", key: null, display: { ...NO_DISPLAY } } },
  { id: "screen-bar", tab: "screens", name: "Bar", size: { w: 4, h: 1 }, widget: { label: "LEVEL", type: "display", key: null, display: { ...NO_DISPLAY, style: "bar" } } },
  { id: "screen-gauge", tab: "screens", name: "Gauge", size: { w: 2, h: 2 }, widget: { label: "GAUGE", type: "display", key: null, display: { ...NO_DISPLAY, style: "gauge" } } },
  { id: "screen-lamp", tab: "screens", name: "Lamp", size: { w: 1, h: 1 }, widget: { label: "LAMP", type: "display", key: null, display: { ...NO_DISPLAY, style: "lamp" } } }
];
