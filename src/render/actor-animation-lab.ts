import type { BodyPose } from './mesh-pose-lab';
import type { BodyClipRole } from './mesh-clips-lab';
import type { Vec2 } from '../sim/types';

type Role = BodyClipRole | 'override';
type Actor = { pos: Vec2; facing: number };

export function createActorAnimator(makePose: () => BodyPose) {
  const init = (actor: Actor, role: Role, time: number) => ({
    pose: makePose(), fadeFrom: makePose(), role, time, blend: 0, duration: 0,
    x: actor.pos.x, y: actor.pos.y, yaw: actor.facing, phase: 0,
  });
  const states = new WeakMap<Actor, ReturnType<typeof init>>();
  return (actor: Actor, role: Role, time: number, fadeSec: number) => {
    let state = states.get(actor);
    if (!state || time < state.time || time - state.time > 300) {
      state = init(actor, role, time);
      states.set(actor, state);
    }
    const dt = time - state.time;
    const dx = actor.pos.x - state.x, dy = actor.pos.y - state.y;
    const moving = role === 'run' || role === 'walk';
    if (state.role !== role) {
      const windup = role === 'attackHeavy' || role === 'attackLight';
      state.duration = windup ? 55 : fadeSec * 1000;
      state.blend = state.duration > 0 && state.role !== 'override' ? 1 : 0;
      if (state.blend) {
        state.fadeFrom.t.set(state.pose.t);
        state.fadeFrom.r.set(state.pose.r);
        state.fadeFrom.s.set(state.pose.s);
      }
      state.role = role;
    }
    if (state.blend > 0) state.blend = Math.max(0, state.blend - dt / state.duration);
    let target = actor.facing;
    if (moving && dt > 0) {
      const distance = Math.hypot(dx, dy);
      const along = dx * Math.cos(target) + dy * Math.sin(target);
      const across = dy * Math.cos(target) - dx * Math.sin(target);
      const direction = along < -distance * 0.2 ? -1 : 1;
      const stride = role === 'run' ? 2.9 : 1.7;
      state.phase += direction * distance / stride;
      state.phase -= Math.floor(state.phase);
      target += Math.max(-0.86, Math.min(0.86, Math.atan2(across * direction, Math.abs(along))));
    }
    if (moving || role === 'idle') {
      const delta = target - state.yaw;
      state.yaw += Math.atan2(Math.sin(delta), Math.cos(delta)) * (1 - Math.exp(-dt / 52));
    } else state.yaw = target;
    state.x = actor.pos.x;
    state.y = actor.pos.y;
    state.time = time;
    return state;
  };
}
