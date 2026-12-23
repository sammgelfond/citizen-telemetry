/** Colours are added up as light, not as the screen's numbers: one table for each way. The way back is read by square root. */
export const LINEAR = Float32Array.from({ length: 256 }, (_, value) => (value / 255) ** 2.2);
const STEPS = 1023;
const SCREEN = Uint8Array.from({ length: STEPS + 1 }, (_, step) => Math.round(255 * (step / STEPS) ** (2 / 2.2)));
export const onScreen = (light: number) => SCREEN[Math.min(STEPS, Math.sqrt(light) * STEPS) | 0];
