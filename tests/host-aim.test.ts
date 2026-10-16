import { describe, expect, it } from 'vitest';
import { autoAimFacing, installAimResolvers } from '../src/app/host-aim';
import { InputSource } from '../src/app/input';
import { resolveChoiceInput } from '../scripts/choice-probe';
import { createWorld } from '../src/sim/encounter';
import { stepWorld } from '../src/sim/world';
import { fingerprintWorld } from '../src/sim/fingerprint';
import { NEUTRAL_INTENT } from '../src/sim/types';
import { isQuantized } from '../src/sim/intent';
import { ENCOUNTERS } from '../src/lab/encounters';
import type { Camera } from '../src/render/iso';
import { cfg, noSlowMo } from './support/world';

const fixture = () => {
  const combat = cfg();
  const encounter = ENCOUNTERS.court_45s;
  const world = createWorld(encounter, combat, 1);
  stepWorld(world, [NEUTRAL_INTENT], combat, noSlowMo(), encounter);
  world.players[0].pos = { x: 0, y: 0 };
  world.enemies[0].pos = { x: 4, y: 0 };
  world.enemies[1].pos = { x: 0, y: 2 };
  return world;
};

describe('the shared host aim rule', () => {
  it('chooses nearest living bodies and preserves roster-order ties', () => {
    const world = fixture();
    const king = world.players[0];
    const before = fingerprintWorld(world);
    expect(autoAimFacing(world, king, 'nearest')).toBeCloseTo(Math.PI / 2);
    expect(fingerprintWorld(world)).toBe(before);
    world.enemies[0].pos = { x: 2, y: 0 };
    expect(autoAimFacing(world, king, 'nearest')).toBe(0);
    world.enemies.reverse();
    expect(autoAimFacing(world, king, 'nearest')).toBeCloseTo(Math.PI / 2);
    world.enemies[0].state.kind = 'dead';
    expect(autoAimFacing(world, king, 'nearest')).toBe(0);
  });

  it('returns null at the near-coincident cutoff instead of silently selecting another body', () => {
    const world = fixture();
    world.enemies[0].pos = { x: 0.01, y: 0 };
    expect(autoAimFacing(world, world.players[0], 'nearest')).toBeNull();
    world.enemies.length = 0;
    expect(autoAimFacing(world, world.players[0], 'nearest')).toBeNull();
  });

  it('keeps the existing threat strategy distinct from nearest', () => {
    const world = fixture();
    world.enemies[0].state.kind = 'telegraph';
    world.enemies[0].state.elapsedMs = 100;
    world.enemies[1].state.kind = 'idle';
    expect(autoAimFacing(world, world.players[0], 'threat')).toBe(0);
    expect(autoAimFacing(world, world.players[0], 'nearest')).toBeCloseTo(Math.PI / 2);
    world.enemies[0].state.kind = 'idle';
    expect(autoAimFacing(world, world.players[0], 'threat')).toBeNull();
  });

  it('resolves relative to the supplied king, not an implicit seat zero', () => {
    const world = fixture();
    const otherKing = structuredClone(world.players[0]);
    otherKing.pos = { x: 5, y: 0 };
    expect(Math.abs(autoAimFacing(world, otherKing, 'nearest')!)).toBeCloseTo(Math.PI);
  });
});

describe('probe boundary fidelity', () => {
  it('agrees with real InputSource sampling for touch movement and automatic facing', () => {
    const world = fixture();
    const input = new InputSource({} as HTMLElement);
    installAimResolvers(input, {} as Camera, () => world.players[0], () => world);
    input.aimMode = 'auto_nearest';
    input.setTouchMove(1, 0.5);
    const proposal = { ...NEUTRAL_INTENT, move: { x: 1.5, y: -0.5 }, facing: Math.PI, aimDistance: 7 };
    const before = structuredClone(proposal);
    const resolved = resolveChoiceInput('host-auto-nearest', world, proposal);
    expect(resolved).toEqual(input.sample(true));
    expect(isQuantized(resolved)).toBe(true);
    expect(proposal).toEqual(before);
  });

  it('keeps explicit-grid facing distinct while sharing the movement/grid boundary', () => {
    const world = fixture();
    const proposal = { ...NEUTRAL_INTENT, move: { x: 1.5, y: -0.5 }, facing: Math.PI };
    const explicit = resolveChoiceInput('explicit-grid', world, proposal);
    const automatic = resolveChoiceInput('host-auto-nearest', world, proposal);
    expect(explicit.move).toEqual(automatic.move);
    expect(explicit.facing).toBeCloseTo(Math.PI);
    expect(automatic.facing).toBeCloseTo(Math.PI / 2);
    expect(resolveChoiceInput('raw-explicit', world, proposal)).toBe(proposal);
  });
});
