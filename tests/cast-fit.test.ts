import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';
import { buildMeshBodyFromCmb } from '../src/render/mesh-body-lab';
import { fitCastSkin } from '../src/render/cast-skin-lab';
import { contactPoint } from '../src/render/fx';
import { findCapeChain } from '../src/render/cape-lab';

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

it.each([
  ['guard', 'the shield', (x: number, y: number, _z: number) => x > 0.3 && y < 0.75],
  ['king', 'the sword', (x: number, y: number, z: number) => x < -0.3 && y < 0.6 && z > 0.2],
] as const)('carries %s %s on one joint at full weight, apart from the legs', (name, _, gear) => {
  const { vertexCount, pos, joint, weight } = fitted(name);
  const gearJoints = new Set<number>();
  const legJoints = new Set<number>();
  let gearVertices = 0;
  for (let i = 0; i < vertexCount; i++) {
    const x = pos[3 * i];
    const y = pos[3 * i + 1];
    if (gear(x, y, pos[3 * i + 2])) {
      gearVertices++;
      expect(weight[4 * i]).toBeCloseTo(1, 6);
      gearJoints.add(joint[4 * i]);
    } else if (Math.abs(x) < 0.25 && y < 0.45) {
      for (let k = 0; k < 4; k++) if (weight[4 * i + k] > 0) legJoints.add(joint[4 * i + k]);
    }
  }
  expect(gearVertices).toBeGreaterThan(20);
  expect(gearJoints.size).toBe(1);
  expect(legJoints.has([...gearJoints][0])).toBe(false);
});

it('puts a contact on the incoming side and handles coinciding actors', () => {
  const at = { x: 2, y: 3 };
  expect(contactPoint(at, { x: 0, y: 3 }, 0.5)).toEqual({ x: 1.625, y: 3 });
  expect(contactPoint(at, at, 0.5)).toEqual(at);
  expect(contactPoint(at, { x: 2, y: 3.25 }, 1)).toEqual({ x: 2, y: 3.125 });
});

it('names the King cloak bones so the runtime sway can find them in a baked body', () => {
  const king = fitted('king');
  const chain = findCapeChain(king.skeleton).nodes;
  expect(chain).toHaveLength(3);
  for (let i = 1; i < chain.length; i++) {
    expect(king.skeleton.parent[chain[i]]).toBe(chain[i - 1]);
  }
});
