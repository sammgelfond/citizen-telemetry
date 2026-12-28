/** How many seconds the G-force instrument looks back, and how many each of its steps lasts. */
export const SPAN = 120;
const STEP = 2;

/** The G of the last two minutes, the most of every two seconds. Kept while no instrument shows it. */
class GTrail {
  /** `at`: in steps since 1970. */
  steps = $state.raw<{ at: number; g: number }[]>([]);

  see(g: number | null, now = Date.now()): void {
    if (g === null) return;
    const at = Math.floor(now / 1000 / STEP);
    const last = this.steps.at(-1);
    if (last?.at !== at) this.steps = [...this.steps.filter((step) => step.at > at - SPAN / STEP), { at, g }];
    else if (g > last.g) this.steps = [...this.steps.slice(0, -1), { at, g }];
  }

  /** Each step's place, 0 (two minutes ago) to 1 (now), in runs without a hole. */
  runs(): { x: number; g: number }[][] {
    const now = this.steps.at(-1)?.at ?? 0;
    const runs: { x: number; g: number }[][] = [];
    let before = -Infinity;
    for (const { at, g } of this.steps) {
      if (at - before > 5) runs.push([]);
      runs.at(-1)!.push({ x: 1 - ((now - at) * STEP) / SPAN, g });
      before = at;
    }
    return runs;
  }
}

export const gTrail = new GTrail();
