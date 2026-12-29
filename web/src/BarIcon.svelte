<script module lang="ts">
  const PATHS = {
    edit: "M4 20l1-4.6L16.4 4 20 7.6 8.6 19ZM13.8 6.6l3.6 3.6",
    full: "M4 9.5V4h5.5M20 9.5V4h-5.5M4 14.5V20h5.5M20 14.5V20h-5.5",
    leave: "M9.5 4v5.5H4M14.5 4v5.5H20M9.5 20v-5.5H4M14.5 20v-5.5H20",
    feedback: "M3.5 5.5h17v13h-17ZM3.5 6.5l8.5 7 8.5-7",
    settings:
      "M12 5.6a6.4 6.4 0 1 0 0 12.8 6.4 6.4 0 0 0 0-12.8ZM12 9.8a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4ZM12 5.6V2.8M12 21.2v-2.8M5.6 12H2.8M21.2 12h-2.8M7.5 7.5l-2-2M18.5 18.5l-2-2M7.5 16.5l-2 2M18.5 5.5l-2 2",
    dashboards: "M3.5 5h17v14h-17ZM3.5 10.5h17M11 10.5V19"
  };
  export type BarIconName = keyof typeof PATHS;
</script>

<script lang="ts">
  /** The pictures of the bar's buttons, on the PC and the phone: drawn, as the same signs in letters are too small to read alone. */
  let { name }: { name: BarIconName } = $props();
</script>

<svg viewBox="0 0 24 24" aria-hidden="true"><path d={PATHS[name]} /></svg>

<style>
  svg {
    width: var(--icon, 0.9rem);
    height: var(--icon, 0.9rem);
    flex: none;
    fill: none;
    stroke: currentColor;
    stroke-linecap: round;
    stroke-linejoin: round;
    stroke-width: 2;
    vertical-align: middle;
  }
</style>
