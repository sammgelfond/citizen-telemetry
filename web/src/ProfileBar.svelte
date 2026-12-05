<script lang="ts">
  import { DEFAULT_PROFILE, profileLabel, type ProfileInfo } from "./profiles";

  let {
    info,
    ship,
    what,
    locked = false,
    busy = false,
    onselect,
    oncreate,
    ondelete
  }: {
    info: ProfileInfo;
    /** Ship flown now (live), e.g. "drak_marauder". */
    ship: string | null;
    /** What the profiles hold, e.g. "panels", for the texts. */
    what: string;
    /** Unsaved changes: switching profile is blocked. */
    locked?: boolean;
    busy?: boolean;
    onselect: (name: string) => void;
    oncreate: (ship: string) => void;
    ondelete: (name: string) => void;
  } = $props();

  const ownProfile = $derived(ship !== null && info.ships.includes(ship));
  const status = $derived(
    ship === null
      ? `NO SHIP YET · ALL SHIPS ${what.toUpperCase()} IN USE`
      : `${profileLabel(ship)} USES ${ownProfile ? "ITS OWN" : "THE ALL SHIPS"} ${what.toUpperCase()}`
  );
</script>

<div class="profile-bar">
  <label>
    <span>PROFILE</span>
    <select
      value={info.profile}
      disabled={busy || locked}
      title={locked ? "Save or discard your changes first" : `Choose which ${what} to edit`}
      onchange={(event) => onselect(event.currentTarget.value)}
    >
      <option value={DEFAULT_PROFILE}>ALL SHIPS</option>
      {#each info.ships as key (key)}
        <option value={key}>{profileLabel(key)}</option>
      {/each}
    </select>
  </label>
  {#if ship !== null && !ownProfile}
    <button
      class="button"
      disabled={busy || locked}
      title={`Starts as a copy of the ${what} shown`}
      onclick={() => oncreate(ship)}
    >+ {profileLabel(ship)} ONLY</button>
  {/if}
  {#if info.profile !== DEFAULT_PROFILE}
    <button class="button" disabled={busy} onclick={() => ondelete(info.profile)}>DELETE PROFILE</button>
  {/if}
  <span class="profile-status" class:own={ownProfile}>{status}</span>
</div>

<style>
  .profile-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 10px;
    min-width: 0;
    padding: 7px 10px;
    border: 1px solid var(--edge-soft);
    background: color-mix(in srgb, var(--shade) 18%, transparent);
  }

  label {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  label span,
  .profile-status {
    color: var(--muted);
    font: 600 0.62rem var(--font-mono);
    letter-spacing: 0.08em;
  }

  select {
    width: 200px;
    max-width: 100%;
    min-width: 0;
    min-height: 29px;
    padding: 5px 7px;
    border: 1px solid var(--edge);
    border-radius: calc(4px * var(--round));
    background: var(--panel-deep);
    color: var(--text);
    font: 600 0.62rem var(--font-mono);
    letter-spacing: 0.06em;
    text-overflow: ellipsis;
  }

  .profile-status {
    flex: 1 1 180px;
    min-width: 0;
    overflow: hidden;
    text-align: right;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .profile-status.own {
    color: var(--signal);
  }
</style>
