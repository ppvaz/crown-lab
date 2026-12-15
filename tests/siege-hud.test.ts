import { describe, expect, it } from 'vitest';

import type { EncounterDef, World } from '../src/sim/types';
import { siegeProgress } from '../src/render/siege-hud-lab';

const def = { waves: [0, 10_000, 20_000, 30_000, 40_000, 50_000].map((atMs) => ({ atMs })) } as unknown as EncounterDef;
const at = (nextWave: number, elapsedMs: number) =>
  siegeProgress(def, { nextWave, elapsedMs } as World['encounter']);

describe('siege HUD progress', () => {
  it('counts down to the next wave and fills the bar between waves', () => {
    const p = at(2, 15_000);
    expect(p.wave).toBe(2);
    expect(p.time).toBe(5);
    expect(p.progress).toBeCloseTo(0.5);
    expect(p.alert).toBe(false);
  });

  it('raises the alert once the gates start opening', () => {
    expect(at(2, 18_000).alert).toBe(true);
  });

  it('places the wave inside its five-wave beat and warns before the boss', () => {
    expect(at(4, 35_000)).toMatchObject({ beat: 4, bossNext: true });
    expect(at(5, 45_000)).toMatchObject({ beat: 5, bossNext: false });
  });

  it('stops the timer after the last wave', () => {
    expect(at(6, 60_000)).toMatchObject({ time: null, progress: 1, alert: false });
  });
});
