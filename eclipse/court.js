import * as T from "three";
import { hall } from "./hall.js";
import { loadActor } from "./cast.js";

const renderer = new T.WebGLRenderer({ antialias: true });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFShadowMap;
renderer.toneMapping = T.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.22;
document.body.append(renderer.domElement);
const scene = new T.Scene();
scene.background = new T.Color(0x15223d);
scene.fog = new T.FogExp2(0x213753, 0.047);
const camera = new T.PerspectiveCamera(44, 1, 0.05, 75);
const atmosphere = hall(scene);
const studio = new T.Scene();
studio.background = new T.Color(0x465370);
for (const side of [-1, 1]) {
  const panel = new T.Mesh(
    new T.PlaneGeometry(3, 9),
    new T.MeshBasicMaterial({
      color: new T.Color(2.8, 2.4, 2),
      side: T.DoubleSide,
    }),
  );
  panel.position.set(4 * side, 2, 1);
  panel.lookAt(0, 0, 0);
  studio.add(panel);
}
const pmrem = new T.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(studio, 0.12).texture;
scene.environmentIntensity = 0.48;
pmrem.dispose();
scene.add(new T.HemisphereLight(0xfff6e6, 0x9a91a9, 0.69));
function sun(x, y, z, color, intensity) {
  const light = new T.DirectionalLight(color, intensity);
  light.position.set(x, y, z);
  scene.add(light);
  return light;
}
const back = sun(2, 6, -8, 0xffb65b, 4.6);
back.castShadow = true;
back.shadow.mapSize.set(1024, 1024);
Object.assign(back.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7 });
back.shadow.normalBias = 0.018;
sun(-6, 5, 1, 0x9ddbff, 2.3);
sun(4, 4, 6, 0xffd7b1, 0.74);

const views = [
  [[0, 1.58, 8.3], [0, 2.51, -2], 45],
  [[-0.68, 1.61, 1.18], [-1.22, 1.65, 3.75], 41],
  [[1.17, 1.52, 1.84], [0.55, 1.95, -1.55], 37],
  [[2.19, 1.29, 0.32], [2.68, 1.26, -2.55], 37],
];
let view = 0,
  drag = null,
  angle = 0,
  pitch = 0;
const buttons = [...document.querySelectorAll("button")];
function select(index) {
  view = index;
  angle = pitch = 0;
  buttons.forEach((b, i) => b.setAttribute("aria-pressed", i === index));
}
buttons.forEach((b, i) => (b.onclick = () => select(i)));
window.onkeydown = (e) => {
  if ("1234".includes(e.key)) select(Number(e.key) - 1);
};
const canvas = renderer.domElement;
canvas.onpointerdown = (e) => {
  canvas.setPointerCapture(e.pointerId);
  drag = [e.clientX, e.clientY, angle, pitch];
};
canvas.onlostpointercapture = () => (drag = null);
canvas.onpointermove = (e) => {
  if (!drag) return;
  angle = T.MathUtils.clamp(
    drag[2] - ((e.clientX - drag[0]) / innerWidth) * 3,
    view ? -1.45 : -0.36,
    view ? 1.45 : 0.36,
  );
  pitch = T.MathUtils.clamp(
    drag[3] + ((e.clientY - drag[1]) / innerHeight) * 3,
    -0.55,
    2.5,
  );
};
window.onresize = () => {
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6));
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
};
window.onresize();
async function start() {
  const [king, blade, guard] = await Promise.all(
    ["king", "first_blade", "guard"].map(loadActor),
  );
  const actors = [
    king(scene, -1.22, 3.75, 2.05, 2.8),
    blade(scene, 0.55, -1.55, 2.48, -0.32, 2),
    guard(scene, 2.68, -2.55, 2.95, -0.5, 1),
    guard(scene, -2.68, -2.55, 2.95, 0.31, 4),
  ];
  let previous = 0;
  renderer.setAnimationLoop((ms) => {
    const t = ms / 1000;
    atmosphere(t, Math.min(0.06, t - previous));
    previous = t;
    actors.forEach((actor) => actor(t));
    const [eye, look, fov] = views[view];
    const target = new T.Vector3(...look);
    const offset = new T.Vector3(...eye).sub(target);
    offset.applyAxisAngle(
      new T.Vector3(0, 1, 0),
      angle + Math.sin(t * 0.24) * 0.026,
    );
    camera.position.copy(target).add(offset);
    camera.position.y += pitch + 0.033 * Math.sin(t * 0.54);
    camera.lookAt(target);
    camera.fov = fov + Math.max(0, 1 - camera.aspect) * 32;
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
    document.querySelector("#loading")?.remove();
  });
}
start().catch((error) => {
  document.querySelector("#loading").textContent = error.message;
  console.error(error);
});
