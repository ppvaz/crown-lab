import type { Vec2 } from '../sim/types';
import type { Camera } from './iso';
import { worldToScreen } from './iso';
import { drawArc, drawDischargeGlow, fractalBolt, noise } from './lightning';

const TAU = Math.PI * 2;

const SKY_HEIGHT_PX = 430;

const restrike = (t: number): number => {
  if (t < 0.16) return 1;
  if (t < 0.3) return 0.3;
  if (t < 0.42) return 0.95;
  return Math.max(0, 1 - (t - 0.42) / 0.58) * 0.55;
};

export const drawSkyStrike = (
  ctx: CanvasRenderingContext2D,
  ground: Vec2,
  liftPx: number,
  color: string,
  seed: number,
  t: number,
  zoom: number,
): void => {
  if (t >= 1) return;
  const alpha = restrike(t);
  const hit = { x: ground.x, y: ground.y - liftPx };
  const top = { x: ground.x + (noise(seed, 1) - 0.5) * 90 * zoom, y: ground.y - SKY_HEIGHT_PX * zoom };
  const pass = t < 0.3 ? 0 : 1;
  drawArc(ctx, top, hit, color, seed + pass * 0.71, 3.1 * zoom, alpha, 3);
  drawArc(ctx, hit, { x: ground.x, y: ground.y }, color, seed + 5.5 + pass, 1.6 * zoom, alpha, 1);

  drawDischargeGlow(ctx, ground, color, 60 * zoom * (1 - t * 0.5), alpha);
  drawDischargeGlow(ctx, hit, '#ffffff', 22 * zoom * (1 - t), alpha);

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = '#ffffff';
  ctx.lineCap = 'round';
  const rays = 7;
  for (let i = 0; i < rays; i++) {
    const a = (i / rays) * TAU + noise(seed, i) * 0.8;
    const r = (14 + noise(seed + i, 3) * 20) * zoom * (0.6 + t);
    ctx.globalAlpha = alpha * 0.8 * (1 - t);
    ctx.lineWidth = 1.4 * zoom;
    ctx.beginPath();
    ctx.moveTo(hit.x + Math.cos(a) * r * 0.35, hit.y + Math.sin(a) * r * 0.35 * 0.6);
    ctx.lineTo(hit.x + Math.cos(a) * r, hit.y + Math.sin(a) * r * 0.6);
    ctx.stroke();
  }
  ctx.restore();
};

export const drawScorch = (
  ctx: CanvasRenderingContext2D,
  cam: Camera,
  at: Vec2,
  color: string,
  seed: number,
  t: number,
): void => {
  if (t >= 1) return;
  const p = worldToScreen(cam, at);
  const r = 26 * cam.zoom;
  const fade = 1 - t;
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.scale(1, 0.5);
  const burn = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
  burn.addColorStop(0, `rgba(4,6,12,${(0.78 * fade).toFixed(3)})`);
  burn.addColorStop(0.6, `rgba(4,6,12,${(0.4 * fade).toFixed(3)})`);
  burn.addColorStop(1, 'rgba(4,6,12,0)');
  ctx.fillStyle = burn;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.fill();

  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const glow = fade * fade;
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * TAU + noise(seed, k) * 0.7;
    const reach = r * (0.55 + noise(seed + k, 2) * 0.75);
    const crack = fractalBolt({ x: 0, y: 0 }, { x: Math.cos(a) * reach, y: Math.sin(a) * reach },
      seed + k * 3.3, 3, 0.22);
    for (const [width, stroke, alpha] of [[3.2, color, 0.35], [1.1, '#ffffff', 0.85]] as const) {
      ctx.globalAlpha = alpha * glow;
      ctx.strokeStyle = stroke;
      ctx.lineWidth = width * cam.zoom;
      ctx.beginPath();
      ctx.moveTo(crack[0].x, crack[0].y);
      for (let i = 1; i < crack.length; i++) ctx.lineTo(crack[i].x, crack[i].y);
      ctx.stroke();
    }
  }
  ctx.restore();
};
