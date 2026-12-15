import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';
import { buildMeshBodyFromCmb } from '../src/render/mesh-body-lab';
import { fitCastSkin } from '../src/render/cast-skin-lab';
import { contactPoint } from '../src/render/fx';

function fitted(name: string) {
  const file = readFileSync(resolve(__dirname, `../assets-cast/${name}/${name}.cmb`));
  const body = buildMeshBodyFromCmb(Uint8Array.from(file).buffer);
  fitCastSkin(body, name);
  return body;
}

it.each(['king', 'first_blade', 'guard'])(
  'keeps %s UV seams together with normalized skin weights',
  (name) => {
    const { vertexCount, pos, joint, weight } = fitted(name);
    const seams = new Map<string, string>();
    let maxError = 0,
      splits = 0;
    for (let i = 0; i < vertexCount; i++) {
      const key = pos.slice(3 * i, 3 * i + 3).join();
      const weights = weight.slice(4 * i, 4 * i + 4);
      maxError = Math.max(maxError, Math.abs(weights.reduce((a, b) => a + b, 0) - 1));
      const signature = Array.from(weights, (v, k) => (v ? joint[i * 4 + k] + ':' + v : '')).join();
      if (seams.has(key) && seams.get(key) !== signature) splits++;
      seams.set(key, signature);
    }
    expect(maxError).toBeLessThan(0.00001);
    expect(splits).toBe(0);
  },
);

it('keeps the guard rim and tip on the forearm, independently of the foot', () => {
  const { vertexCount, pos, weight, joint } = fitted('guard');
  const anchors = [
    [0.26, 0.08, 0.19],
    [0.12, 0.99, 0.25],
    [0.48, 0.79, -0.03],
    [0.17, 0.05, 0],
  ];
  const joints = anchors.map(([x, y, z]) => {
    let nearest = 0,
      distance = Infinity;
    for (let i = 0; i < vertexCount; i++) {
      const d = Math.hypot(pos[3 * i] - x, pos[3 * i + 1] - y, pos[3 * i + 2] - z);
      if (d < distance) {
        distance = d;
        nearest = i;
      }
    }
    return [joint[nearest * 4], weight[nearest * 4]];
  });
  expect(joints.slice(0, 3)).toEqual([
    [14, 1],
    [14, 1],
    [14, 1],
  ]);
  expect(joints[3][0]).not.toBe(14);
});

it('puts a contact on the incoming side and handles coinciding actors', () => {
  const at = { x: 2, y: 3 };
  expect(contactPoint(at, { x: 0, y: 3 }, 0.5)).toEqual({ x: 1.625, y: 3 });
  expect(contactPoint(at, at, 0.5)).toEqual(at);
  expect(contactPoint(at, { x: 2, y: 3.25 }, 1)).toEqual({ x: 2, y: 3.125 });
});
