import { describe, expect, it } from 'vitest';
import { branchIntent, choiceFrontier, probeChoices, type Choice } from '../scripts/choice-probe';
import { Pilot, PILOT_SKILLS } from '../src/lab/pilot';
import { runPilotEncounter } from '../src/lab/pilot-run';
import { createWorld } from '../src/sim/encounter';
import { stepWorld } from '../src/sim/world';
import { NEUTRAL_INTENT } from '../src/sim/types';
import { ENCOUNTERS } from '../src/lab/encounters';
import { cfg, noSlowMo } from './support/world';

describe('pilot counterfactual snapshots', () => {
  it('isolates every private state field and reproduces a continuation from both copies', () => {
    const pilot = new Pilot(PILOT_SKILLS.steady, 11);
    const before = JSON.stringify(pilot);
    const fork = pilot.fork();
    expect(JSON.stringify(fork)).toBe(before);
    const combat = cfg();
    const world = createWorld(ENCOUNTERS.kernel_guard, combat, 1);
    const replayWorld = structuredClone(world);
    const other = pilot.fork();
    for (let tick = 0; tick < 500 && world.outcome === 'running'; tick++) {
      const input = fork.intent(world, combat);
      expect(other.intent(replayWorld, combat)).toEqual(input);
      stepWorld(world, [input], combat, noSlowMo(), ENCOUNTERS.kernel_guard);
      stepWorld(replayWorld, [input], combat, noSlowMo(), ENCOUNTERS.kernel_guard);
    }
    expect(JSON.stringify(pilot)).toBe(before);
    fork.skill.reactionMs += 1;
    expect(JSON.stringify(pilot)).toBe(before);
    expect(JSON.stringify(pilot.fork())).toBe(before);
  });
});

describe('choice utility does not count every different input as useful', () => {
  const branch = (choice: Choice, damage: number, stamina: number) => ({ choice, accepted: true,
    outcome: 'cleared', damageTaken: 0, remainingTicks: 1000,
    local: { damageTaken: 0, enemyDamage: damage, kills: 0, stamina } });

  it('keeps real resource trade-offs and collapses duplicated objective profiles', () => {
    const result = choiceFrontier([branch('baseline', 40, 80), branch('heavy', 50, 70),
      branch('light', 20, 95), branch('step-left', 20, 95), branch('step-right', 20, 95),
      branch('wait', 0, 60)]);
    expect(result.viableChoices).toContain('wait');
    expect(result.frontierChoices).not.toContain('wait');
    expect(result.distinctProfiles).toBe(2);
    expect(result.multipleTradeoffs).toBe(true);
  });

  it('does not promote ignored commands, failures or excessive costs', () => {
    const heavy = { ...branch('heavy', 99, 100), accepted: false };
    const light = { ...branch('light', 99, 100), outcome: 'running' };
    const step = { ...branch('step-left', 99, 100), damageTaken: 21 };
    const wait = { ...branch('wait', 99, 100), remainingTicks: 1251 };
    expect(choiceFrontier([branch('baseline', 40, 80), heavy, light, step, wait]).viableChoices).toEqual([]);
  });

  it('absorbs sub-bin differences and requires a completing baseline', () => {
    const candidates = [branch('baseline', 40, 80), branch('light', 20.1, 95.1), branch('heavy', 20.2, 95.2)];
    expect(choiceFrontier(candidates).distinctProfiles).toBe(1);
    candidates[0].outcome = 'dead';
    expect(choiceFrontier(candidates).viableChoices).toEqual([]);
  });
});

describe('the applied intervention is bounded', () => {
  it('presses once, resumes the original policy, and leaves its proposal untouched', () => {
    const proposal = { ...NEUTRAL_INTENT, move: { x: 1, y: 0 }, guardPressed: true };
    expect(branchIntent('heavy', 0, 24, 0, proposal).heavyPressed).toBe(true);
    expect(branchIntent('heavy', 1, 24, 0, proposal).heavyPressed).toBe(false);
    expect(branchIntent('heavy', 24, 24, 0, proposal)).toBe(proposal);
    expect(branchIntent('baseline', 0, 24, 0, proposal)).toBe(proposal);
    expect(proposal.guardPressed).toBe(true);
    expect(proposal.heavyPressed).toBe(false);
  });

  it('samples actual openings and verifies every fork against its own exact replay', () => {
    const result = probeChoices({ encounterId: 'court_45s', skillId: 'steady', seed: 1, maxAnchors: 1 });
    expect(result.openings).toHaveLength(1);
    expect(result.openings[0].branches).toHaveLength(6);
    expect(result.openings[0].branches.every(branch => branch.exactReplayOk)).toBe(true);
    expect(result.openings[0].branches[0].finalFingerprint).toBe(result.baselineFingerprint);
    const liveControl = runPilotEncounter({ encounterId: 'court_45s', skillId: 'steady', seed: 1,
      maxMs: 75000, startedAt: '1970-01-01T00:00:00.000Z' });
    expect(result.baselineFingerprint).toBe(liveControl.finalFingerprint);
    expect(result.openings[0].branches.every(branch => branch.initialFingerprint === result.openings[0].initialFingerprint)).toBe(true);
  });

  it('reports a missing opportunity and rejects malformed budgets', () => {
    expect(probeChoices({ encounterId: 'court_45s', skillId: 'steady', seed: 1, maxMs: 1 }).openings).toEqual([]);
    expect(() => probeChoices({ encounterId: 'court_45s', skillId: 'steady', seed: 1,
      decisionTicks: 200, horizonTicks: 100 })).toThrow('invalid choice probe budget');
  });

  it('matches aim arms to one snapshot and preserves independent from-spawn replay', () => {
    const result = probeChoices({ encounterId: 'court_45s', skillId: 'steady', seed: 1,
      maxAnchors: 1, aimCompare: true });
    expect(result.aimComparisons).toHaveLength(1);
    const comparison = result.aimComparisons[0];
    expect(comparison.conditions).toHaveLength(3);
    expect(comparison.conditions.every(condition => condition.opening.initialFingerprint === comparison.initialFingerprint)).toBe(true);
    expect(comparison.conditions.every(condition => condition.opening.branches.every(branch => branch.exactReplayOk))).toBe(true);
    expect(comparison.referencePolicy).toBe('explicit-grid');
    expect(result.fromSpawn).toHaveLength(3);
    expect(result.fromSpawn.every(trace => trace.exactReplayOk)).toBe(true);
    expect(result.fromSpawn[0].finalFingerprint).toBe(result.baselineFingerprint);
    expect(result.fromSpawn[2].changedAimTicks).toBeGreaterThan(0);
  });
});
