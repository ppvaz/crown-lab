import type { MeshBody } from './mesh-body-lab';

const castVertexCounts: Record<string, number> = { guard: 3036, king: 12509, first_blade: 9998 };

export function fitCastSkin(mesh: MeshBody, id: string) {
  const { pos, joint, weight, index, vertexCount } = mesh;
  const stride = mesh.skeleton.jointNode.length;
  if (castVertexCounts[id] !== vertexCount || stride !== 24) return;
  const clamp = (v: number) => Math.max(0, Math.min(1, v));
  if (id === 'first_blade')
    for (let i = 0; i < vertexCount; i++) {
      const x = pos[i * 3],
        y = pos[i * 3 + 1],
        z = pos[i * 3 + 2];
      if (z < -0.095)
        pos[i * 3 + 2] -=
          0.245 *
          clamp((-z - 0.095) * 12) *
          clamp((y - 0.24) * 6) *
          clamp((1.26 - y) * 4) *
          clamp((0.55 - Math.abs(x)) * 8);
    }
  const seams = new Map<string, number>();
  const verts = Int32Array.from({ length: vertexCount }, (_, i) => {
    const key = pos[i * 3] + ',' + pos[i * 3 + 1] + ',' + pos[i * 3 + 2];
    if (!seams.has(key)) seams.set(key, i);
    return seams.get(key)!;
  });
  const links = Array.from({ length: vertexCount }, () => new Set<number>());
  for (let i = 0; i < index.length; i++) {
    const a = verts[index[i]],
      b = verts[index[i % 3 === 2 ? i - 2 : i + 1]];
    links[a].add(b);
    links[b].add(a);
  }
  const shieldVertices = new Set<number>();
  if (id === 'guard') {
    for (const i of seams.values()) {
      const x = pos[3 * i],
        y = pos[3 * i + 1],
        z = pos[3 * i + 2];
      if (x > 0.08 && y < 1.18 && (z > 0.182 || x > 0.37 || (x > 0.29 && z > 0.106 && y > 0.47)))
        shieldVertices.add(i);
    }
    for (const i of shieldVertices)
      for (const j of links[i]) {
        if (pos[3 * j + 1] < 0.52) shieldVertices.add(j);
      }
  }
  let src = new Float32Array(vertexCount * stride),
    dst = src.slice();
  const active = [];
  for (const i of seams.values()) {
    const off = i * stride;
    if (shieldVertices.has(i)) {
      src[off + 14] = 1;
    } else {
      for (let k = 4 * i; k < 4 * i + 4; k++) src[off + joint[k]] += weight[k];
      const x = pos[3 * i],
        y = pos[3 * i + 1],
        z = pos[3 * i + 2];
      if (id === 'king' && y > 0.43 && y < 1.39 && Math.abs(x) < 0.39 && z > 0.105) {
        const pin = Math.min(1, (z - 0.105) * 12, (y - 0.43) * 5, (1.39 - y) * 6);
        for (let k = 0; k < stride; k++) src[off + k] *= 1 - pin;
        src[off + 9] += pin;
      }
      if (id === 'first_blade' && z < -0.13 && y < 1.28 && Math.abs(x) < 0.51) {
        for (let k = 0; k < stride; k++) src[off + k] *= 0.17;
        src[off + 9] += 0.83;
      }
      if (
        id === 'guard'
          ? x > -0.27 && y < 1.2
          : id === 'king'
            ? x > -0.395 && y < 1.52
            : Math.abs(x) < 0.54 && y < 1.35
      )
        active.push(i);
    }
  }
  dst.set(src);
  for (let pass = 0; pass < 7; pass++) {
    for (const i of active) {
      const offset = i * stride;
      const factor = 0.5 / links[i].size;
      for (let k = 0; k < stride; k++) dst[offset + k] = src[offset + k] * 0.5;
      for (const j of links[i]) {
        for (let k = 0; k < stride; k++) dst[offset + k] += factor * src[j * stride + k];
      }
    }
    [src, dst] = [dst, src];
  }
  for (let i = 0; i < vertexCount; i++) {
    const offset = verts[i] * stride,
      slot = i * 4;
    weight.fill(0, slot, slot + 4);
    for (let k = 0; k < stride; k++) {
      const value = src[offset + k];
      if (value <= weight[slot + 3]) continue;
      let rank = slot + 3;
      while (rank > slot && weight[rank - 1] < value) {
        weight[rank] = weight[rank - 1];
        joint[rank] = joint[rank - 1];
        rank--;
      }
      weight[rank] = value;
      joint[rank] = k;
    }
    const total = weight[slot] + weight[slot + 1] + weight[slot + 2] + weight[slot + 3];
    for (let k = slot; k < slot + 4; k++) weight[k] /= total;
  }
}
