import type { EncounterDef, World } from '../sim/types';
import type { LayoutFrame } from './layout';
import type { Copy } from '../game/copy';
import { BOSS_EVERY } from '../lab/eternal-siege';
import { GATE_LEAD_MS } from './wave-gates-lab';

export function siegeProgress(def: EncounterDef, encounter: World['encounter']) {
  const wave = encounter.nextWave;
  const next = def.waves[wave]?.atMs;
  const start = def.waves[wave-1]?.atMs ?? 0;
  const left = next == null ? null : Math.max(0,next-encounter.elapsedMs);
  return {
    wave,
    beat: wave ? (wave-1) % BOSS_EVERY + 1 : 0,
    time: left === null ? null : Math.ceil(left/1000),
    progress: next == null ? 1 : Math.min(1,Math.max(0,(encounter.elapsedMs-start)/Math.max(1,next-start))),
    alert: left !== null && left <= GATE_LEAD_MS,
    bossNext: next != null && (wave+1) % BOSS_EVERY === 0,
  };
}

export function drawSiegeHud(ctx: CanvasRenderingContext2D, def: EncounterDef, world: World,
                             frame: LayoutFrame, words: Copy['hud']) {
  const {wave,beat,time,progress,alert,bossNext} = siegeProgress(def,world.encounter);
  const alive = world.enemies.filter(e=>e.state.kind!=='dead').length;
  const compact = frame.viewport.w < 960 || frame.viewport.h < 530;
  const accent = bossNext || beat === BOSS_EVERY ? '#ff9978' : alert ? '#ffe398' : '#ddbb77';
  const scale = compact ? 0.82 : 1;
  const x = frame.safe.left + (compact ? 12 : 24);
  const y = frame.safe.top + (frame.viewport.w < 660 ? 58 : compact ? 10 : 20);
  ctx.save();
  ctx.translate(x,y);
  ctx.scale(scale,scale);
  ctx.textAlign='left';
  ctx.textBaseline='middle';
  const bg=ctx.createLinearGradient(0,0,252,0);
  bg.addColorStop(0,'#060b16f0');
  bg.addColorStop(0.75,'#080d1bd9');
  bg.addColorStop(1,'#080d1b00');
  ctx.fillStyle=bg;
  ctx.fillRect(0,0,252,61);
  ctx.fillStyle=accent;
  ctx.fillRect(0,0,2,61);
  ctx.font='bold 12px Georgia, serif';
  ctx.fillText(words.wave.toUpperCase(),14,15);
  ctx.font='bold 27px Georgia, serif';
  ctx.fillStyle='#fff4d4';
  ctx.fillText(String(wave).padStart(2,'0'),14,40);
  ctx.fillStyle='#dec596';
  ctx.font='13px Georgia, serif';
  ctx.fillText('/ '+def.waves.length,65,43);
  for(let i=0;i<BOSS_EVERY;i++) {
    const cx=70+i*16;
    ctx.save();
    ctx.translate(cx,15);
    ctx.strokeStyle=i<beat?accent:'#a18c6e';
    ctx.fillStyle=i<beat?accent:'#191c28';
    ctx.beginPath();
    if(i===BOSS_EVERY-1){
      ctx.moveTo(-6,-3);ctx.lineTo(-3,0);ctx.lineTo(0,-6);ctx.lineTo(3,0);
      ctx.lineTo(6,-3);ctx.lineTo(4,4);ctx.lineTo(-4,4);
    }else{
      ctx.moveTo(-4,0);ctx.lineTo(0,-4);ctx.lineTo(4,0);ctx.lineTo(0,4);
    }
    ctx.closePath();ctx.fill();ctx.stroke();ctx.restore();
  }
  ctx.font='13px system-ui';
  ctx.fillStyle='#f3dfbf';
  ctx.fillText(words.enemies+'  '+alive,119,42);
  if(time!==null) {
    ctx.font='bold 12px system-ui';
    ctx.fillStyle=accent;
    ctx.fillText((bossNext?words.bossWave+'  ':'')+time+'s',151,15);
    ctx.fillStyle='#8a744b66';
    ctx.fillRect(2,59,207,2);
    ctx.fillStyle=accent;
    ctx.fillRect(2,59,207*progress,2);
  }
  ctx.restore();
}
