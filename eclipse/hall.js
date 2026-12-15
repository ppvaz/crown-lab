import * as T from "three";
import { Reflector } from "three/addons/objects/Reflector.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const pi = Math.PI;
function texture(size, draw) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  draw(c.getContext("2d"), size);
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
}

function eclipse() {
  return texture(2048, (c, s) => {
    c.translate(s / 2, s / 2);
    const sky = c.createRadialGradient(0, 0, 302, 0, 0, 1024);
    for (const [r, color] of [
      [0, "#fffce1"],
      [0.025, "#ffbc55"],
      [0.12, "#f07926ad"],
      [0.39, "#ed611045"],
      [1, "#ff961000"],
    ])
      sky.addColorStop(r, color);
    c.fillStyle = sky;
    c.fillRect(-1024, -1024, s, s);
    for (let i = 0; i < 4600; i++) {
      c.rotate((2 * pi) / 4600);
      c.fillStyle = i % 23 === 0 ? "#fff6c08c" : "#ffe38b23";
      c.fillRect(
        296,
        0,
        Math.random() ** 4 * 370 + Math.random() * 45,
        Math.random() * 2,
      );
    }
    for (const r of [290, 297, 351, 358, 435, 445, 578]) {
      c.beginPath();
      c.arc(0, 0, r, 0, 2 * pi);
      c.strokeStyle = r < 300 ? "#ffffed" : "#ffe292c0";
      c.lineWidth = r < 300 ? 9 : 1.6;
      c.stroke();
    }
    for (let i = 0; i < 144; i++) {
      c.rotate(pi / 72);
      c.fillStyle = "#ffeab9";
      c.fillRect(445, -1, i % 12 ? 10 : 109, 2);
      if (i % 12 === 0) {
        c.beginPath();
        c.moveTo(454, 0);
        c.lineTo(492, -7);
        c.lineTo(578, 0);
        c.lineTo(492, 7);
        c.fill();
      }
    }
    const disk = c.createRadialGradient(0, 0, 160, 0, 0, 290);
    disk.addColorStop(0, "#0d151f");
    disk.addColorStop(0.9, "#2a2022");
    disk.addColorStop(1, "#bd5822");
    c.fillStyle = disk;
    c.beginPath();
    c.arc(0, 0, 288, 0, 2 * pi);
    c.fill();
  });
}

function standard() {
  return texture(768, (c, s) => {
    c.fillStyle = "#821323";
    c.fillRect(0, 0, s, s);
    c.strokeStyle = c.fillStyle = "#e7a954";
    for (const i of [20, 44, 54]) {
      c.lineWidth = i === 44 ? 7 : 2;
      c.strokeRect(i, 0, s - 2 * i, s - 14);
    }
    c.translate(384, 420);
    c.scale(1, 0.38);
    for (let i = 0; i < 32; i++) {
      c.rotate(pi / 16);
      c.beginPath();
      c.moveTo(120, 9);
      c.lineTo(i % 2 ? 180 : 240, 0);
      c.lineTo(120, -9);
      c.fill();
    }
    for (const r of [106, 119, 245]) {
      c.beginPath();
      c.arc(0, 0, r, 0, pi * 2);
      c.lineWidth = 5;
      c.stroke();
    }
    c.beginPath();
    c.moveTo(-61, 43);
    c.lineTo(-83, -47);
    c.lineTo(-28, 0);
    c.lineTo(0, -83);
    c.lineTo(28, 0);
    c.lineTo(83, -47);
    c.lineTo(61, 43);
    c.fill();
    c.fillRect(-58, 54, 116, 8);
    c.fillRect(-2, -1140, 4, 875);
    c.fillRect(-2, 260, 4, 650);
  });
}

export function hall(scene) {
  const stone = new T.MeshStandardMaterial({ color: 0x344052, roughness: 0.7 });
  const gold = new T.MeshStandardMaterial({
    color: 0xda9650,
    metalness: 0.57,
    roughness: 0.34,
  });
  const dark = new T.MeshStandardMaterial({ color: 0x131828 });
  const fire = new T.MeshBasicMaterial({ color: 0xffd15e, toneMapped: false });
  const pieces = new Map();
  function place(geo, mat, x, y, z, rz = 0, ry = 0) {
    geo.rotateZ(rz).rotateY(ry).translate(x, y, z);
    if (!pieces.has(mat)) pieces.set(mat, []);
    pieces.get(mat).push(geo.index ? geo.toNonIndexed() : geo);
  }
  function box(mat, x, y, z, w, h, d, ry = 0) {
    place(new T.BoxGeometry(w, h, d), mat, x, y, z, 0, ry);
  }
  function drum(mat, x, y, z, r, h, n = 12) {
    place(new T.CylinderGeometry(r, r, h, n), mat, x, y, z);
  }
  function arch(x, y, z, r, ry) {
    for (const [offset, thick, mat] of [
      [0, 0.32, stone],
      [-0.28, 0.052, gold],
      [0.3, 0.048, gold],
      [-0.41, 0.083, dark],
    ]) {
      place(
        new T.TorusGeometry(r + offset, thick, 8, 40, pi).scale(1, 1.6, 1),
        mat,
        x,
        y,
        z,
        0,
        ry,
      );
    }
  }
  const cloth = new T.MeshStandardMaterial({
    map: standard(),
    side: T.DoubleSide,
  });
  for (const side of [-1, 1]) {
    for (let z = -14; z <= 10; z += 4) {
      const x = side * 5.5;
      for (const [y, r, h, mat] of [
        [4, 0.55, 8, stone],
        [0.36, 0.94, 0.72, dark],
        [0.69, 0.95, 0.09, gold],
        [0.81, 0.77, 0.19, stone],
        [1, 0.64, 0.1, gold],
        [6.7, 0.75, 0.16, gold],
        [6.96, 0.92, 0.36, stone],
        [7.19, 1, 0.1, gold],
      ]) {
        drum(mat, x, y, z, r, h);
      }
      for (let i = 0; i < 10; i++)
        drum(
          stone,
          x + 0.56 * Math.sin((i * pi) / 5),
          3.8,
          z + 0.56 * Math.cos((i * pi) / 5),
          0.11,
          5.68,
          8,
        );
      arch(x, 7.2, z + 2, 2, pi / 2);
      arch(0, 7.2, z, 5.5, 0);
      const banner = new T.PlaneGeometry(1.48, 4.25, 32, 14);
      const p = banner.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const u = p.getX(i),
          v = p.getY(i);
        p.setZ(
          i,
          0.105 * Math.sin(u * 13 + v * 0.48) + 0.06 * Math.cos(6 * u - v),
        );
        p.setY(i, v + Math.abs(u) * 0.78 * Math.max(0, -v - 1.13));
      }
      banner.computeVertexNormals();
      place(banner, cloth, x - side * 0.79, 5.06, z + 0.42, 0, -side * 0.35);
      box(
        gold,
        x - side * 0.79,
        7.21,
        z + 0.42,
        1.95,
        0.08,
        0.08,
        -side * 0.35,
      );
      for (let j = -1; j <= 1; j++) {
        const xp = side * 10;
        drum(stone, xp, 6, z + j, 0.14, 12);
      }
      box(stone, side * 10, 1, z, 1, 2, 4);
    }
    for (const x of [3.3, 3.42, 4.7])
      box(gold, side * x, 0.013, 0, 0.024, 0.012, 27);
    for (let i = 0; i < 9; i++) {
      const x = side * (3.72 + Math.random() * 0.4),
        z = 6 - i * 1.55;
      for (let j = 0; j < 8; j++) {
        const a = x + Math.random() * 0.87,
          b = z + Math.random() * 0.65,
          h = 0.12 + Math.random() ** 2 * 0.65;
        drum(gold, a, h * 0.5, b, 0.055, h, 8);
        place(
          new T.SphereGeometry(0.045, 7, 5).scale(1, 2.8, 1),
          fire,
          a,
          h + 0.095,
          b,
        );
      }
    }
  }
  for (let i = 0; i < 10; i++) {
    box(stone, 0, 0.11 + i * 0.22, -4 - i * 0.68, 10, 0.22, 0.7);
    box(gold, 0, 0.2 + i * 0.22, -3.65 - i * 0.68, 10, 0.028, 0.04);
  }
  for (const r of [2.84, 2.91, 3.1]) {
    place(
      new T.TorusGeometry(r, 0.013, 6, 128).rotateX(pi / 2),
      gold,
      0,
      0.015,
      0,
    );
  }
  for (let i = 0; i < 64; i++) {
    const a = (i * pi) / 32;
    box(
      gold,
      Math.sin(a) * 3,
      0.014,
      Math.cos(a) * 3,
      0.028,
      0.015,
      i % 4 ? 0.1 : 0.38,
      a,
    );
  }
  for (let x = -9; x <= 9; x += 3) {
    drum(stone, x, 5, 11, 0.46, 10);
    arch(x + 1.5, 4.2, 11, 1.5, 0);
    box(dark, x, 2.6, 12, 3, 5.2, 0.4);
    for (let j = -1; j <= 1; j++)
      box(gold, x + j * 0.65, 3.2, 11.7, 0.036, 4, 0.08);
  }
  const glow = texture(128, (c) => {
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, "#fff");
    g.addColorStop(0.13, "#ffb14e99");
    g.addColorStop(0.5, "#f54d1122");
    g.addColorStop(1, "#e42c0000");
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
  });
  const flames = [];
  for (const side of [-1, 1]) {
    for (const z of [-6, -1.5, 3.8, 8]) {
      const x = side * (z === -6 ? 2.95 : 3.85),
        y = z === -6 ? 2.75 : 1.25;
      drum(dark, x, y / 2, z, 0.22, y);
      drum(gold, x, y - 0.28, z, 0.26, 0.1);
      place(new T.CylinderGeometry(0.58, 0.2, 0.4, 12), gold, x, y, z);
      drum(gold, x, y + 0.19, z, 0.61, 0.08);
      for (let i = 0; i < 14; i++) {
        const h = 0.2 + Math.random() * 0.68;
        place(
          new T.OctahedronGeometry(0.12).scale(1, h * 4, 1),
          fire,
          x + Math.random() * 0.72 - 0.36,
          y + 0.16 + h * 0.35,
          z + Math.random() * 0.44 - 0.22,
          Math.random() * 0.46,
        );
      }
      const sprite = new T.Sprite(
        new T.SpriteMaterial({
          map: glow,
          blending: T.AdditiveBlending,
          depthWrite: false,
        }),
      );
      sprite.position.set(x, y + 0.48, z + 0.61);
      sprite.scale.setScalar(4.4);
      scene.add(sprite);
      const light = new T.PointLight(0xff4708, 21, 7);
      light.position.set(x, y + 0.75, z);
      scene.add(light);
      flames.push({ light, sprite });
    }
  }
  for (const [material, geometries] of pieces) {
    scene.add(new T.Mesh(mergeGeometries(geometries), material));
  }
  const disc = new T.Mesh(
    new T.PlaneGeometry(23, 23),
    new T.MeshBasicMaterial({
      map: eclipse(),
      transparent: true,
      fog: false,
      depthWrite: false,
    }),
  );
  disc.position.set(0, 6.55, -13);
  scene.add(disc);
  const mirror = new Reflector(new T.PlaneGeometry(40, 40), {
    color: 0x868686,
    textureWidth: 768,
    textureHeight: 512,
    multisample: 0,
  });
  mirror.rotation.x = -pi / 2;
  scene.add(mirror);
  const slate = texture(1024, (c, s) => {
    c.fillStyle = "#344051";
    c.fillRect(0, 0, s, s);
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 4; j++) {
        c.fillStyle = "#0c0e17";
        c.fillRect(i * 256, j * 256, 255, 255);
        c.fillStyle = `hsl(215,23%,${18 + Math.random() * 6}%)`;
        c.fillRect(i * 256 + 2, j * 256 + 2, 251, 251);
      }
    for (let i = 0; i < 160000; i++) {
      c.fillStyle = Math.random() > 0.5 ? "#fff1" : "#0002";
      c.fillRect(Math.random() * s, Math.random() * s, 2, 2);
    }
  });
  slate.wrapS = slate.wrapT = T.RepeatWrapping;
  slate.repeat.set(7, 7);
  const floor = new T.Mesh(
    new T.PlaneGeometry(40, 40),
    new T.MeshStandardMaterial({
      map: slate,
      bumpMap: slate,
      bumpScale: 0.09,
      roughness: 0.42,
      transparent: true,
      opacity: 0.69,
    }),
  );
  floor.rotation.x = -pi / 2;
  floor.position.y = 0.007;
  floor.receiveShadow = true;
  floor.renderOrder = 1;
  scene.add(floor);
  const particles = new T.BufferGeometry();
  const coords = Float32Array.from({ length: 3000 }, (_, i) =>
    i % 3 === 1 ? Math.random() * 10 : Math.random() * 19 - 9.5,
  );
  particles.setAttribute("position", new T.BufferAttribute(coords, 3));
  const sparks = new T.Points(
    particles,
    new T.PointsMaterial({
      map: glow,
      size: 0.085,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  );
  scene.add(sparks);
  return (t, dt) => {
    flames.forEach(({ light, sprite }, i) => {
      light.intensity = 16 + Math.sin(t * 8 + i) * 3 + Math.sin(t * 17 - i) * 2;
      sprite.scale.y = light.intensity * 0.25;
    });
    for (let i = 1; i < coords.length; i += 3)
      coords[i] = (coords[i] + dt * (0.12 + (i % 9) * 0.04)) % 10;
    sparks.rotation.y = t * 0.025;
    particles.attributes.position.needsUpdate = true;
  };
}
