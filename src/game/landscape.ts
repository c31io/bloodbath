import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { EGG_SPOTS } from "./bedroom.js";
import { BLOCK, BOUNDS, HOMES, LEAVES, NECTAR, panes, type BlockBox } from "./block.js";
import type { NightWorld } from "./night.js";

const TAU = Math.PI * 2;
const cube = new THREE.BoxGeometry();
const rounded = new RoundedBoxGeometry(1, 1, 1, 1, 0.23);
const gem = new THREE.IcosahedronGeometry(0.5);
const drum = new THREE.CylinderGeometry(0.5, 0.5, 1, 16);
const reed = new THREE.CylinderGeometry(0.5, 0.5, 1, 5, 1, true);
const spire = new THREE.ConeGeometry(0.5, 1, 9);
const up = new THREE.Vector3(0, 1, 0);
const origin = new THREE.Vector3(), scale = new THREE.Vector3(), tmp = new THREE.Vector3();
const rotation = new THREE.Quaternion(), angles = new THREE.Euler(), tint = new THREE.Color();
const transform = new THREE.Matrix4(), normal = new THREE.Matrix3();

// Flatten scenery to one indexed mesh per spatial batch, not a scene node
// per picket, petal or grass blade. All templates remain CPU-side.
class Batch {
  private positions: number[] = [];
  private normals: number[] = [];
  private colors: number[] = [];
  private indices: number[] = [];

  private stamp(shape: THREE.BufferGeometry, color: number) {
    transform.compose(origin, rotation, scale);
    normal.getNormalMatrix(transform);
    const start = this.positions.length / 3;
    const p = shape.getAttribute("position"), n = shape.getAttribute("normal");
    tint.setHex(color);
    for (let i = 0; i < p.count; i++) {
      tmp.fromBufferAttribute(p, i).applyMatrix4(transform);
      this.positions.push(tmp.x, tmp.y, tmp.z);
      tmp.fromBufferAttribute(n, i).applyNormalMatrix(normal);
      this.normals.push(tmp.x, tmp.y, tmp.z);
      this.colors.push(tint.r, tint.g, tint.b);
    }
    const index = shape.index;
    if (index) {
      for (let i = 0; i < index.count; i++) this.indices.push(start + index.getX(i));
    } else {
      for (let i = 0; i < p.count; i++) this.indices.push(start + i);
    }
  }

  add(shape: THREE.BufferGeometry, color: number, x: number, y: number, z: number, w: number, h: number, d: number, yaw = 0, tilt = 0) {
    origin.set(x, y, z);
    scale.set(w, h, d);
    rotation.setFromEuler(angles.set(0, yaw, tilt, "YXZ"));
    this.stamp(shape, color);
  }

  stem(color: number, r: number, x: number, y: number, z: number, tx: number, ty: number, tz: number) {
    origin.set((x + tx) / 2, (y + ty) / 2, (z + tz) / 2);
    tmp.set(tx - x, ty - y, tz - z);
    scale.set(r * 2, tmp.length(), r * 2);
    rotation.setFromUnitVectors(up, tmp.normalize());
    this.stamp(reed, color);
  }

  blade(color: number, x: number, z: number, dx: number, dz: number, height: number) {
    const i = this.positions.length / 3;
    this.positions.push(x - dz, 0, z + dx, x + dz, 0, z - dx, x + dx * 3, height, z + dz * 3);
    tint.setHex(color);
    for (let k = 0; k < 3; k++) {
      const shade = k === 2 ? 1.35 : 0.45;
      this.colors.push(tint.r * shade, tint.g * shade, tint.b * shade);
      this.normals.push(0, 1, 0);
    }
    this.indices.push(i, i + 2, i + 1);
  }

  mesh(material: THREE.Material) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(this.positions, 3));
    geo.setAttribute("normal", new THREE.Float32BufferAttribute(this.normals, 3));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(this.colors, 3));
    geo.setIndex(this.indices);
    return new THREE.Mesh(geo, material);
  }
}

// Cosmetic entropy is local to each patch. Crossing a streaming boundary
// must never rearrange the garden, or advance the simulation's random stream.
function variation(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

const { minX, minZ, maxX, maxZ } = BOUNDS;
const width = maxX - minX, depth = maxZ - minZ;
const paths = [-12, 0.42, 8];

/** A single ground plane: paths, paint, ambient occlusion, rugs and pool
 * coping share it, so none of the small marks z-fight at grazing angles. */
function ground() {
  const random = variation(621);
  const canvas = document.createElement("canvas");
  canvas.width = width * 64;
  canvas.height = depth * 64;
  const g = canvas.getContext("2d")!;
  g.scale(64, 64);
  g.translate(-minX, -minZ);
  function rect(color: string, x: number, z: number, w: number, d: number) {
    g.fillStyle = color;
    g.fillRect(x, z, w, d);
  }
  function wash(x: number, z: number, rx: number, rz: number, color: string) {
    g.save();
    g.translate(x, z);
    g.scale(rx, rz);
    const grad = g.createRadialGradient(0, 0, 0.15, 0, 0, 1);
    grad.addColorStop(0, color);
    grad.addColorStop(1, "transparent");
    g.fillStyle = grad;
    g.fillRect(-1, -1, 2, 2);
    g.restore();
  }
  rect("#438460", minX, minZ, width, depth);
  rect("#7c8a48", minX, minZ, 16, 7);
  rect("#bd8869", 0, minZ, 16, 7);
  for (let i = 0; i < 540; i++) {
    const x = minX + random() * width, z = minZ + random() * depth;
    wash(x, z, 0.6 + 2 * random(), 0.6 + random(), i % 2 ? "#2a314742" : "#e4d04a3a");
  }
  for (let i = 0; i < 32000; i++) {
    rect(i % 2 ? "#20304235" : "#fad58649", minX + random() * width, minZ + random() * depth, 0.02 + 0.05 * random(), 0.025);
  }
  // Fresh tyre marks in the building lot, then a two-lane road with drains.
  for (const x of [3.67, 5.14]) {
    rect("#63404440", x, -19, 0.27, 5);
    for (let z = -19; z < -14; z += 0.15) rect("#643d4535", x, z, 0.28, 0.08);
  }
  rect("#403e55", minX, -14, width, 4);
  for (let i = 0; i < 6600; i++) rect("#c9b3b32b", minX + random() * width, -14 + random() * 4, 0.025, 0.025);
  for (let x = minX; x < maxX; x++) {
    if (x % 2 === 0) rect("#efb475", x, -12.04, 1.05, 0.08);
    for (const z of [-14, -10.47]) {
      rect("#958993", x, z, 0.98, 0.47);
      rect("#d2b4a2", x, z + (z === -14 ? 0.41 : 0), 0.98, 0.06);
      if (x % 6 === 1) {
        rect("#343347", x + 0.14, z + 0.08, 0.7, 0.31);
        for (let j = 0; j < 8; j++) rect("#66617a", x + 0.17 + j * 0.085, z + 0.08, 0.036, 0.31);
      }
    }
  }
  for (let z = -13.33; z < -10.6; z += 0.45) rect("#cfbdaf", -2.27, z, 1.68, 0.25);
  for (const x of paths) {
    for (let j = 0; j < 12; j++) {
      const z = -9.99 + j * 0.62;
      if (x === 8 && z > -9.6 && z < -4.43) continue;
      rect(j % 3 ? "#b99883" : "#d4ab8a", x - 0.46 + random() * 0.09, z, 0.86, 0.53);
      rect("#f3c69a", x - 0.39, z + 0.02, 0.76, 0.035);
    }
  }
  for (let i = 0; i < 10; i++) for (let j = 0; j < 10; j++) {
    rect((i + j) % 2 ? "#ceb5a4" : "#e3c1a3", 7.5 + 0.5 * i, -9.5 + 0.5 * j, 0.48, 0.48);
  }
  for (const id of ["pool", "pond", "puddle"] as const) {
    const { anchor: { x, z }, diameter } = EGG_SPOTS[id];
    wash(x, z, diameter * 0.74, diameter * 0.74, id === "pool" ? "#19839d" : "#3a3245b3");
    g.fillStyle = id === "pool" ? "#2998ad" : id === "pond" ? "#245864" : "#655447";
    g.beginPath();
    g.arc(x, z, diameter / 2 + 0.035, 0, TAU);
    g.fill();
  }
  for (const { x } of HOMES) {
    rect("#493442", x - 3.05, -2.53, 6.1, 5.06);
    for (let i = 0; i < 25; i++) {
      for (let j = 0; j < 4; j++) {
        const start = Math.max(-3, -3 - (i % 3) * 0.64 + 2 * j);
        const end = Math.min(3, -1 - (i % 3) * 0.64 + 2 * j);
        if (end > start) rect(x === 0 ? "#574761" : (i + j) % 3 ? "#94584d" : "#835050", x + start, -2.5 + i * 0.2, end - start - 0.016, 0.182);
      }
    }
    if (x !== 0) {
      rect("#9d4356", x - 1.76, -0.69, 3.57, 2.32);
      rect("#edb678", x - 1.67, -0.6, 3.39, 2.14);
      rect(x > 0 ? "#3a6e89" : "#793458", x - 1.61, -0.54, 3.27, 2.02);
      for (let i = 0; i < 16; i++) rect("#e2b486", x - 1.6 + i * 0.21, 1.3, 0.1, 0.075);
    }
    wash(x, -2.55, 4.3, 0.94, "#1d123991");
  }
  for (const { center: { x, y, z }, size: s, form } of BLOCK) {
    if (y - s.y / 2 < 0.1 || form === "crown") {
      wash(x + s.y * 0.13, z + s.y * 0.18, s.x * 0.84 + 0.27, s.z * 0.84 + 0.27, "#160f3485");
    }
    if (form === "lamp") wash(x, z, y * 0.75, y * 0.75, "#ffb551a0");
  }
  for (const { center: { x, z } } of LEAVES) wash(x + 0.17, z + 0.16, 0.97, 0.73, "#203243ad");
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), new THREE.MeshLambertMaterial({ map }));
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set((minX + maxX) / 2, 0, (minZ + maxZ) / 2);
  return mesh;
}

function structure(b: Batch, light: Batch, row: BlockBox) {
  const { center: { x, y, z }, size: { x: w, y: h, z: d }, form, color } = row;
  switch (form) {
    case "support": return; // the round vessels below own their three interlocking hulls
    case "trunk":
    case "round":
      b.add(drum, color, x, y, z, w, h, d);
      if (form === "trunk") {
        for (let j = 0; j < 7; j++) {
          const a = j * TAU / 7, dx = Math.cos(a), dz = Math.sin(a);
          b.stem(0x533a45, 0.025, x + dx * 0.15, 0, z + dz * 0.15, x + dx * 0.14, h, z + dz * 0.14);
        }
      }
      return;
    case "crown":
      // A scalloped canopy, with fruit low enough to see from below.
      b.add(rounded, color, x, y, z, w, h, d);
      for (let i = 0; i < 14; i++) {
        const a = TAU * i / 14;
        const dx = Math.cos(a), dz = Math.sin(a);
        b.add(gem, i % 2 ? color + 0x112416 : color + 0x22220a,
          x + dx * w * 0.37, y + h * (0.19 + 0.11 * Math.sin(5 * a)), z + dz * d * 0.37, w * 0.33, h * 0.52, d * 0.33, a);
        if (z < -14) {
          b.add(gem, i % 3 ? 0xf37637 : 0xdc4243, x + dx * w * 0.47, y - h * 0.39, z + dz * d * 0.47, 0.17, 0.19, 0.17);
        }
      }
      return;
    case "lamp":
      light.add(drum, 0xffcb7e, x, y, z, w * 0.94, h * 0.73, d * 0.94);
      for (const sign of [-1, 1]) b.add(drum, color, x, y + sign * h * 0.42, z, w, h * 0.16, d);
      for (let j = 0; j < 4; j++) {
        const a = Math.PI / 4 + j * Math.PI / 2;
        b.add(cube, color, x + w * Math.sin(a) * 0.47, y, z + d * Math.cos(a) * 0.47, 0.018, h, 0.018);
      }
      return;
    case "stone":
      b.add(rounded, color, x, y, z, w, h, d, x * 5);
      return;
    case "fence": {
      b.add(cube, 0x593d46, x, y, z, 0.05, h * 0.95, d);
      const count = Math.ceil(d / 0.18);
      for (let i = 0; i < count; i++) {
        const p = z - d / 2 + (i + 0.5) * d / count;
        b.add(cube, i % 3 ? color : 0xb67759, x, y, p, w, h, d / count - 0.014);
      }
      for (const dy of [-0.31, 0.32]) b.add(cube, 0xe7a86e, x, y + dy, z, 0.13, 0.083, d);
      return;
    }
    case "bookcase": {
      b.add(cube, 0x432e3c, x, y, z + 0.03, w, h, d - 0.06);
      const books = [0xc25945, 0xd08a54, 0x6fa4a4, 0x6d7aa7, 0xd7ac87];
      const random = variation(x * 100);
      for (let j = 0; j < 5; j++) {
        const base = j * h / 5;
        b.add(cube, color, x, base + 0.035, z, w, 0.07, d);
        for (let k = 0; k < 14; k++) {
          const high = 0.18 + 0.15 * random();
          const xx = x + (k - 6.5) * 0.105;
          b.add(cube, books[Math.floor(random() * books.length)]!, xx, base + 0.07 + high / 2, z - 0.13, 0.092, high, 0.16);
          b.add(cube, 0xe2b06c, xx, base + 0.12, z - 0.213, 0.092, 0.019, 0.012);
        }
      }
      for (const s of [-1, 1]) b.add(cube, color, x + s * (w / 2 - 0.035), y, z, 0.07, h, d);
      return;
    }
    case "crate":
      b.add(cube, color, x, y, z, w, h, d);
      for (const sign of [-1, 1]) {
        b.add(cube, 0x864948, x, y + sign * h * 0.4, z, w + 0.023, 0.088, d + 0.023);
        b.add(cube, 0xe6aa6f, x, y, z + sign * d / 2, Math.hypot(w - 0.12, h - 0.12), 0.085, 0.037, 0, Math.atan2(h - 0.12, w - 0.12));
      }
      return;
    default:
      b.add(cube, color, x, y, z, w, h, d);
      if (form === "barricade") {
        for (let j = 0; j < 6; j++) {
          b.add(cube, 0xffedc4, x + (j - 2.5) * 0.3, y, z, 0.127, 0.76, d + 0.014, 0, -0.35);
        }
        for (const s of [-1, 1]) light.add(cube, 0xff6926, x + s * 0.83, y * 2, z, 0.21, 0.07, 0.21);
      }
  }
}

function home(b: Batch, light: Batch, x: number) {
  const trim = 0xf2c595, dark = 0x4a3244;
  // Siding follows the actual cut-outs, including the permanently open doors.
  for (const row of BLOCK) {
    const { x: cx, y, z } = row.center;
    if (Math.abs(cx - x) > 3.15 || z !== -2.55 || row.size.z !== 0.1) continue;
    for (let i = 1; i < 15; i++) {
      const level = i * 0.2;
      if (Math.abs(level - y) < row.size.y / 2) b.add(cube, dark, cx, level, -2.603, row.size.x, 0.012, 0.01);
    }
  }
  for (const sign of [-1, 1]) {
    b.add(cube, trim, x + sign * 3.04, 1.5, -2.594, 0.13, 3, 0.048);
    b.add(cube, trim, x + sign * 3.04, 1.5, 2.594, 0.13, 3, 0.048);
    b.add(cube, trim, x, 3.055, sign * 2.915, 6.65, 0.073, 0.017);
    b.add(cube, trim, x + sign * 1.57, 3.85, -2.93, 3.44, 0.065, 0.032, 0, -sign * 0.375);
    if (sign > 0 || x === 0) b.add(cube, trim, x, 0.072, sign * 2.49, 6, 0.144, 0.019);
    b.add(cube, dark, x + sign * 2.99, 0.072, 0, 0.019, 0.144, 5);
  }
  b.add(cube, dark, x, 3.66, -2.937, 0.83, 0.58, 0.024);
  for (let j = 0; j < 4; j++) {
    light.add(cube, 0xed8a47, x, 3.47 + j * 0.122, -2.953, 0.69, 0.054, 0.009);
  }
  // Brass trim and shutters make the clear, unglazed opening easy to read.
  for (const dx of [-1, 1]) {
    b.add(cube, dark, x + dx * 0.97, 1.78, -2.614, 0.25, 0.82, 0.026);
    for (let i = 0; i < 7; i++) b.add(cube, 0x985d4d, x + dx * 0.97, 1.46 + i * 0.105, -2.633, 0.21, 0.054, 0.024);
  }
  if (x === 0) {
    b.add(cube, dark, x - 2, 1.1, -2.606, 1.08, 2.2, 0.014);
    for (const y of [0.58, 1.61]) b.add(cube, 0x894657, x - 2, y, -2.62, 0.87, 0.85, 0.02);
    b.add(gem, 0xf9be75, x - 1.61, 1.11, -2.635, 0.07, 0.07, 0.07);
    return;
  }
  for (const dx of [-0.58, 0.58]) b.add(cube, trim, x - 2 + dx, 1.1, -2.613, 0.1, 2.2, 0.025);
  b.add(cube, trim, x - 2, 2.27, -2.613, 1.27, 0.14, 0.025);
  for (let i = 0; i < 3; i++) {
    b.add(rounded, x > 0 ? 0xe9976a : 0x62a6ad, x - 0.04 + i * 0.58, 0.502, 1.99, 0.57, 0.08, 0.53);
    const dx = x + 0.54 + (i - 1) * 0.52;
    b.add(cube, dark, dx, 1.78, 2.483, 0.48, 0.66, 0.032);
    b.add(cube, i % 2 ? 0xa55260 : 0x437890, dx, 1.78, 2.462, 0.41, 0.59, 0.015);
    b.add(gem, 0xffcf7c, dx, 1.85 + i * 0.023, 2.448, 0.27, 0.27, 0.023);
    b.add(cube, 0xb07354, x + 2.132, 0.18 + i * 0.29, -1.49, 0.025, 0.254, 1.35);
    b.add(cube, trim, x + 2.114, 0.18 + i * 0.29, -1.49, 0.029, 0.052, 0.23);
  }
  // Open book on the coffee table.
  for (const side of [-1, 1]) b.add(cube, 0xffdfa8, x - 0.84 + side * 0.09, 0.447, 0.36, 0.177, 0.026, 0.27, 0, side * 0.09);
}

function bloom(b: Batch, light: Batch, i: number) {
  const { center: { x, y, z }, size, color } = LEAVES[i]!;
  const flower = NECTAR[i]!;
  const w = size.x, d = size.z;
  b.add(rounded, color, x, y, z, w, size.y, d);
  // Both faces need a vein pattern: the underside is the player's shelter.
  for (const side of [-1, 1]) {
    const level = y + side * size.y / 2;
    b.stem(0xe3dd7d, 0.008, x - w * 0.48, level, z, x + w * 0.48, level, z);
    for (let j = -2; j <= 2; j++) {
      for (const s of [-1, 1]) {
        b.stem(0xb3d16c, 0.004, x + j * w * 0.144, level, z, x + j * w * 0.144 + (x > 0 ? -0.11 : 0.11), level, z + s * d * 0.41);
      }
    }
  }
  const hot = i % 3 === 0 ? 0xff664e : i % 3 === 1 ? 0xff77ac : 0xff974d;
  b.stem(0x6aa54e, 0.018, flower.x, y, z, flower.x, flower.y - 0.015, z);
  for (let k = 0; k < 10; k++) {
    const a = k * TAU / 10;
    b.add(gem, k % 2 ? hot : 0xffb771, flower.x + Math.cos(a) * 0.114, flower.y, z - Math.sin(a) * 0.114, 0.219, 0.072, 0.122, a, 0.24);
    if (k % 2 === 0) b.add(gem, 0x4c9956, flower.x + Math.cos(a) * 0.13, 0.14, z - Math.sin(a) * 0.13, 0.49, 0.073, 0.14, a, 0.62);
  }
  light.add(gem, 0xffdb60, flower.x, flower.y + 0.016, z, 0.17, 0.115, 0.17);
}

function waterside(b: Batch, light: Batch) {
  const random = variation(233);
  for (const id of ["pool", "barrel", "birdbath", "tire"] as const) {
    const { anchor: { x, y, z }, diameter } = EGG_SPOTS[id];
    const r = diameter / 2;
    if (id === "barrel") {
      b.add(drum, 0x8e5246, x, 0.4, z, 0.9, 0.8, 0.9);
      for (const y of [0.09, 0.58, 0.78]) b.add(drum, 0x3b4152, x, y, z, 0.932, 0.061, 0.932);
    } else if (id === "birdbath") {
      b.add(drum, 0xdfbd99, x, 0.898, z, 0.91, 0.211, 0.91);
      for (const y of [0.1, 0.76]) b.add(drum, 0xeec8a3, x, y, z, 0.33, 0.086, 0.33);
    } else if (id === "tire") {
      b.add(drum, 0x262837, x, 0.09, z, 0.97, 0.18, 0.97);
    } else {
      b.add(drum, 0x5a9eab, x, 0.022, z, diameter + 0.13, 0.043, diameter + 0.13);
    }
    const segments = id === "pool" ? 56 : 28;
    for (let i = 0; i < segments; i++) {
      const a = i * TAU / segments, dx = Math.sin(a), dz = Math.cos(a);
      const thick = id === "pool" ? 0.19 : id === "tire" ? 0.16 : 0.06;
      const rad = r + thick * 0.5;
      let color = 0xf5d7b1;
      if (id === "pool") color = i % 2 ? 0xf9e6cc : 0x63bbc8;
      if (id === "barrel") color = i % 2 ? 0xb57546 : 0xd49158;
      if (id === "tire") color = i % 2 ? 0x29263c : 0x3b3747;
      b.add(cube, color, x + dx * rad, y - 0.032, z + dz * rad, TAU * rad / segments, 0.063, thick, a);
      if (id === "tire") b.add(cube, 0x393745, x + dx * 0.479, 0.105, z + dz * 0.479, 0.08, 0.17, 0.042, a, 0.15);
      if (id === "pool" && i % 7 === 0) light.add(cube, 0x61e5ee, x + dx * rad, y, z + dz * rad, 0.13, 0.011, 0.057, a);
    }
  }
  const { anchor: { x, y, z }, diameter } = EGG_SPOTS.pond;
  for (let i = 0; i < 13; i++) {
    const a = i * TAU / 13;
    const dx = Math.sin(a), dz = Math.cos(a);
    const size = 0.14 + random() * 0.24;
    const r = diameter / 2 - size * 0.62;
    b.add(drum, i % 2 ? 0x63a464 : 0x9eba55, x + dx * r, y + 0.012, z + dz * r, size, 0.018, size * 0.92, a);
    if (i === 3 || i === 4) continue; // clear view east at emergence
    for (let j = 0; j < 7; j++) {
      const xx = x + dx * 1.58 + random() * 0.34 - 0.17, zz = z + dz * 1.58 + random() * 0.34 - 0.17;
      const h = 0.21 + random() * 0.29;
      b.stem(0x8fbc57, 0.012, xx, 0, zz, xx + dx * 0.12, h, zz + dz * 0.12);
      if (j % 3 === 0) b.add(gem, 0xc66c3f, xx + dx * 0.12, h, zz + dz * 0.12, 0.057, 0.19, 0.057);
    }
  }
}

/** The next block and distant skyline are outside flight bounds. Leave the
 * road open through both ends instead of closing the view with a wall. */
function horizon(b: Batch, light: Batch) {
  const random = variation(9128);
  b.add(cube, 0x436949, 0, -0.14, -8, 112, 0.24, 112);
  b.add(cube, 0x403e55, 0, -0.062, -12, 112, 0.1, 4);
  for (const side of [-1, 1]) {
    for (let i = -16; i <= 16; i++) {
      for (const north of [true, false]) {
        const x = north ? i * 1.1 : side * 16.7;
        const z = north ? (side < 0 ? minZ - 0.73 : maxZ + 0.73) : i - 8;
        if (!north && Math.abs(z + 12) < 2.7) continue;
        const h = 1.25 + random() * 0.73;
        b.add(rounded, i % 2 ? 0x25625a : 0x385d58, x, h / 2, z, 1.31, h, 1.31);
        if (i % 3 === 0) {
          const xx = x + (north ? 0 : side * 1.89), zz = z + (north ? side * 1.89 : 0);
          const high = random() * 3.7 + 2.23;
          b.add(spire, 0x315362, xx, high / 2, zz, 3.6, high, 3.6);
          b.add(spire, 0x3e6964, xx, high * 0.83, zz, 2.55, high * 0.72, 2.55);
        }
      }
    }
  }
  for (let i = 0; i < 46; i++) {
    const a = i * TAU / 46, dx = Math.sin(a), dz = Math.cos(a);
    const r = 25 + random() * 5;
    const x = dx * r, z = dz * r - 8;
    const height = 3.1 + random() * 6.7;
    b.add(cube, i % 2 ? 0x484669 : 0x595273, x, height / 2, z, 4.2, height, 4, a);
    for (let j = 0; j < 4; j++) {
      const offset = random() * 2.7 - 1.35;
      light.add(cube, 0xce9468, x - dx * 2.01 + dz * offset, height - 0.7 - j * 0.63, z - dz * 2.01 - dx * offset, 0.66, 0.24, 0.035, a);
    }
  }
  // Tower crane marks the site from the far side of the street.
  for (const x of [6.8, 7.5]) b.add(cube, 0xed9244, x, 4.1, -22, 0.15, 8.2, 0.15);
  for (let j = 0; j < 10; j++) b.add(cube, 0xe28c48, 7.15, 0.42 + j * 0.8, -22, 1.08, 0.105, 0.11, 0, j % 2 ? 0.83 : -0.83);
  b.add(cube, 0xe68340, 9.2, 7.41, -22, 11, 0.36, 0.53);
  b.add(cube, 0x514665, 4.43, 6.99, -22, 1.14, 0.62, 0.83);
  b.stem(0xd5854c, 0.045, 7.15, 8.2, -22, 14.5, 7.5, -22);
  light.add(gem, 0xff6843, 7.15, 8.23, -22, 0.25, 0.25, 0.25);
}

function glass() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const g = canvas.getContext("2d")!;
  const sky = g.createLinearGradient(0, 0, 0, 128);
  sky.addColorStop(0, "#667fdfcf");
  sky.addColorStop(0.65, "#8de2f55e");
  sky.addColorStop(1, "#5b6795a2");
  g.fillStyle = sky;
  g.fillRect(0, 0, 128, 128);
  g.lineWidth = 7;
  g.strokeStyle = "#ffe1ad";
  g.strokeRect(0, 0, 128, 128);
  g.rotate(0.48);
  g.fillStyle = "#c4efff80";
  g.fillRect(62, -100, 7, 240);
  g.fillRect(77, -100, 19, 240);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, side: THREE.DoubleSide });
}

const tileW = 4, tileD = 5;
function meadow(x0: number, z0: number, seed: number) {
  const b = new Batch(), random = variation(seed);
  tuft: for (let i = 0; i < 440; i++) {
    const x = x0 + random() * tileW, z = z0 + random() * tileD;
    if (z >= -14 && z <= -10) continue;
    if (Math.abs(z) < 2.62 && Math.abs(x - 10 * Math.round(x / 10)) < 3.11) continue;
    if (z > -10 && z < -2.6) {
      for (const p of paths) if (Math.abs(x - p) < 0.51) continue tuft;
    }
    if (Math.abs(x - 10) < 2.56 && Math.abs(z + 7) < 2.56) continue;
    if ((x + 9) ** 2 + (z + 6.5) ** 2 < 2.35 || (x + 2) ** 2 + (z + 9) ** 2 < 0.57) continue;
    if (z < -14 && x > 0) {
      if (i % 20 === 0) b.add(gem, i % 40 ? 0xb77559 : 0x95807b, x, 0.014, z, 0.11, 0.063, 0.08, i);
      continue;
    }
    const tall = 0.05 + random() * 0.15;
    const color = i % 3 ? 0x71aa51 : z < -14 ? 0xe6cb65 : 0xa5ca59;
    for (let j = 0; j < 5; j++) {
      const a = j * 1.25 + i, dx = Math.cos(a), dz = Math.sin(a);
      b.blade(color, x + dx * 0.012, z + dz * 0.012, dx * 0.017, dz * 0.017, tall * (0.6 + 0.5 * random()));
    }
    if (i % 23 === 0) {
      b.stem(0x809449, 0.005, x, 0, z, x, tall, z);
      b.add(gem, i % 2 ? 0xffde82 : 0xf1d6fe, x, tall, z, 0.073, 0.061, 0.073);
    }
  }
  return b;
}

interface Patch {
  x: number;
  z: number;
  mesh?: THREE.Mesh;
}

export class Landscape {
  private world?: NightWorld | null;
  private readonly terrain = ground();
  private readonly sashes: THREE.Mesh[] = [];
  private readonly patches: Patch[] = [];
  private readonly greens = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  private readonly wind = { value: new THREE.Vector2() };
  private readonly clock = { value: 0 };
  private readonly festoon: THREE.Mesh;
  private readonly last = new THREE.Vector3(Infinity, Infinity, Infinity);

  constructor(private readonly parent: THREE.Group) {
    const matte = new THREE.MeshLambertMaterial({ vertexColors: true });
    const glow = new THREE.MeshBasicMaterial({ vertexColors: true });
    glow.color.setScalar(2.3);
    const light = new Batch(), distant = new Batch();
    horizon(distant, light);
    parent.add(this.terrain, distant.mesh(matte));

    // Split the permanent scene by district for ordinary frustum culling.
    const districts = Array.from({ length: 5 }, () => new Batch());
    function district(x: number, z: number) {
      return districts[z <= -14 ? (x < 0 ? 3 : 4) : x < -5 ? 1 : x > 5 ? 2 : 0]!;
    }
    for (const row of BLOCK) structure(district(row.center.x, row.center.z), light, row);
    for (const { x } of HOMES) home(district(x, 0), light, x);
    LEAVES.forEach(({ center: { x, z } }, i) => bloom(district(x, z), light, i));
    const water = new Batch();
    waterside(water, light);
    for (const batch of districts) parent.add(batch.mesh(matte));
    parent.add(water.mesh(matte), light.mesh(glow));

    const panesMaterial = glass();
    const panePlane = new THREE.PlaneGeometry();
    panes([false, false, false]).forEach(({ center, size }, i) => {
      const pane = new THREE.Mesh(panePlane, panesMaterial);
      pane.position.copy(center);
      pane.scale.set(size.x, size.y, 1);
      if (i % 2 === 1) this.sashes.push(pane);
      parent.add(pane);
    });
    const party = new Batch();
    for (let j = 0; j < 25; j++) {
      const x = (j - 12) * 0.25, y = 2.97 - 0.19 * Math.abs(Math.sin(x * Math.PI / 1.5));
      party.add(gem, j % 3 === 0 ? 0xf76474 : j % 3 === 1 ? 0xffcc69 : 0x72f7d8, x, y, -2.766, 0.091, 0.13, 0.091);
      party.stem(0x5a4245, 0.006, x, y, -2.766, x, 3, -2.766);
    }
    this.festoon = party.mesh(glow);
    parent.add(this.festoon);

    for (let x = minX; x < maxX; x += tileW) {
      for (let z = minZ; z < maxZ; z += tileD) this.patches.push({ x, z });
    }
    // Collapse fine scenery before eviction. Vertices are already in world
    // space, so the grass and flower heads can sway without per-blade objects.
    this.greens.onBeforeCompile = shader => {
      shader.uniforms.patchWind = this.wind;
      shader.uniforms.patchTime = this.clock;
      shader.vertexShader = `uniform vec2 patchWind;
        uniform float patchTime;
        ${shader.vertexShader}`.replace("#include <begin_vertex>", `
        #include <begin_vertex>
        float closeUp = 1.0 - smoothstep(4.0, 6.0, distance(cameraPosition, position));
        transformed.y = mix(-0.025, transformed.y, closeUp);
        transformed.xz += patchWind * transformed.y * (0.3 + 0.13 * sin(4.0 * patchTime + dot(position.xz, vec2(3.0, 2.0))));
      `);
    };
  }

  sync(world: NightWorld | null, eye: THREE.Vector3, t: number) {
    const conditions = world?.res.conditions;
    this.clock.value = t;
    const changed = this.world !== world;
    if (changed) {
      this.world = world;
      this.sashes.forEach((pane, i) => pane.visible = !(conditions?.windows[i] ?? true));
      this.festoon.visible = conditions?.gathering ?? false;
      this.terrain.material.color.setScalar(conditions?.rain ? 0.68 : 1);
      this.wind.value.set(conditions?.wind.x ?? 0.28, conditions?.wind.z ?? 0.18);
    }
    if (!changed && this.last.distanceToSquared(eye) < 0.16) return;
    this.last.copy(eye);
    for (const patch of this.patches) {
      const dx = Math.max(0, Math.abs(eye.x - patch.x - tileW / 2) - tileW / 2);
      const dz = Math.max(0, Math.abs(eye.z - patch.z - tileD / 2) - tileD / 2);
      const distance2 = dx * dx + dz * dz + eye.y * eye.y;
      if (patch.mesh && (changed || distance2 > 8.5 ** 2)) {
        patch.mesh.removeFromParent();
        patch.mesh.geometry.dispose();
        patch.mesh = undefined;
      }
      if (!patch.mesh && distance2 < 6.9 ** 2) {
        const seed = (conditions?.seed ?? 123) ^ (patch.x * 839) ^ (patch.z * 5743);
        patch.mesh = meadow(patch.x, patch.z, seed).mesh(this.greens);
        this.parent.add(patch.mesh);
      }
    }
  }
}
