import { fitCastSkin } from '../src/render/cast-skin-lab';
import { regalia } from "./regalia.js";
import * as T from "three";
import { buildMeshBodyFromCmb } from "../src/render/mesh-body-lab";
import {
  createPose,
  createScratch,
  samplePose,
  jointMatrices,
} from "../src/render/mesh-pose-lab";

// Hand-built bodies carry their own crowns and helms; the regalia patched the generated ones.
const BUILT = new Set(["king", "guard"]);

export async function loadActor(id) {
  const response = await fetch(`/assets-cast/${id}/${id}.cmb`);
  if (!response.ok) throw new Error(`${id} ${response.status}`);
  const body = buildMeshBodyFromCmb(await response.arrayBuffer());
  fitCastSkin(body, id);
  const { albedo, skeleton, clipRoles, clips } = body;
  const map = new T.Texture(
    await createImageBitmap(new Blob([albedo.bytes], { type: albedo.mime })),
  );
  map.colorSpace = T.SRGBColorSpace;
  map.flipY = false;
  map.needsUpdate = true;
  const geometry = new T.BufferGeometry();
  for (const [name, data, size] of [
    ["position", body.pos, 3],
    ["uv", body.uv, 2],
    ["normal", body.nrm, 3],
    ["skinIndex", body.joint, 4],
    ["skinWeight", body.weight, 4],
  ])
    geometry.setAttribute(name, new T.BufferAttribute(data, size));
  geometry.setIndex(new T.BufferAttribute(body.index, 1));
  const material = new T.MeshStandardMaterial({
    map,
    side: T.DoubleSide,
    roughness: 0.49,
    metalness: 0.22,
  });
  return (scene, x, z, height, yaw, phase = 0) => {
    const mesh = new T.SkinnedMesh(geometry, material);
    const pose = createPose(skeleton);
    const scratch = createScratch(skeleton);
    const clip = clips[clipRoles.idle];
    const rig = new T.Skeleton(
      Array.from(skeleton.jointNode, () => new T.Bone()),
    );
    mesh.bind(rig, new T.Matrix4());
    mesh.bindMode = T.DetachedBindMode;
    const matrices = new Float32Array(rig.bones.length * 16);
    mesh.frustumCulled = false;
    mesh.scale.setScalar(height / body.bindHeight);
    mesh.position.set(x, 0, z);
    mesh.rotation.y = yaw;
    mesh.castShadow = true;
    scene.add(mesh);
    const move = BUILT.has(id) ? () => {} : regalia(id, mesh);
    const last = new T.Vector3(),
      current = new T.Vector3();
    const headNode = 12;
    const measure = () =>
      current
        .fromArray(scratch.global, headNode * 16 + 12)
        .multiplyScalar(mesh.scale.x);
    samplePose(pose, skeleton, clip, clip.durationSec * 0.24);
    jointMatrices(matrices, skeleton, pose, scratch);
    last.copy(measure());
    return (time) => {
      samplePose(
        pose,
        skeleton,
        clip,
        clip.durationSec * (0.24 + 0.018 * Math.sin(time * 1.7 + phase)),
      );
      jointMatrices(matrices, skeleton, pose, scratch);
      measure();
      move(current.x - last.x, current.y - last.y, current.z - last.z);
      last.copy(current);
      rig.bones.forEach((bone, i) =>
        bone.matrixWorld.fromArray(matrices, i * 16),
      );
    };
  };
}
