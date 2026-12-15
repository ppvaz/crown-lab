import type { Camera } from './iso';
import { worldToScreenAtElevation, worldToScreen } from './iso';
import type { Light } from './room-mesh-lab';
import type { World } from '../sim/types';

export const siegeFinish = (cloth: number) => `
  vec2 p = vPos.xy;
  float r = length(p);
  float side = max(abs(p.x), abs(p.y));
  float grain = hash(floor(vPos.xy * 64.0 + vPos.z * 47.0));
  if (s == ${cloth}) {
    float u = side > 7.9 ? min(abs(p.x), abs(p.y)) - 1.8333
                         : abs(p.x-p.y)*0.707107 - 1.6;
    float hem = vPos.z - 1.51 - abs(u) * 0.31;
    float border = min(abs(abs(u)-0.402), abs(hem-0.09));
    float seam = 1.0-smoothstep(0.006,0.034,border);
    float weave = 0.78 + 0.22*cos(26.0*u+sin(vPos.z*4.0)*0.35);
    lit *= mix(vec3(0.68,0.019,0.072), vec3(1.25,0.93,0.37), seam)*weave;
  } else if (kind == 2 && n.z > 0.9) {
    vec3 base = lit;
    float a = atan(p.y, p.x + 0.000001);
    float edge = min(8.5-side, (14.0-abs(p.x)-abs(p.y))*0.7071);
    float moon = 0.48+0.52*pow(abs(cos(0.58*(p.x-p.y))), 2.0);
    lit *= vec3(0.28,0.55,0.93) * (0.72+0.35*moon);
    lit *= mix(0.22,1.0,smoothstep(0.0,1.15,edge));
    lit += vec3(0.008,0.031,0.067) * moon * smoothstep(0.5,6.0,r) * smoothstep(0.0,3.0,edge);
    float border = min(abs(edge-0.25),abs(edge-0.39));
    float line = min(min(abs(r-2.98),abs(r-5.21)),min(abs(r-5.92),abs(r-1.06)));
    float stroke = 1.0 - smoothstep(0.0,0.046,min(border,line));
    float ray = abs(fract(a * 3.81971863 + 0.5) - 0.5);
    float tip = 2.48 + 0.42*cos(8.0*a);
    float sun = (1.0-smoothstep(0.0,0.05,ray - (tip-r)*0.16)) * step(1.07,r)*step(r,tip);
    float needle = abs(fract(a * 15.27887454 + 0.5) - 0.5);
    float marks = (1.0-smoothstep(0.01,0.09,needle))*step(5.73-0.30*step(ray,0.04),r)*step(r,5.9);
    float scroll = abs(abs(r-5.50) - 0.20*abs(sin(a*12.0)));
    float filigree = (1.0-smoothstep(0.0,0.038,scroll)) * step(ray,0.42);
    vec3 brass = vec3(0.55,0.29,0.068)*(0.55+0.38*moon);
    lit = mix(lit, brass, max(max(stroke*0.66,marks*0.83), max(sun*0.54,filigree*0.45)));
    vec2 slab = floor(p / 1.35);
    lit *= 0.82 + 0.3 * hash(slab + 11.0);
    float along = -(p.x + p.y) * 0.707107;
    float across = abs(p.x - p.y) * 0.707107;
    float runner = (1.0 - smoothstep(0.6, 0.62, across))
                 * smoothstep(3.02, 3.06, along) * (1.0 - smoothstep(7.26, 7.3, along));
    if (runner > 0.0) {
      float trim = step(0.45, across) * step(across, 0.53);
      float lozenge = step(abs(fract(along * 0.8) - 0.5) * 1.25 + across, 0.3);
      float ends = 1.0 - step(3.18, along) * step(along, 7.14);
      float weave = 0.86 + 0.14 * cos(across * 90.0) * cos(along * 90.0);
      vec3 cloth = mix(vec3(0.24, 0.012, 0.024), vec3(0.62, 0.36, 0.09), max(max(trim, lozenge * 0.8), ends));
      vec3 glow = base * vec3(0.9, 0.62, 0.42);
      lit = mix(lit, cloth * weave * (0.72 + 0.34 * moon) + glow * 0.55, runner);
    }
  } else if (kind == 1) {
    float sideLight = 0.38+0.62*max(0.0,dot(n,normalize(vec3(0.30,0.82,0.44))));
    lit *= vec3(0.40,0.63,1.14) * sideLight * (0.30+0.7*smoothstep(0.0,0.75,vPos.z));
    lit += vec3(0.008,0.024,0.060)*smoothstep(2.1,4.5,vPos.z);
  } else if (kind == 3) {
    lit *= vec3(0.87,0.69,0.48) * (0.85 + 0.45*cos(p.x-p.y));
  }
  lit *= 0.94 + 0.12*grain;
`;

export function lanternBloom(ctx: CanvasRenderingContext2D, cam: Camera, lamps: Light[],
                             off: Float32Array, time: number) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const [i, lamp] of lamps.entries()) {
    if (off[i]) continue;
    const at = worldToScreenAtElevation(cam, lamp.at, lamp.elevation);
    const r = (lamp.elevation > 2 ? 72 : 55) * cam.zoom;
    ctx.globalAlpha = 0.88 + 0.09 * Math.sin(time * 0.006 + i * 3);
    const glow = ctx.createRadialGradient(at.x, at.y, 0, at.x, at.y, r);
    glow.addColorStop(0, '#ffcc79c9');
    glow.addColorStop(0.18, '#ff932b54');
    glow.addColorStop(0.48, '#ff841222');
    glow.addColorStop(1, '#ff641000');
    ctx.fillStyle = glow;
    ctx.fillRect(at.x - r, at.y - r, r*2, r*2);
    ctx.fillStyle = '#ffe3a7';
    for (let j = 0; j < 5; j++) {
      const t = (time / 2350 + i * 0.21 + j * 0.618) % 1;
      ctx.globalAlpha = Math.sin(Math.PI*t) * 0.8;
      ctx.fillRect(at.x + Math.sin(t*6+i+j*9)*r*0.19, at.y - t*r*0.88, 1.35, 1.7);
    }
  }
  ctx.restore();
}

export function siegeShadows(ctx: CanvasRenderingContext2D, cam: Camera, world: World) {
  ctx.save();
  for (const actor of [...world.players, ...world.enemies]) {
    if (actor.state.kind === 'dead') continue;
    const p = worldToScreen(cam,actor.pos);
    const r = 26*cam.zoom;
    ctx.save();
    ctx.translate(p.x,p.y);
    ctx.scale(r, r*0.36);
    const shade = ctx.createRadialGradient(0,0,0,0,0,1);
    shade.addColorStop(0,'#010310ee');
    shade.addColorStop(0.52,'#030714aa');
    shade.addColorStop(1,'#03071400');
    ctx.fillStyle=shade;
    ctx.fillRect(-1,-1,2,2);
    ctx.restore();
  }
  ctx.restore();
}
