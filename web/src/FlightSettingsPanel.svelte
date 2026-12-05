<script lang="ts">
  /**
   * FLIGHT SETTINGS card: the three key flight modes as big tiles, the other IFCS settings and
   * the HUD settings as small lamps. It only shows what the game reports; it never presses.
   */
  import { FLIGHT_SETTINGS_ZONES } from "./cards";

  /**
   * Without `zones` (the DASHBOARD) the card only shows. In a cockpit card (opt-in), a big tile
   * named in `zones` ("coupled", "g-safe", "cruise") gets a clear button over it that presses
   * that zone's key.
   */
  type Zone = { title: string; disabled: boolean };
  let {
    values,
    zones = null,
    onzone = () => {}
  }: {
    values: Record<string, unknown>;
    zones?: Record<string, Zone> | null;
    onzone?: (id: string) => void;
  } = $props();
  const zoneIdOf = (setting: string) => FLIGHT_SETTINGS_ZONES.find((part) => part.setting === setting)?.id ?? "";

  const S = "vehicle.state.flight.settings.";
  type State = "on" | "off" | "none";
  type Lamp = { id: string; label: string; title: string; state: State; active: boolean };

  /**
   * IFCS settings come as {enabled, active}: "enabled" is the switch the player sets, "active"
   * that it is acting right now. A setting the game does not report shows as "none".
   */
  function ifcs(id: string, label: string, title: string): Lamp {
    const enabled = values[`${S}${id}.enabled`];
    return {
      id,
      label,
      title,
      state: enabled === true ? "on" : enabled === false ? "off" : "none",
      active: values[`${S}${id}.active`] === true
    };
  }

  function flag(id: string, label: string, title: string): Lamp {
    const value = values[`${S}${id}`];
    return { id, label, title, state: value === true ? "on" : value === false ? "off" : "none", active: false };
  }

  const featured = $derived([
    { ...ifcs("ifcs_coupled", "FLIGHT MODE", "IFCS coupled mode"), on: "COUPLED", off: "DECOUPLED", warnOff: true },
    { ...ifcs("ifcs_g_safe", "G-SAFE", "G-force safety"), on: "ON", off: "OFF", warnOff: true },
    { ...ifcs("ifcs_cruise_mode", "CRUISE", "Cruise mode"), on: "ON", off: "OFF", warnOff: false }
  ]);
  const gSafeByBoost = $derived(values[`${S}ifcs_g_safe_disabled_by_boost`] === true);

  const systems = $derived([
    ifcs("ifcs_esp", "ESP", "Enhanced stick precision"),
    ifcs("ifcs_speed_limiter", "SPD LIM", "Speed limiter"),
    ifcs("ifcs_proximity_assist", "PROX", "Proximity assist"),
    ifcs("ifcs_proximity_assist_landing", "PROX LAND", "Proximity assist when landing"),
    ifcs("ifcs_gravity_compensation", "GRAV COMP", "Gravity compensation"),
    ifcs("ifcs_wind_compensation", "WIND COMP", "Wind compensation"),
    ifcs("ifcs_stability", "STABILITY", "IFCS stability"),
    ifcs("ifcs_core", "CORE", "IFCS core"),
    ifcs("ifcs_command_behaviour", "CMD", "IFCS command behaviour"),
    flag("ifcs_spacebreak_enables_boost", "BRK BOOST", "Space brake enables boost")
  ]);

  const hud = $derived([
    flag("advanced_hud_enabled_nav", "NAV HUD", "Advanced HUD in NAV mode"),
    flag("advanced_hud_enabled_scm", "SCM HUD", "Advanced HUD in SCM mode"),
    flag("advanced_hud_labels", "LABELS", "Advanced HUD labels"),
    flag("course_prediction", "COURSE", "Course prediction"),
    flag("flight_light_amplification", "LIGHT AMP", "Light amplification")
  ]);

  const hasData = $derived([...featured, ...systems, ...hud].some((lamp) => lamp.state !== "none"));
  const stateText = (lamp: Lamp) => (lamp.state === "on" ? "ON" : lamp.state === "off" ? "OFF" : "N/A");
</script>

<div class="flight-settings" class:waiting={!hasData}>
  <div class="featured">
    {#each featured as mode (mode.id)}
      {@const zoneId = zoneIdOf(mode.id)}
      {@const zone = zones?.[zoneId]}
      <div class="mode {mode.state}" class:zoned={zone} class:active={mode.active} class:warn={mode.state === "off" && mode.warnOff} title={mode.title}>
        {#if zone}
          <button type="button" class="zone-cover" aria-label={mode.label} title={zone.title} disabled={zone.disabled} onclick={() => onzone(zoneId)}></button>
        {/if}
        <small>{mode.label}</small>
        <strong>{mode.state === "on" ? mode.on : mode.state === "off" ? mode.off : "—"}</strong>
        {#if mode.id === "ifcs_g_safe" && gSafeByBoost}
          <em class="tag warn">OFF BY BOOST</em>
        {:else if mode.active}
          <em class="tag">ACTIVE</em>
        {/if}
      </div>
    {/each}
  </div>

  {#snippet lampGroup(name: string, lamps: Lamp[])}
    <div class="group">
      <span class="group-name">{name}</span>
      <div class="lamps">
        {#each lamps as lamp (lamp.id)}
          <div class="lamp {lamp.state}" class:active={lamp.active} title={`${lamp.title}: ${stateText(lamp)}${lamp.active ? " · active" : ""}`}>
            <i aria-hidden="true"></i>
            <span>{lamp.label}</span>
          </div>
        {/each}
      </div>
    </div>
  {/snippet}

  {@render lampGroup("IFCS", systems)}
  {@render lampGroup("HUD", hud)}

  {#if !hasData}
    <p class="empty">WAITING FOR DATA</p>
  {/if}
</div>

<style>
  /* A tile that presses a key (cockpit cards only): a clear button over the whole tile. */
  .mode.zoned {
    position: relative;
  }

  .zone-cover {
    position: absolute;
    inset: 0;
    border: 1px solid transparent;
    border-radius: inherit;
    background: transparent;
    cursor: pointer;
    touch-action: manipulation;
    -webkit-tap-highlight-color: transparent;
  }

  .zone-cover:hover:not(:disabled) {
    border-color: var(--accent);
  }

  .zone-cover:active:not(:disabled) {
    background: color-mix(in srgb, var(--text) 8%, transparent);
  }

  .zone-cover:disabled {
    cursor: not-allowed;
  }

  .zone-cover:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }

  .flight-settings {
    display: grid;
    align-content: start;
    gap: 10px;
    font-family: var(--font-mono);
  }

  .featured {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(84px, 1fr));
    gap: 6px;
  }

  /* A key mode: a recessed tile whose reading lights up when the mode is on. */
  .mode {
    display: grid;
    justify-items: center;
    align-content: center;
    gap: 3px;
    min-height: 62px;
    padding: 7px 4px;
    border: 1px solid var(--edge);
    border-radius: calc(4px * var(--round));
    background: color-mix(in srgb, var(--background) 94%, var(--panel));
    box-shadow: inset 0 2px 6px #0009;
    --tone: var(--muted);
  }

  .mode.on {
    --tone: var(--signal);
    border-color: color-mix(in srgb, var(--signal) 45%, var(--edge));
  }

  /* Decoupled or G-safe off is a choice, not a fault, but it changes how the ship flies: amber. */
  .mode.warn {
    --tone: var(--warning);
  }

  .mode.none {
    opacity: 0.55;
  }

  .mode small,
  .group-name {
    color: var(--muted);
    font-size: 0.56rem;
    font-weight: 600;
    letter-spacing: 0.1em;
    white-space: nowrap;
  }

  .mode strong {
    color: var(--tone);
    font-size: 0.86rem;
    letter-spacing: 0.06em;
    text-shadow: 0 0 8px color-mix(in srgb, var(--tone) 45%, transparent);
    white-space: nowrap;
  }

  .mode.none strong {
    text-shadow: none;
  }

  .tag {
    padding: 0 5px;
    border: 1px solid color-mix(in srgb, var(--signal) 50%, transparent);
    border-radius: calc(2px * var(--round));
    color: var(--signal);
    font-size: 0.5rem;
    font-style: normal;
    font-weight: 700;
    letter-spacing: 0.08em;
  }

  .tag.warn {
    border-color: color-mix(in srgb, var(--warning) 50%, transparent);
    color: var(--warning);
  }

  .group {
    display: grid;
    gap: 5px;
    padding-top: 8px;
    border-top: 1px solid var(--edge);
  }

  .lamps {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(84px, 1fr));
    gap: 4px 8px;
  }

  .lamp {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }

  .lamp span {
    overflow: hidden;
    color: var(--muted);
    font-size: 0.62rem;
    font-weight: 600;
    letter-spacing: 0.04em;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .lamp i {
    flex: none;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: color-mix(in srgb, var(--background) 16%, var(--edge));
    box-shadow: inset 0 1px 2px #000a;
  }

  .lamp.on span {
    color: var(--text);
  }

  .lamp.on i {
    background: var(--signal);
    box-shadow: 0 0 6px var(--signal);
  }

  /* Acting right now: a ring around the lamp. */
  .lamp.active i {
    outline: 1px solid color-mix(in srgb, var(--signal) 70%, transparent);
    outline-offset: 2px;
  }

  /* Not reported for this ship. */
  .lamp.none i {
    background: repeating-linear-gradient(45deg, var(--edge) 0 2px, transparent 2px 4px);
    box-shadow: none;
  }

  .lamp.none span {
    opacity: 0.55;
  }

  .empty {
    margin: 0;
    color: var(--muted);
    font-size: 0.62rem;
    letter-spacing: 0.08em;
    text-align: center;
  }
</style>
