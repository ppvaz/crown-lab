import * as T from "three";

const brass = new T.MeshStandardMaterial({
  color: 0xf6b34c,
  metalness: 0.68,
  roughness: 0.29,
  flatShading: true,
});
const iron = new T.MeshStandardMaterial({
  color: 0x16223a,
  metalness: 0.48,
  roughness: 0.34,
  flatShading: true,
});
const black = new T.MeshBasicMaterial({ color: 0x05040a });
const ivory = new T.MeshStandardMaterial({
  color: 0xf4dfbc,
  metalness: 0.3,
  flatShading: true,
});

export function regalia(id, mesh) {
  const king = id === "king",
    guard = id === "guard";
  const group = new T.Group();
  group.scale.setScalar(1 / mesh.scale.x);
  mesh.add(group);
  const light = new T.MeshBasicMaterial({
    color: king ? 0x93f5ff : 0xff5708,
    toneMapped: false,
  });
  const head = new T.Group();
  group.add(head);
  head.position.set(
    ...(king
      ? [0.061, 1.78, 0.148]
      : guard
        ? [0.036, 1.61, 0.202]
        : [0.04, 2.19, 0.036]),
  );
  head.scale.setScalar(king ? 0.96 : guard ? 1 : 1.12);
  function add(parent, geometry, mat, x, y, z) {
    const part = new T.Mesh(geometry, mat);
    parent.add(part);
    part.position.set(x, y, z);
    part.castShadow = true;
    return part;
  }
  function band(y, r, h, material) {
    add(
      head,
      new T.CylinderGeometry(r, r * 0.98, h, 12),
      material,
      0,
      y,
      0,
    ).scale.z = 1.1;
  }
  const gem = (parent, mat, x, y, z, w, h, d) =>
    add(parent, new T.OctahedronGeometry(), mat, x, y, z).scale.set(w, h, d);
  band(0.046, 0.202, 0.35, iron);
  band(0.099, 0.207, 0.026, brass);
  band(0.028, 0.205, 0.086, black);
  band(-0.026, 0.206, 0.012, brass);
  band(0.172, 0.216, 0.126, king ? brass : iron);
  band(0.234, 0.219, 0.016, brass);
  band(0.19, 0.218, 0.045, iron);
  add(head, new T.CylinderGeometry(0.085, 0.2, 0.095, 12), iron, 0, 0.269, 0);
  const count = king ? 12 : 8;
  for (let i = 0; i < count; i++) {
    const a = (i * 2 * Math.PI) / count;
    const fin = new T.Group();
    fin.rotation.y = a;
    head.add(fin);
    const tall = guard
      ? 0.071
      : king
        ? i % 2
          ? 0.117
          : 0.211
        : i % 2
          ? 0.32
          : 0.115;
    gem(fin, brass, 0, 0.23, 0.222, 0.068, tall, 0.036);
    gem(fin, i % 2 ? iron : light, 0, 0.229, 0.249, 0.024, tall * 0.44, 0.011);
  }
  for (const side of [-1, 1]) {
    const cheek = new T.Group();
    head.add(cheek);
    cheek.rotation.y = side * 0.49;
    gem(cheek, king ? ivory : iron, 0, -0.102, 0.203, 0.111, 0.168, 0.046);
    gem(cheek, brass, 0, -0.102, 0.249, 0.012, 0.14, 0.008);
    const brow = add(
      cheek,
      new T.BoxGeometry(0.19, 0.027, 0.025),
      brass,
      0,
      0.079,
      0.207,
    );
    brow.rotation.z = side * 0.2;
    const slit = add(cheek, new T.OctahedronGeometry(), light, 0, 0.036, 0.221);
    slit.scale.set(0.078, 0.017, 0.018);
    slit.rotation.z = side * 0.18;
    for (let i = 0; i < 3; i++) {
      const feather = add(
        head,
        new T.OctahedronGeometry(),
        i === 1 ? iron : brass,
        side * (0.229 + i * 0.039),
        0.079 + i * 0.063,
        -0.01,
      );
      feather.scale.set(0.047, 0.162 + i * 0.021, 0.055);
      feather.rotation.z = -side * (0.32 + i * 0.14);
    }
  }
  gem(head, brass, 0, -0.015, 0.235, 0.038, 0.25, 0.049);
  gem(head, light, 0, 0.102, 0.274, 0.021, 0.049, 0.01);
  if (king) {
    const halo = add(
      head,
      new T.TorusGeometry(0.436, 0.009, 6, 80),
      brass,
      0,
      0.108,
      -0.235,
    );
    add(halo, new T.TorusGeometry(0.46, 0.004, 6, 80), light, 0, 0, 0);
    for (let i = -12; i <= 12; i++) {
      const a = (i * Math.PI) / 20;
      const ray = add(
        halo,
        new T.OctahedronGeometry(),
        brass,
        0.49 * Math.sin(a),
        0.49 * Math.cos(a),
        0,
      );
      ray.rotation.z = -a;
      ray.scale.set(0.013, i % 5 ? 0.042 : 0.124, 0.011);
    }
  }
  if (!king && !guard) {
    for (const side of [-1, 1]) {
      const horn = new T.CatmullRomCurve3(
        [
          [0.154, 0.15],
          [0.32, 0.23],
          [0.45, 0.47],
          [0.43, 0.62],
        ].map(([x, y]) => new T.Vector3(x * side, y, -0.05)),
      );
      for (let i = 0; i < 9; i++) {
        const start = horn.getPoint(i / 9),
          end = horn.getPoint((i + 1) / 9);
        const link = add(
          head,
          new T.CylinderGeometry(
            (8 - i) * 0.009,
            (9 - i) * 0.009,
            start.distanceTo(end) + 0.008,
            7,
          ),
          i % 3 === 0 ? brass : iron,
          0,
          0,
          0,
        );
        link.position.lerpVectors(start, end, 0.5);
        link.quaternion.setFromUnitVectors(
          new T.Vector3(0, 1, 0),
          end.sub(start).normalize(),
        );
      }
    }
  }
  const pin = new T.Group();
  group.add(pin);
  pin.position.set(
    ...(king
      ? [0.04, 1.405, 0.337]
      : guard
        ? [0.035, 1.285, 0.343]
        : [0.04, 1.781, 0.394]),
  );
  gem(pin, brass, 0, 0, 0, 0.119, 0.177, 0.054);
  gem(pin, iron, 0, 0, 0.04, 0.086, 0.133, 0.03);
  gem(pin, light, 0, 0, 0.068, 0.04, 0.082, 0.016);
  for (const side of [-1, 1]) {
    for (let j = 0; j < 3; j++) {
      const chain = new T.QuadraticBezierCurve3(
        new T.Vector3(0, 0, 0),
        new T.Vector3(side * 0.22, -0.152 + j * 0.065, 0.022),
        new T.Vector3(side * (king ? 0.275 : 0.36), 0.076, -0.221),
      );
      add(pin, new T.TubeGeometry(chain, 18, 0.006, 5), brass, 0, 0, 0);
    }
  }
  return (dx, dy, dz) => {
    head.position.x += dx;
    head.position.y += dy;
    head.position.z += dz;
    pin.position.x += dx * 0.75;
    pin.position.y += dy;
    pin.position.z += dz * 0.65;
  };
}
