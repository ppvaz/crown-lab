
import type { Vec2 } from '../sim/types';
import type { Camera } from './iso';
import { worldToScreen } from './iso';

export const noise = (a: number, b: number): number => {
  const n = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
  return n - Math.floor(n);
};

const mix = (from: string, to: string, t: number): string => {
  const a = Number.parseInt(from.slice(1), 16);
  const b = Number.parseInt(to.slice(1), 16);
  const ch = (shift: number): number => {
    const x = (a >> shift) & 255;
    const y = (b >> shift) & 255;
    return Math.round(x + (y - x) * t);
  };
  return `#${((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, '0')}`;
};

const CORE = '#ffffff';

export const boltPath = (
  from: Vec2,
  to: Vec2,
  seed: number,
  segments: number,
  amplitude: number,
): Vec2[] => {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy) || 1;
  const nx = -dy / length;
  const ny = dx / length;

  const points: Vec2[] = [{ ...from }];
  for (let i = 1; i < segments; i++) {
    const t = i / segments;
    const envelope = Math.sin(t * Math.PI);
    const offset = (noise(seed + i * 3.7, i) - 0.5) * 2 * amplitude * envelope;
    points.push({
      x: from.x + dx * t + nx * offset,
      y: from.y + dy * t + ny * offset,
    });
  }
  points.push({ ...to });
  return points;
};

export const strokeBolt = (
  ctx: CanvasRenderingContext2D,
  points: readonly Vec2[],
  color: string,
  width: number,
  alpha = 1,
): void => {
  if (points.length < 2) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  for (const [scale, stroke, a] of [
    [7, color, 0.09 * alpha],
    [3, color, 0.26 * alpha],
    [1.35, mix(color, CORE, 0.35), 0.8 * alpha],
    [0.5, CORE, alpha],
  ] as const) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = Math.max(0.6, width * scale);
    ctx.globalAlpha = a;
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
    ctx.stroke();
  }
  ctx.restore();
};

export const drawForkedBolt = (
  ctx: CanvasRenderingContext2D,
  from: Vec2,
  to: Vec2,
  color: string,
  seed: number,
  width: number,
  alpha = 1,
): void => {
  const SEGMENTS = 9;
  const spread = Math.hypot(to.x - from.x, to.y - from.y) * 0.13;
  const points = boltPath(from, to, seed, SEGMENTS, spread);

  for (let i = 0; i < points.length - 1; i++) {
    const t = i / (points.length - 1);
    strokeBolt(ctx, [points[i], points[i + 1]], color, width * (1 - t * 0.72), alpha);
  }

  for (let branch = 0; branch < 2; branch++) {
    const at = 2 + Math.floor(noise(seed + branch * 11, 3) * (points.length - 4));
    const root = points[at];
    const run = 0.3 + noise(seed + branch, 5) * 0.35;
    const angle = (noise(seed + branch, 7) - 0.5) * 1.6;
    const dx = to.x - root.x;
    const dy = to.y - root.y;
    const tip = {
      x: root.x + (dx * Math.cos(angle) - dy * Math.sin(angle)) * run,
      y: root.y + (dx * Math.sin(angle) + dy * Math.cos(angle)) * run,
    };
    const twig = boltPath(root, tip, seed + branch * 31, 4, spread * 0.5);
    strokeBolt(ctx, twig, color, width * 0.45, alpha * 0.6);
  }
};

export const drawDischargeGlow = (
  ctx: CanvasRenderingContext2D,
  at: Vec2,
  color: string,
  radiusPx: number,
  alpha = 1,
): void => {
  if (radiusPx <= 0) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const gradient = ctx.createRadialGradient(at.x, at.y, 0, at.x, at.y, radiusPx);
  gradient.addColorStop(0, mix(color, CORE, 0.7));
  gradient.addColorStop(0.35, color);
  gradient.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.globalAlpha = 0.55 * alpha;
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.arc(at.x, at.y, radiusPx, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
};

export const drawLightningField = (
  ctx: CanvasRenderingContext2D,
  cam: Camera,
  origin: Vec2,
  facing: number,
  range: number,
  arcDeg: number,
  color: string,
  timeMs: number,
  intensity = 1,
  targets: readonly { at: Vec2; liftPx: number }[] = [],
  liftPx = 0,
): void => {
  const half = (arcDeg * Math.PI) / 360;
  const ground = worldToScreen(cam, origin);
  const o = { x: ground.x, y: ground.y - liftPx };
  const frame = Math.floor(timeMs / 60);

  const pulse = 0.85 + 0.15 * Math.sin(timeMs / 90);
  if (liftPx > 0) {
    drawChargeAura(ctx, { x: ground.x, y: ground.y - liftPx * 0.9 }, liftPx * 1.8, color, timeMs, intensity);
  }
  drawDischargeGlow(ctx, o, color, 26 * cam.zoom * intensity * pulse, intensity);
  drawDischargeGlow(ctx, o, CORE, 8 * cam.zoom * intensity * pulse, intensity);

  if (targets.length > 0) {
    const flick = Math.floor(timeMs / 50);
    for (let i = 0; i < targets.length; i++) {
      const ground = worldToScreen(cam, targets[i].at);
      const tip = { x: ground.x, y: ground.y - targets[i].liftPx };
      for (let strand = 0; strand < 2; strand++) {
        drawArc(
          ctx,
          o,
          tip,
          color,
          i * 23.7 + strand * 5.1 + flick * 3.3,
          (strand === 0 ? 2.4 : 1.1) * cam.zoom,
          intensity * (strand === 0 ? 1 : 0.6),
          strand === 0 ? 3 : 1,
        );
      }
      drawDischargeGlow(ctx, tip, color, 15 * cam.zoom * intensity, intensity * 0.9);
      drawShockedBody(ctx, tip, targets[i].liftPx, color, timeMs, i, intensity);
    }
    return;
  }

  const bolts = Math.max(3, Math.round(5 * intensity));
  for (let i = 0; i < bolts; i++) {
    const aim = facing - half + ((i + 0.5) / bolts) * half * 2;
    const reach = range * (0.72 + noise(i, frame) * 0.28);
    const tip = worldToScreen(cam, {
      x: origin.x + Math.cos(aim) * reach,
      y: origin.y + Math.sin(aim) * reach,
    });
    drawForkedBolt(ctx, o, tip, color, i * 17.3 + frame * 2.7, 1.6 * cam.zoom, intensity);
  }
};

export const drawShockedBody = (
  ctx: CanvasRenderingContext2D,
  centre: Vec2,
  liftPx: number,
  color: string,
  timeMs: number,
  seed: number,
  intensity = 1,
): void => {
  const half = Math.max(6, liftPx * 0.9);
  const frame = Math.floor(timeMs / 34);

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = 0.5 * intensity;
  const halo = ctx.createRadialGradient(centre.x, centre.y, 0, centre.x, centre.y, half * 1.5);
  halo.addColorStop(0, color);
  halo.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(centre.x, centre.y, half * 1.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  for (let i = 0; i < 3; i++) {
    const a = noise(seed * 5.3 + i, frame) * Math.PI * 2;
    const b = noise(seed * 5.3 + i, frame + 91) * Math.PI * 2;
    const r = half * (0.45 + noise(i, frame + seed) * 0.5);
    const from = { x: centre.x + Math.cos(a) * r * 0.7, y: centre.y + Math.sin(a) * r };
    const to = { x: centre.x + Math.cos(b) * r * 0.7, y: centre.y + Math.sin(b) * r };
    strokeBolt(ctx, boltPath(from, to, seed + i * 13 + frame, 4, r * 0.35), color, 1.1, intensity);
  }
};

const TAU = Math.PI * 2;

export const fractalBolt = (
  from: Vec2,
  to: Vec2,
  seed: number,
  depth = 4,
  roughness = 0.3,
): Vec2[] => {
  let points: Vec2[] = [from, to];
  let amplitude = Math.hypot(to.x - from.x, to.y - from.y) * roughness;
  for (let level = 0; level < depth; level++) {
    const next: Vec2[] = [points[0]];
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i];
      const b = points[i + 1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const length = Math.hypot(dx, dy) || 1;
      const offset = (noise(seed + level * 7.13 + i * 1.31, level + i * 0.7) - 0.5) * 2 * amplitude;
      next.push({ x: (a.x + b.x) / 2 - (dy / length) * offset, y: (a.y + b.y) / 2 + (dx / length) * offset }, b);
    }
    points = next;
    amplitude *= 0.5;
  }
  return points;
};

export const drawArc = (
  ctx: CanvasRenderingContext2D,
  from: Vec2,
  to: Vec2,
  color: string,
  seed: number,
  width: number,
  alpha = 1,
  forks = 2,
): void => {
  if (alpha <= 0) return;
  const points = fractalBolt(from, to, seed);
  strokeBolt(ctx, points, color, width, alpha);
  const span = Math.hypot(to.x - from.x, to.y - from.y);
  for (let f = 0; f < forks; f++) {
    const at = 3 + Math.floor(noise(seed + f * 9.7, 2) * (points.length - 6));
    const root = points[at];
    const ahead = points[at + 1];
    const behind = points[at - 1];
    const heading = Math.atan2(ahead.y - behind.y, ahead.x - behind.x)
      + (noise(seed + f, 4) - 0.5) * 1.5;
    const reach = span * (0.16 + noise(seed + f, 6) * 0.22);
    const tip = { x: root.x + Math.cos(heading) * reach, y: root.y + Math.sin(heading) * reach };
    strokeBolt(ctx, fractalBolt(root, tip, seed + f * 13.1, 3, 0.38), color, width * 0.42, alpha * 0.7);
  }
};

export const drawChargeAura = (
  ctx: CanvasRenderingContext2D,
  centre: Vec2,
  heightPx: number,
  color: string,
  timeMs: number,
  intensity: number,
): void => {
  if (intensity <= 0 || heightPx <= 0) return;
  const frame = Math.floor(timeMs / 45);
  const rx = heightPx * 0.34;
  const ry = heightPx * 0.58;
  drawDischargeGlow(ctx, centre, color, ry * 1.15, intensity * 0.55);
  const arcs = 2 + Math.round(intensity * 2);
  for (let i = 0; i < arcs; i++) {
    const a = noise(i * 3.1, frame) * TAU;
    const b = a + (0.6 + noise(i, frame + 17) * 1.4) * (noise(i, frame + 5) > 0.5 ? 1 : -1);
    const from = { x: centre.x + Math.cos(a) * rx, y: centre.y + Math.sin(a) * ry };
    const to = { x: centre.x + Math.cos(b) * rx, y: centre.y + Math.sin(b) * ry };
    drawArc(ctx, from, to, color, i * 7.7 + frame * 1.9, 0.9, intensity * 0.85, 0);
  }
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = '#ffffff';
  for (let i = 0; i < 6; i++) {
    const rise = ((timeMs / 700) + noise(i, 9)) % 1;
    const x = centre.x + (noise(i, 2) - 0.5) * rx * 2.2;
    const y = centre.y + ry * 0.9 - rise * ry * 2.4;
    ctx.globalAlpha = intensity * Math.sin(rise * Math.PI) * 0.9;
    ctx.fillRect(x - 0.8, y - 1.6, 1.6, 3.2);
  }
  ctx.restore();
};
