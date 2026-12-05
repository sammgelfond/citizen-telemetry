<script lang="ts">
  import { numberValue, percent } from "./dashboard";
  import { shipDisplayName, shipImageUrl } from "./visuals";
  import { gameName, type ItemNames } from "./weapons";
  import { roleLine, specsFor, specsLine, type ShipSpecs } from "./shipSpecs";
  import ShipSystems from "./cards/ShipSystems.svelte";
  import VehicleSilhouette from "./visuals/VehicleSilhouette.svelte";

  /** The SHIP card: picture and name, hull and shields, main power tags, then the systems row. */
  let {
    values,
    live,
    shipImages,
    shipImagesCleared = 0,
    names = {},
    specs = null,
    format
  }: {
    values: Record<string, string | number | boolean | null>;
    /** The stream is live (not standby). */
    live: boolean;
    /** The player allows ship pictures. */
    shipImages: boolean;
    /** When the picture cache was last cleared (a new picture URL after a clear). */
    shipImagesCleared?: number;
    /** The game's own ship names, when the PC app has read them. */
    names?: ItemNames;
    /** The ship's own specs (crew, size, speeds), when the PC app has read them. */
    specs?: ShipSpecs | null;
    format: (value: string | number | boolean | null | undefined) => string;
  } = $props();

  const hullValue = $derived(numberValue(values["vehicle.state.health"]));
  const hull = $derived(hullValue !== null && hullValue > 0 ? percent(hullValue) : null);
  const shields = $derived(percent(values["vehicle.state.shields.level"]));
  const shipClass = $derived(values["vehicle.state.class_name"]);
  const shipName = $derived(values["vehicle.state.name"]);
  const maker = $derived(
    [values["vehicle.state.manufacturer"], values["vehicle.state.type"]]
      .filter((part) => part !== undefined && part !== null && part !== "")
      .map((part) => format(part))
      .join(" · ") || "—"
  );
  const gear = $derived.by(() => {
    const raw = values["vehicle.state.flight.state.gear"];
    return raw === undefined || raw === null ? "—" : format(raw);
  });
  const shipSpecs = $derived(specsFor(specs, shipClass));
  const role = $derived(roleLine(shipSpecs));
  const facts = $derived(specsLine(shipSpecs));
  const powerPlants = $derived(values["vehicle.state.power.powerplants"] === true);
  const engines = $derived(values["vehicle.state.power.engines"] === true);
  const lights = $derived(values["vehicle.state.lights_enabled"] === true);
</script>

<div class="ship-overview">
  <div class="ship-identity">
    <VehicleSilhouette type={values["vehicle.state.type"]} {live} shipImage={shipImageUrl(shipClass, shipImages, shipImagesCleared)} />
    <span title={typeof shipClass === "string" ? shipClass : undefined}>{gameName(names, shipClass)?.short ?? shipDisplayName(shipClass) ?? "UNKNOWN SHIP"}</span>
    <small title="Identification">{live ? "LIVE STREAM" : "STANDBY"}</small>
  </div>
  <div class="ship-detail">
    <div class="ship-name">
      <small>PLATFORM</small>
      <strong>{gameName(names, shipName)?.name ?? shipDisplayName(shipName) ?? "NAME NOT TRANSMITTED"}</strong>
      <span>{maker}</span>
      {#if role}<span class="ship-role" title={role}>{role}</span>{/if}
      {#if facts}<span class="ship-facts" title={`${facts} · from the game's files (the ship as sold)`}>{facts}</span>{/if}
    </div>
    <div class="ship-bars">
      <div class="ship-bar-row">
        <span>HULL</span>
        <div class="ship-bar"><span class:unknown={hull === null} style={`width:${hull ?? 0}%`}></span></div>
        <strong>{hull === null ? "N/A" : `${Math.round(hull)}%`}</strong>
      </div>
      <div class="ship-bar-row">
        <span>SHIELDS</span>
        <div class="ship-bar"><span class:unknown={shields === null} style={`width:${shields ?? 0}%`}></span></div>
        <strong>{shields === null ? "N/A" : `${Math.round(shields)}%`}</strong>
      </div>
    </div>
    <div class="ship-tags">
      <span class:good={powerPlants}>
        <i></i> POWER PLANT {powerPlants ? "ONLINE" : "INACTIVE"}
      </span>
      <span class:good={engines}>
        <i></i> ENGINES {engines ? "ONLINE" : "INACTIVE"}
      </span>
      <span class:good={lights}>
        <i></i> LIGHTS {lights ? "ON" : "OFF"}
      </span>
      <span title="Landing gear">GEAR {gear.toUpperCase()}</span>
    </div>
    <ShipSystems {values} {format} />
  </div>
</div>
