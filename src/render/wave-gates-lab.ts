import { BOSS_EVERY, ETERNAL_SIEGE_ID } from '../lab/eternal-siege';

import type { Camera } from './iso';
import { worldToScreen } from './iso';
import type { EncounterDef, World } from '../sim/types';
import type { Palette } from './palette';
import type { FloorPad } from './draw';

export const GATE_LEAD_MS = 2200;

const GATE_RADIUS = 0.72;

const TAU = Math.PI * 2;

export const waveGatePads = (
  ctx: CanvasRenderingContext2D,
  world: World,
  cam: Camera,
  pal: Palette,
  def: EncounterDef,
): FloorPad[] => {
  const wave = def.waves[world.encounter.nextWave];
  if (wave === undefined || wave.atMs === null) return [];
  const remaining = wave.atMs - world.encounter.elapsedMs;
  if (remaining > GATE_LEAD_MS || remaining < 0) return [];

  const urgency = 1 - remaining / GATE_LEAD_MS;


  const seen = new Set<string>();
  const pads: FloorPad[] = [];
  for (const spawn of wave.spawns) {
    const key = `${spawn.at.x},${spawn.at.y}`;
    if (seen.has(key)) continue;
    seen.add(key);
    pads.push({
      at: spawn.at,
      draw: () => {
        const p = worldToScreen(cam, spawn.at);
        const rx = GATE_RADIUS * 32 * cam.zoom;
        const ry = rx * 0.5;
        if (def.id === ETERNAL_SIEGE_ID) {
          const boss = (world.encounter.nextWave + 1) % BOSS_EVERY === 0 && spawn === wave.spawns[0];
          drawGate(ctx, p.x, p.y, rx, urgency, boss);
          return;
        }
        const alpha = ctx.globalAlpha;
        ctx.strokeStyle = pal.telegraph;
        ctx.globalAlpha = (0.18 + urgency * 0.5) * alpha;
        ctx.lineWidth = Math.max(1, (1 + urgency * 1.6) * cam.zoom);
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, rx, ry, 0, 0, TAU);
        ctx.stroke();
        ctx.globalAlpha = (0.12 + urgency * 0.38) * alpha;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, rx * urgency, ry * urgency, 0, 0, TAU);
        ctx.stroke();
        ctx.globalAlpha = alpha;
      },
    });
  }
  return pads;
};

function drawGate(ctx: CanvasRenderingContext2D, x: number, y: number, r: number,
                  t: number, boss: boolean) {
  ctx.save();
  ctx.translate(x, y);
  const hue = boss ? '#ff445c' : '#ffac50';
  const h = r * (boss ? 3.8 : 2.4) * (0.3 + 0.7 * t);
  ctx.globalAlpha *= 0.5 + 0.5 * t;
  const glow = ctx.createLinearGradient(0,0,0,-h);
  glow.addColorStop(0, hue + '80');
  glow.addColorStop(1, hue + '00');
  ctx.fillStyle = glow;
  ctx.fillRect(-r,-h,2*r,h);
  for (let i = 0; i < 9; i++) {
    const u = (i*0.618 + t * 1.8) % 1;
    ctx.fillStyle = i % 2 ? hue : '#fff3b8';
    ctx.fillRect(Math.sin(i*3.7)*r*0.79, -u*h, 1.6, 2.4);
  }
  ctx.scale(1,0.5);
  ctx.lineWidth = 2;
  ctx.strokeStyle = hue;
  ctx.beginPath();
  ctx.arc(0,0,r,0,TAU);
  ctx.stroke();
  ctx.strokeStyle = '#fff1c6';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0,0,r*0.8,-TAU/4,(t-0.25)*TAU);
  ctx.stroke();
  ctx.restore();
}
