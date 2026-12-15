import { describe, expect, it } from 'vitest';

import { createActorAnimator } from '../src/render/actor-animation-lab';

const pose = () => ({ t: new Float32Array(3), r: new Float32Array(4), s: new Float32Array(3) });
const actor = (x = 0, y = 0) => ({ pos: { x, y }, facing: 0 });

describe('actor animator', () => {
  it('keeps each actor on its own pose and fade, even when they share a renderer', () => {
    const animate = createActorAnimator(pose);
    const a = actor();
    const b = actor(3, 0);
    animate(a, 'idle', 0, 0.2);
    animate(b, 'idle', 0, 0.2);

    const walking = animate(a, 'walk', 16, 0.2);
    const idle = animate(b, 'idle', 16, 0.2);

    expect(walking.blend).toBeGreaterThan(0);
    expect(idle.blend).toBe(0);
    expect(idle.pose).not.toBe(walking.pose);
  });

  it('advances the walk cycle with distance covered, not with time', () => {
    const animate = createActorAnimator(pose);
    const a = actor();
    animate(a, 'walk', 0, 0);
    expect(animate(a, 'walk', 100, 0).phase).toBe(0);

    a.pos.x = 0.85;
    expect(animate(a, 'walk', 116, 0).phase).toBeCloseTo(0.5);
  });

  it('snaps into an attack in 55 ms so the swing lands on the sim frame', () => {
    const animate = createActorAnimator(pose);
    const a = actor();
    animate(a, 'idle', 0, 0.25);
    animate(a, 'attackLight', 16, 0.25);
    expect(animate(a, 'attackLight', 71, 0.25).blend).toBe(0);
  });

  it('starts over after a gap instead of fading from a stale pose', () => {
    const animate = createActorAnimator(pose);
    const a = actor();
    animate(a, 'idle', 0, 0.2);
    expect(animate(a, 'walk', 1000, 0.2).blend).toBe(0);
  });
});
