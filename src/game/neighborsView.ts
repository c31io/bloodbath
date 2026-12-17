import * as THREE from "three";
import { SWAT_DELAY } from "../domain/suspicion.js";
import { HeatBody } from "./effects.js";
import type { NightWorld } from "./night.js";
import type { Roamer } from "./roamers.js";

const { sin, cos, PI } = Math;
const sides = [-1, 1];
const ink = 0x231d36, cream = 0xfff0cf, brass = 0xffbb46, rose = 0xe65c57;
const shapes = {
  puff: new THREE.IcosahedronGeometry(1, 1),
  cut: new THREE.IcosahedronGeometry(1, 0),
  column: new THREE.CylinderGeometry(1, 1, 2, 10).toNonIndexed(),
  taper: new THREE.CylinderGeometry(0.73, 1, 2, 10).toNonIndexed(),
  point: new THREE.ConeGeometry(1, 2, 6).toNonIndexed(),
  block: new THREE.BoxGeometry(2, 2, 2).toNonIndexed(),
  ring: new THREE.TorusGeometry(1, 0.115, 5, 16).toNonIndexed(),
};

/** Bake the coloured facets directly into one rigid-skinned draw per Host.
 * All measurements are in the same grounded bind pose as the landing hulls. */
class Sculpt {
  private vertices: number[] = [];
  private colors: number[] = [];
  private joints: number[] = [];
  private bones: THREE.Bone[] = [];
  private matrix = new THREE.Matrix4();
  private rotation = new THREE.Euler();
  private tint = new THREE.Color();
  private point = new THREE.Vector3();

  joint(x: number, y: number, z: number, parent?: THREE.Bone): THREE.Bone {
    const bone = new THREE.Bone();
    bone.position.set(x, y, z);
    parent?.add(bone);
    this.bones.push(bone);
    return bone;
  }

  part(shape: keyof typeof shapes, color: number, x: number, y: number, z: number,
    rx: number, ry: number, rz: number, pitch = 0, yaw = 0, roll = 0): void {
    const src = shapes[shape].getAttribute("position");
    this.tint.setHex(color);
    this.matrix.makeRotationFromEuler(this.rotation.set(pitch, yaw, roll, "YXZ"))
      .scale(this.point.set(rx, ry, rz)).setPosition(x, y, z);
    for (let i = 0; i < src.count; i++) {
      this.point.fromBufferAttribute(src, i).applyMatrix4(this.matrix);
      this.vertices.push(this.point.x, this.point.y, this.point.z);
      this.colors.push(this.tint.r, this.tint.g, this.tint.b);
      this.joints.push(this.bones.length - 1, 0, 0, 0);
    }
  }

  finish(): THREE.SkinnedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(this.vertices, 3));
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(this.colors, 3));
    geometry.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(this.joints, 4));
    const weights = new Float32Array(this.joints.length);
    for (let i = 0; i < weights.length; i += 4) weights[i] = 1;
    geometry.setAttribute("skinWeight", new THREE.BufferAttribute(weights, 4));
    geometry.computeVertexNormals();
    const body = new THREE.SkinnedMesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86 }));
    for (const bone of this.bones) if (!bone.parent) body.add(bone);
    body.bind(new THREE.Skeleton(this.bones));
    return body;
  }
}

type Rig = {
  torso: THREE.Bone;
  head: THREE.Bone;
  arms: THREE.Bone[];
  legs: THREE.Bone[];
} & ({ elbows: THREE.Bone[] } | { tail: THREE.Bone });

type Neighbor = Exclude<Roamer["role"], "dog">;
// Skin, hair, jacket, piping, trousers. Silhouettes identify the same
// neighbors across Nights, even when their warm outlines are switched off.
const outfits: Record<Neighbor, [number, number, number, number, number]> = {
  walker:  [0xc87d59, 0x39273b, 0xf46b48, 0x80e4de, 0x333e68],
  cottage: [0x945741, 0xc3bed1, 0x519d89, 0xffd491, 0x464266],
  porch:   [0xe7a373, 0x854034, 0x4778a5, 0xffb742, 0x313f54],
  singer:  [0x824939, 0x352542, 0x8061bc, 0xffc259, 0x392b53],
  dancer:  [0xf1b385, 0x723d32, 0xffad47, 0xee575d, 0x463269],
  guest:   [0xb36c51, 0x281e30, 0x22868b, 0xff9172, 0xb69871],
};

function person(b: Sculpt, role: Neighbor) {
  const [skin, hair, coat, trim, pants] = outfits[role];
  const track = role === "walker", knit = role === "porch" || role === "guest";
  const torso = b.joint(0, 0.82, 0);
  b.part("puff", pants, 0, 0.83, 0, 0.187, 0.118, 0.132);
  b.part("taper", coat, 0, 1.085, 0, 0.209, 0.249, 0.148, PI);
  b.part("puff", coat, 0, 1.29, 0, 0.235, 0.092, 0.151);
  b.part("column", trim, 0, 0.868, 0, 0.168, 0.021, 0.119);
  b.part("column", skin, 0, 1.385, 0, 0.08, 0.076, 0.075);
  b.part("puff", trim, 0, 1.342, 0, 0.133, 0.048, 0.12);
  if (track || role === "dancer") {
    // Chevron windbreaker, zip pull and a rolled hood.
    b.part("puff", trim, 0, 1.319, -0.086, 0.18, 0.069, 0.084);
    for (const s of sides) b.part("block", cream, s * 0.088, 1.168, 0.119, 0.101, 0.019, 0.009, 0, s * 0.34, s * 0.39);
    b.part("block", pants, 0, 1.11, 0.136, 0.005, 0.225, 0.006, 0.061);
    b.part("block", brass, 0, 1.277, 0.153, 0.009, 0.022, 0.006);
  } else {
    for (let i = 0; i < 4; i++) b.part("cut", brass, 0, 1.259 - i * 0.092, 0.143 - i * 0.006, 0.012, 0.012, 0.008);
    b.part("block", trim, 0.088, 1.183, 0.126, 0.042, 0.006, 0.009, 0, 0.35);
  }
  const head = b.joint(0, 1.411, 0);
  b.part("puff", skin, 0, 1.531, 0.014, 0.153, 0.16, 0.143);
  b.part("puff", hair, 0, 1.573, -0.039, 0.17, 0.157, 0.13);
  b.part("puff", hair, -0.028, 1.638, 0.057, 0.14, 0.072, 0.084, 0.15, 0, 0.14);
  b.part("cut", skin, 0, 1.511, 0.153, 0.026, 0.023, 0.027);
  b.part("puff", 0x662f3c, 0, 1.467, 0.141, 0.031, role === "singer" ? 0.018 : 0.005, 0.008);
  const specs = role === "cottage" || role === "guest";
  if (specs) b.part("block", brass, 0, 1.535, 0.169, 0.016, 0.003, 0.003);
  for (const s of sides) {
    b.part("puff", skin, s * 0.143, 1.505, 0.002, 0.031, 0.041, 0.028);
    b.part("puff", ink, s * 0.059, 1.537, 0.144, 0.013, 0.019, 0.009);
    b.part("cut", cream, s * 0.059 - 0.003, 1.544, 0.152, 0.004, 0.004, 0.003);
    b.part("puff", hair, s * 0.063, 1.573, 0.137, 0.031, 0.009, 0.008, 0, s * 0.4, -s * 0.12);
    if (specs) b.part("ring", brass, s * 0.061, 1.534, 0.159, 0.046, 0.043, 0.048, 0, s * 0.19);
    if (role === "porch") b.part("puff", hair, s * 0.034, 1.481, 0.147, 0.043, 0.019, 0.019, 0, 0, -s * 0.32);
    if (role === "singer" || role === "cottage") b.part("ring", brass, s * 0.156, 1.445, 0.02, 0.027, 0.036, 0.036);
    if (track) {
      b.part("column", pants, s * 0.157, 1.519, 0.002, 0.058, 0.02, 0.058, 0, 0, PI / 2);
      b.part("column", trim, s * 0.18, 1.519, 0.002, 0.042, 0.007, 0.042, 0, 0, PI / 2);
    }
  }
  if (track) {
    b.part("puff", coat, 0, 1.625, -0.013, 0.177, 0.115, 0.159);
    b.part("puff", coat, 0, 1.603, 0.126, 0.155, 0.018, 0.098, 0.05);
    b.part("puff", cream, 0, 1.66, 0.136, 0.03, 0.025, 0.009, 0.39);
  } else if (knit) {
    b.part("puff", trim, 0, 1.626, -0.012, 0.173, 0.126, 0.157);
    b.part("column", trim, 0, 1.615, -0.002, 0.176, 0.028, 0.16);
    b.part("column", cream, 0, 1.61, -0.002, 0.178, 0.006, 0.162);
  } else {
    for (let i = 0; i < 7; i++) {
      const a = i * PI / 3.5;
      b.part("puff", hair, 0.111 * cos(a), 1.636 + 0.019 * sin(3 * a), 0.088 * sin(a), 0.078, 0.083, 0.068);
    }
    if (role === "singer") b.part("puff", hair, 0, 1.681, -0.107, 0.121, 0.106, 0.111);
  }
  const arms: THREE.Bone[] = [], elbows: THREE.Bone[] = [], legs: THREE.Bone[] = [];
  for (const s of sides) {
    const arm = b.joint(s * 0.225, 1.29, 0);
    arms.push(arm);
    b.part("puff", coat, s * 0.225, 1.262, 0, 0.082, 0.091, 0.089);
    b.part("taper", coat, s * 0.231, 1.159, 0, 0.078, 0.121, 0.086, PI);
    b.part("column", trim, s * 0.231, 1.097, 0, 0.069, 0.021, 0.075);
    elbows.push(b.joint(s * 0.006, -0.24, 0, arm));
    b.part("puff", skin, s * 0.231, 0.938, 0, 0.057, 0.153, 0.062);
    b.part("puff", skin, s * 0.231, 0.77, 0.009, 0.055, 0.079, 0.052);
    b.part("puff", skin, s * 0.222, 0.785, 0.052, 0.024, 0.04, 0.024);
    if (s === 1) {
      b.part("column", pants, 0.231, 0.841, 0, 0.056, 0.017, 0.056);
      b.part("column", trim, 0.284, 0.841, 0, 0.024, 0.009, 0.024, 0, 0, PI / 2);
    }
    const x = s * 0.098;
    legs.push(b.joint(x, 0.826, 0));
    b.part("taper", pants, x, 0.598, 0, 0.096, 0.226, 0.114, PI);
    b.part("taper", track ? skin : pants, x, 0.269, -0.004, 0.071, 0.167, 0.085, PI);
    b.part("column", cream, x, 0.152, -0.004, 0.065, 0.051, 0.07);
    b.part("column", trim, x, 0.184, -0.004, 0.067, 0.008, 0.072);
    b.part("puff", coat, x, 0.081, 0.04, 0.097, 0.069, 0.153, 0.15);
    b.part("column", cream, x, 0.031, 0.038, 0.095, 0.022, 0.15);
  }
  return { torso, head, arms, elbows, legs };
}

function corgi(b: Sculpt) {
  const tan = 0xe49240, cocoa = 0x793a29;
  const torso = b.joint(0, 0.335, 0);
  b.part("puff", tan, 0, 0.329, -0.019, 0.148, 0.157, 0.304);
  b.part("puff", cocoa, 0, 0.38, -0.067, 0.144, 0.114, 0.224);
  b.part("puff", cream, 0, 0.341, 0.168, 0.151, 0.177, 0.133, 0.34);
  b.part("column", rose, 0, 0.415, 0.19, 0.153, 0.037, 0.149, 0.72);
  b.part("point", rose, 0, 0.291, 0.292, 0.101, 0.081, 0.024, PI);
  b.part("puff", brass, 0, 0.298, 0.318, 0.036, 0.036, 0.012);
  const head = b.joint(0, 0.45, 0.229);
  b.part("puff", tan, 0, 0.49, 0.289, 0.162, 0.147, 0.148);
  b.part("puff", cream, 0, 0.538, 0.423, 0.029, 0.099, 0.018, -0.43);
  for (const s of sides) {
    b.part("point", tan, s * 0.102, 0.641, 0.255, 0.079, 0.104, 0.06, -0.18, 0, -s * 0.31);
    b.part("point", 0xb7574d, s * 0.105, 0.644, 0.284, 0.05, 0.062, 0.035, -0.18, 0, -s * 0.31);
    b.part("puff", ink, s * 0.073, 0.516, 0.416, 0.019, 0.022, 0.016);
    b.part("cut", 0xffffff, s * 0.073 - 0.005, 0.522, 0.431, 0.006, 0.006, 0.004);
    b.part("puff", cream, s * 0.077, 0.565, 0.397, 0.023, 0.011, 0.014, 0, 0, -s * 0.25);
    b.part("puff", cream, s * 0.057, 0.449, 0.382, 0.084, 0.067, 0.069);
  }
  b.part("puff", ink, 0, 0.41, 0.448, 0.067, 0.034, 0.05);
  b.part("puff", 0xff7383, 0, 0.397, 0.476, 0.036, 0.046, 0.022, -0.44);
  b.part("puff", cream, 0, 0.451, 0.444, 0.083, 0.051, 0.072);
  b.part("puff", ink, 0, 0.474, 0.504, 0.042, 0.029, 0.024);
  const tail = b.joint(0, 0.347, -0.235);
  b.part("puff", tan, 0, 0.422, -0.325, 0.056, 0.115, 0.058, -0.58);
  b.part("puff", cream, 0, 0.533, -0.341, 0.062, 0.052, 0.086, 0.44);
  const arms: THREE.Bone[] = [], legs: THREE.Bone[] = [];
  for (const s of sides) for (const z of [-0.17, 0.177]) {
    const x = s * 0.088;
    (z > 0 ? arms : legs).push(b.joint(x, 0.288, z));
    b.part("puff", tan, x, 0.217, z, 0.065, 0.147, 0.08);
    b.part("taper", cream, x, 0.092, z, 0.055, 0.057, 0.054, PI);
    b.part("puff", cream, x, 0.045, z + 0.022, 0.062, 0.044, 0.084);
  }
  return { torso, head, arms, legs, tail };
}

const shadow = new THREE.CircleGeometry(1, 16).rotateX(-PI / 2);
const shade = new THREE.MeshBasicMaterial({ color: 0x141027, transparent: true, opacity: 0.32, depthWrite: false });

class Figure {
  readonly root = new THREE.Group();
  private footfall = new THREE.Mesh(shadow, shade);
  private rig: Rig;
  private material: THREE.MeshStandardMaterial;
  private thermal: HeatBody;

  constructor(role: Roamer["role"]) {
    const b = new Sculpt();
    this.rig = role === "dog" ? corgi(b) : person(b, role);
    const mesh = b.finish();
    this.material = mesh.material;
    this.thermal = new HeatBody(mesh);
    this.footfall.position.y = 0.008;
    this.footfall.scale.set(role === "dog" ? 0.21 : 0.33, 1, role === "dog" ? 0.39 : 0.226);
    this.root.add(mesh, this.footfall);
  }

  sync(r: Roamer, eye: THREE.Vector3, t: number, vision: boolean, heat: boolean): void {
    const dx = eye.x - r.pos.x, dy = eye.y - r.pos.y, dz = eye.z - r.pos.z;
    const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const warmth = heat ? Math.max(0, 1 - distance / 3.2) * (0.88 + 0.12 * sin(t * 2.4)) : 0;
    this.root.visible = vision || warmth > 0;
    if (!this.root.visible) return;
    this.root.position.set(r.pos.x, 0, r.pos.z);
    this.root.rotation.y = r.yaw;
    this.footfall.visible = vision;
    this.thermal.update(warmth, vision, null);
    const { state } = r.host;
    const phase = state.swatIn === null ? 0 : 1 - state.swatIn / SWAT_DELAY;
    const windup = THREE.MathUtils.smoothstep(phase, 0, 0.59);
    const strike = THREE.MathUtils.smoothstep(phase, 0.68, 0.97);
    const alert = state.suspicion * 0.01;
    const pulse = windup * (0.6 + 0.35 * sin(phase * 19) + strike);
    this.material.emissive.setRGB(0.36 * pulse, 0.026 * pulse, 0.015 * pulse);
    const { torso, head, arms, legs } = this.rig;
    const wave = sin(t * 2.3 + r.id);
    const dance = r.role === "dancer" || r.role === "singer" ? sin(t * 4.1 + r.id) : 0;
    torso.scale.y = 1 + 0.009 * wave;
    torso.rotation.z = 0.04 * dance;
    head.rotation.set(0.045 * wave + alert * 0.13, 0.14 * sin(t * 0.93 + r.id), 0.055 * dance);
    if ("tail" in this.rig) {
      this.rig.tail.rotation.z = sin(t * 9.8) * (0.34 + alert * 0.35);
      head.rotation.z += 0.09 * wave + 0.46 * windup * sin(phase * 23);
      head.rotation.x -= 0.23 * windup - strike * 0.43;
    }
    // Draw back the far hand, then sweep across the chest. Keep the near
    // side clear of the eye while the player is still able to launch away.
    const far = dx * cos(r.yaw) - dz * sin(r.yaw) > 0 ? 0 : 1;
    for (let i = 0; i < 2; i++) {
      const side = sides[i]!;
      const step = r.stride * side;
      const lift = i === far ? windup : 0;
      if ("elbows" in this.rig) {
        legs[i]!.rotation.x = 0.122 * step;
        arms[i]!.rotation.set(-0.133 * step - 0.74 * lift - 0.075 * dance,
          -side * 1.24 * strike * lift, side * (0.055 + 0.66 * lift * (1 - strike)));
        this.rig.elbows[i]!.rotation.x = -0.085 - 1.58 * lift - 0.08 * alert - 0.08 * dance;
      } else {
        legs[i]!.rotation.x = 0.21 * step;
        arms[i]!.rotation.x = -0.21 * step - 0.93 * lift * (1 - strike);
      }
    }
  }
}

/** A small persistent cast. No geometry, materials or animation state are
 * allocated per Night; a gathering only changes which actors take the stage. */
export class NeighborsView {
  private figures = new Map<Roamer["role"], Figure>();
  private cast: Roamer[] | null = null;

  constructor(private parent: THREE.Group) {}

  sync(world: NightWorld | null, eye: THREE.Vector3, t: number, vision: boolean, heat: boolean): void {
    const cast = world?.res.roamers ?? null;
    if (cast !== this.cast) {
      this.cast = cast;
      for (const fig of this.figures.values()) fig.root.visible = false;
      if (!cast) return;
      for (const { role } of cast) {
        if (this.figures.has(role)) continue;
        const fig = new Figure(role);
        this.figures.set(role, fig);
        this.parent.add(fig.root);
      }
    }
    if (cast) for (const r of cast) this.figures.get(r.role)!.sync(r, eye, t, vision, heat);
  }
}
