import { describe, expect, it } from 'vitest';
// @ts-expect-error — pure tooling module checked by tsconfig.scripts.json.
import { qualifyReserve, reservePolicies, RESERVE_CRITERIA } from '../scripts/lib/capacity-reserve.mjs';

const phases = [0, 30, 60, 90];
const fixture = (): Array<Record<string, any>> => [1, 2, 3, 4].flatMap(seed => {
  const common = { encounterId: 'court', skillId: 'steady', split: 'holdout', seed,
    damageTaken: 0, durationMs: 1000, outcome: 'cleared', replayOk: true };
  return [
    { ...common, policy: 'baseline' },
    { ...common, policy: 'no-response', outcome: 'dead', enemyAttacks: 1, hitsTaken: 1 },
    ...phases.map(phaseTicks => ({ ...common, policy: `phase-${phaseTicks}`,
      changedIntentTicks: 2, neutralInputTicks: 6, damageTaken: 10,
      inputBlackout: { everyTicks: 120, durationTicks: 6, phaseTicks } })),
  ];
});
const assess = (rows: Array<Record<string, any>>) => qualifyReserve(rows, RESERVE_CRITERIA, phases);

describe('interruption qualification has controls and explicit denominators', () => {
  it('builds the declared exact-tick phases and durations from the actual tick size', () => {
    const design = reservePolicies(1000 / 120);
    expect(design.policies).toHaveLength(14);
    expect(design.expectedPhases).toEqual(phases);
    const blackouts = design.policies.filter((policy: any) => policy.inputBlackout);
    expect(new Set(blackouts.map((policy: any) => policy.inputBlackout.durationTicks))).toEqual(new Set([6, 12, 24]));
    expect(() => reservePolicies(7)).toThrow('exact tick count');
  });

  it('requires all phases, credible threat and reliable baseline before qualifying a duration', () => {
    const result = assess(fixture());
    expect(result.phases.every((phase: any) => phase.qualifies)).toBe(true);
    expect(result.durations[0].qualifies).toBe(true);
    expect(result.phases[0].pairedClearDenominator).toBe(4);
  });

  it('does not let a favorable phase hide a damaging or failed phase', () => {
    const rows = fixture();
    const bad = rows.find(row => row.policy === 'phase-30' && row.seed === 1)!;
    bad.outcome = 'dead';
    bad.damageTaken = 100;
    const result = assess(rows);
    const phase = result.phases.find((row: any) => row.policy === 'phase-30');
    expect(phase.retainedClearFraction).toBe(0.75);
    expect(phase.meanExtraDamage).toBe(32.5);
    expect(phase.checks.damageBudget).toBe(false);
    expect(result.durations[0].qualifies).toBe(false);
  });

  it('refuses absent negative-control threat, inactive interventions and broken replays', () => {
    for (const axis of ['threat', 'inactive', 'replay']) {
      const rows = fixture();
      if (axis === 'threat') rows.find(row => row.policy === 'no-response')!.outcome = 'running';
      if (axis === 'inactive') rows.find(row => row.policy === 'phase-0')!.changedIntentTicks = 0;
      if (axis === 'replay') rows.find(row => row.policy === 'baseline')!.replayOk = false;
      expect(assess(rows).durations[0].qualifies, axis).toBe(false);
    }
  });

  it('does not qualify sparse samples or incomplete phase coverage', () => {
    expect(assess(fixture().filter(row => row.seed !== 4)).durations[0].qualifies).toBe(false);
    expect(assess(fixture().filter(row => row.policy !== 'phase-90')).durations[0].completePhases).toBe(false);
  });

  it('does not call an unreliable baseline evidence of tolerance', () => {
    const rows = fixture();
    for (const row of rows.filter(row => row.policy === 'baseline')) row.outcome = 'dead';
    const result = assess(rows);
    expect(result.phases[0].pairedClearDenominator).toBe(0);
    expect(result.phases[0].retainedClearFraction).toBeNull();
    expect(result.durations[0].qualifies).toBe(false);
  });

  it('rejects missing pairs and duplicate rows rather than flattering the sample size', () => {
    expect(() => assess(fixture().slice(1))).toThrow('unbalanced');
    const rows = fixture();
    rows.push(rows[0]);
    expect(() => assess(rows)).toThrow('duplicate');
  });
});
