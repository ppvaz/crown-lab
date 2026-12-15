import type { Vec2 } from '../sim/types';
import type { FacadeWall } from './facade';
import { WALL_HEIGHT } from './facade';
import { ELEVATION_Y, ISO_X, worldToScreen, type Camera } from './iso';

type Paint = CanvasRenderingContext2D;

export const sunCourt = (id: string) => id === 'wayfarer_court' || id === 'kernel_guard';

function ring(c: Paint, r: number, width: number, color: string) {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.beginPath();
  c.arc(0, 0, r, 0, Math.PI * 2);
  c.stroke();
}

function compass(c: Paint, radius: number, color: string) {
  c.save();
  c.scale(radius, radius);
  ring(c, 1, 0.016, color);
  ring(c, 0.94, 0.009, color);
  ring(c, 0.39, 0.018, color);
  c.fillStyle = color;
  c.beginPath();
  for (let n = 0; n < 48; n++) {
    c.rotate(Math.PI / 24);
    c.moveTo(-0.026, 0.43);
    c.lineTo(0, n % 6 === 0 ? 0.97 : n % 3 === 0 ? 0.8 : 0.59);
    c.lineTo(0.026, 0.43);
    c.moveTo(-0.012, 0.91);
    c.lineTo(0, 0.84);
    c.lineTo(0.012, 0.91);
  }
  c.fill();
  c.restore();
}

function bay(c: Paint, centre: boolean, cool: boolean) {
  const gold = '#e6b268';
  const glass = c.createLinearGradient(0, -164, 0, -20);
  glass.addColorStop(0, cool ? '#597bbb' : '#c15e35');
  glass.addColorStop(0.44, cool ? '#b5f4ff' : '#fff4ae');
  glass.addColorStop(1, cool ? '#325396' : '#bd4527');
  c.beginPath();
  c.moveTo(-31, -23);
  c.lineTo(-31, -112);
  c.quadraticCurveTo(-31, -143, 0, -164);
  c.quadraticCurveTo(31, -143, 31, -112);
  c.lineTo(31, -23);
  c.closePath();
  for (const [width, color] of [
    [15, '#070e20'],
    [11, '#897052'],
    [9, '#253047'],
    [4, '#0c1221'],
  ] as const) {
    c.lineWidth = width;
    c.strokeStyle = color;
    c.stroke();
  }
  c.fillStyle = glass;
  c.save();
  c.globalAlpha = 0.78;
  c.fill();
  c.restore();
  c.save();
  c.clip();
  c.lineWidth = 1.3;
  c.strokeStyle = '#28142099';
  c.beginPath();
  for (let i = -10; i <= 10; i++) {
    for (const slope of [-1, 1]) {
      c.moveTo(-34, i * 30);
      c.lineTo(34, i * 30 + slope * 105);
    }
  }
  c.stroke();
  c.fillStyle = '#1c1927';
  for (const x of [-18, 15]) c.fillRect(x, -130, 3, 115);
  for (const y of [-125, -56, -29]) c.fillRect(-34, y, 68, 3);
  c.translate(0, -100);
  c.fillStyle = '#161426';
  c.beginPath();
  c.arc(0, 0, centre ? 29 : 22, 0, Math.PI * 2);
  c.fill();
  compass(c, centre ? 28 : 20, gold);
  c.restore();
  c.fillStyle = '#090d19';
  c.fillRect(-43, -24, 86, 8);
  c.fillStyle = gold;
  c.fillRect(-43, -24, 86, 1.6);
}

function pennant(c: Paint) {
  c.beginPath();
  c.moveTo(-17, -169);
  c.lineTo(17, -169);
  c.lineTo(17, -85);
  c.lineTo(0, -65);
  c.lineTo(-17, -85);
  c.closePath();
  const silk = c.createLinearGradient(-17, 0, 17, 0);
  silk.addColorStop(0, '#400f23');
  silk.addColorStop(0.35, '#a52a39');
  silk.addColorStop(0.74, '#540e24');
  silk.addColorStop(1, '#8a2131');
  c.fillStyle = silk;
  c.fill();
  c.lineWidth = 1.5;
  c.strokeStyle = '#ca9347';
  c.stroke();
  c.translate(0, -115);
  compass(c, 13, '#fcd586');
}

const panes = new Map<number, HTMLCanvasElement>();

function paintStrip(layer: Paint, count: number) {
  for (let i = 0; i < count; i++) {
    layer.save();
    layer.translate(65 + i * 130, 0);
    bay(layer, count === 1, count > 1 && i % 2 === 0);
    layer.restore();
    if (i) {
      layer.save();
      layer.translate(i * 130, 0);
      pennant(layer);
      layer.restore();
    }
  }
}

function windowStrip(count: number) {
  if (typeof document === 'undefined' || !document.createElement) return null;
  const cached = panes.get(count);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = 260 * count;
  canvas.height = 360;
  const layer = canvas.getContext('2d');
  if (!layer) return null;
  layer.scale(2, 2);
  layer.translate(0, 180);
  paintStrip(layer, count);
  panes.set(count, canvas);
  return canvas;
}

export function courtWindows(c: Paint, cam: Camera, walls: FacadeWall[]) {
  const height = WALL_HEIGHT * ELEVATION_Y * cam.zoom;
  for (const { a, b } of walls) {
    const p = worldToScreen(cam, a);
    const q = worldToScreen(cam, b);
    const dx = q.x - p.x;
    if (Math.abs(dx) < 1) continue;
    const count = Math.max(1, Math.round((Math.abs(dx) / height) * 1.2));
    c.save();
    c.transform(dx / (count * 130), (q.y - p.y) / (count * 130), 0, height / 180, p.x, p.y);
    const strip = windowStrip(count);
    if (strip) c.drawImage(strip, 0, -180, count * 130, 180);
    else paintStrip(c, count);
    c.restore();
  }
}

export function courtInlay(c: Paint, cam: Camera, corners: Vec2[], time: number) {
  const origin = worldToScreen(cam, { x: 0, y: 0 });
  const scale = ISO_X * cam.zoom * Math.SQRT2;
  c.save();
  c.translate(origin.x, origin.y);
  c.scale(scale, scale / 2);
  const stone = c.createRadialGradient(0, 0, 1, 0, 0, 11);
  stone.addColorStop(0, '#283343');
  stone.addColorStop(0.52, '#131d30');
  stone.addColorStop(1, '#0d101f');
  c.fillStyle = stone;
  c.fillRect(-14, -14, 28, 28);
  c.save();
  c.rotate(Math.PI / 4);
  for (let i = -6; i < 6; i++)
    for (let j = -4; j < 4; j++) {
      c.fillStyle = (i + j) % 2 ? '#6785a219' : '#02091a50';
      c.fillRect(i * 2 + 0.018, j * 2 + 0.018, 1.96, 1.96);
    }
  c.restore();
  for (const r of [3.8, 3.89, 4.24]) ring(c, r, 0.023, '#ba8b50bb');
  compass(c, 3.38, '#d4a05b95');
  c.rotate(time * 0.000045);
  for (let i = 0; i < 48; i++) {
    c.rotate(Math.PI / 24);
    c.fillStyle = i % 6 === 0 ? '#ffde94' : '#94683e';
    c.fillRect(-0.026, 3.96, 0.052, i % 6 === 0 ? 0.23 : 0.1);
  }
  c.restore();
  c.save();
  c.globalCompositeOperation = 'lighter';
  for (let i = 0; i < corners.length; i++) {
    const p = corners[i],
      q = corners[(i + 1) % corners.length];
    if (q.x <= p.x) continue;
    const count = Math.max(1, Math.round(((q.x - p.x) / (WALL_HEIGHT * ELEVATION_Y * cam.zoom)) * 1.2));
    for (let j = 0; j < count; j++) {
      const u = (j + 0.5) / count;
      const x = p.x + (q.x - p.x) * u,
        y = p.y + (q.y - p.y) * u;
      const warm = count === 1 || j % 2 === 1;
      const beam = c.createLinearGradient(x, y, x, y + scale * 3.7);
      beam.addColorStop(0, warm ? '#ff9c483b' : '#54bfff3b');
      beam.addColorStop(1, '#00000000');
      c.fillStyle = beam;
      for (const shift of [-0.42, -0.12, 0.18]) {
        const left = x + shift * scale;
        const drift = (origin.x - x) * 0.37;
        c.beginPath();
        c.moveTo(left, y - scale);
        c.lineTo(left + scale * 0.24, y - scale);
        c.lineTo(left + drift + scale * 0.4, y + scale * 3.7);
        c.lineTo(left + drift, y + scale * 3.7);
        c.fill();
      }
    }
  }
  c.restore();
}

export function royalHalo(c: Paint, cam: Camera, at: Vec2, time: number) {
  const p = worldToScreen(cam, at);
  c.save();
  c.translate(p.x, p.y - 65 * cam.zoom);
  c.scale(cam.zoom, cam.zoom);
  const glow = c.createRadialGradient(0, 0, 2, 0, 0, 38);
  glow.addColorStop(0, '#ffc25c99');
  glow.addColorStop(1, '#d98b1900');
  c.fillStyle = glow;
  c.fillRect(-38, -38, 76, 76);
  c.rotate(time * 0.00018);
  compass(c, 21, '#ffe196');
  c.restore();
}
