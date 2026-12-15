import { describe, expect, it } from 'vitest';
import { fractalBolt } from '../src/render/lightning';
import { FxLayer } from '../src/render/fx';
import { makeCamera } from '../src/render/iso';
import { createWorld } from '../src/sim/encounter';
import { stepWorld } from '../src/sim/world';
import type { SimEvent } from '../src/sim/types';
import { cfg, intent, noSlowMo, oneEnemy } from './support/world';

const W = 1280;
const H = 720;

const recorder = () => {
  const fills: { w: number; h: number; alpha: number }[] = [];
  const target: Record<string, unknown> = {
    canvas: { width: W, height: H },
    globalAlpha: 1,
    createRadialGradient: () => ({ addColorStop: () => {} }),
    fillRect(this: { globalAlpha: number }, _x: number, _y: number, w: number, h: number) {
      fills.push({ w, h, alpha: this.globalAlpha });
    },
  };
  const ctx = new Proxy(target, {
    get: (obj, prop: string) => (prop in obj ? obj[prop] : () => {}),
    set: (obj, prop: string, value) => {
      obj[prop] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  const screenFlashes = () => fills.filter((f) => f.w === W && f.h === H && f.alpha > 0).length;
  return { ctx, screenFlashes };
};

describe('fractalBolt', () => {
  it('keeps its endpoints and draws the same path for the same seed', () => {
    const from = { x: 0, y: 0 };
    const to = { x: 200, y: -300 };
    const path = fractalBolt(from, to, 4.2);
    expect(path).toHaveLength(17);
    expect(path[0]).toEqual(from);
    expect(path[path.length - 1]).toEqual(to);
    expect(fractalBolt(from, to, 4.2)).toEqual(path);
    expect(fractalBolt(from, to, 9.1)).not.toEqual(path);
  });
});

describe('a channelled lightning strike', () => {
  it('flashes the whole screen at most once every 700 ms while it ticks every 200 ms', () => {
    const def = oneEnemy('guard', { x: 3, y: 0 });
    const world = createWorld(def, cfg(), 1);
    stepWorld(world, [intent()], cfg(), noSlowMo(), def);
    const target = world.enemies[0];
    const fx = new FxLayer();
    const cam = makeCamera(W, H);
    const { ctx, screenFlashes } = recorder();
    let onsets = 0;
    let lit = false;
    for (let ms = 0; ms < 2000; ms += 50) {
      const events: SimEvent[] = ms % 200 === 0
        ? [{ tick: ms, type: 'power_hit', actor: world.players[0].id, target: target.id, data: { power: 'lightning' } }]
        : [];
      fx.consume(events, world);
      const before = screenFlashes();
      fx.drawAir(ctx, cam);
      const now = screenFlashes() > before;
      if (now && !lit) onsets++;
      lit = now;
      fx.update(50);
    }
    expect(onsets).toBe(3);
  });
});
