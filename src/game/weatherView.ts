import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { indoors } from "../domain/territory.js";
import { Facets } from "./colonyView.js";
import type { NightWorld } from "./night.js";
import { jetHeight, leafCover, ROAD, SPRINKLER, WEB, type Outdoors } from "./outdoors.js";

const { PI, sin, cos } = Math;
const TAU = PI * 2;
const ink = 0x251c3b, coral = 0xff533e, butter = 0xffefac;

/** A two-tone estate car. The glasshouse sits inside the tall part of the
 * traffic hitbox. Pool the headlamps onto the road without adding scene lights. */
function traffic() {
  const car = new THREE.Group();
  const body = new THREE.InstancedMesh(new RoundedBoxGeometry(1, 1, 1, 1, 0.09),
    new THREE.MeshStandardMaterial({ roughness: 0.45 }), 32);
  const part = new THREE.Object3D();
  const paint = new THREE.Color();
  body.count = 0;
  function panel(color: number, x: number, y: number, z: number, w: number, h: number, d: number, slope = 0) {
    part.position.set(x, y, z);
    part.scale.set(w, h, d);
    part.rotation.z = slope;
    part.updateMatrix();
    body.setMatrixAt(body.count, part.matrix);
    body.setColorAt(body.count++, paint.setHex(color));
  }
  const red = 0xdb4a43, trim = 0xffe2b0, chrome = 0xa4c5d3, glass = 0x284364;
  panel(ink, 0, 0.28, 0, 3.45, 0.23, 1.46);
  panel(red, 0, 0.54, 0, ROAD.halfLength * 2, 0.55, ROAD.halfWidth * 2);
  panel(glass, -0.14, 1, 0, 1.68, 0.58, 1.43);
  panel(trim, -0.14, ROAD.roof - 0.056, 0, 1.6, 0.112, 1.46);
  panel(ink, 1.795, 0.59, 0, 0.04, 0.19, 0.81);
  for (const s of [-1, 1]) {
    panel(glass, -0.14 + s * 0.85, 1.04, 0, 0.21, 0.51, 1.4, s * 0.45);
    panel(trim, -0.14 + s * 0.83, 1.04, s * 0.7, 0.08, 0.56, 0.042, s * 0.45);
    panel(trim, -0.14 - s * 0.83, 1.04, s * 0.7, 0.08, 0.56, 0.042, -s * 0.45);
    panel(trim, -0.17, 1.03, s * 0.72, 0.075, 0.53, 0.04);
    panel(trim, 0, 0.72, s * 0.8, 3.49, 0.045, 0.024);
    panel(red, 0.6, 0.89, s * 0.79, 0.18, 0.11, 0.22);
    panel(chrome, s * 1.76, 0.38, 0, 0.16, 0.115, 1.61);
    for (const x of [-0.81, 0]) panel(chrome, x, 0.65, s * 0.8, 0.16, 0.045, 0.034);
  }
  const beams = new THREE.Mesh(new THREE.PlaneGeometry(7, 3.5), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`,
    fragmentShader: `varying vec2 vUv;
      void main() {
        // MSAA can extrapolate UVs past the beam edge. A negative base
        // in pow would send NaNs through every level of bloom.
        float along = clamp(vUv.x, 0., 1.);
        float d = abs(abs(vUv.y - .5) - .16) / (.065 + .27 * along);
        float cone = (1. - smoothstep(.0, .98, d)) * pow(1. - along, 1.6);
        gl_FragColor = vec4(1., .73, .34, cone * .77);
      }`,
  }));
  beams.rotation.x = -PI / 2;
  beams.position.set(5.1, 0.038, 0);
  car.add(body, beams);
  return car;
}

function membrane() {
  // Fan triangles from the shoulder to the finger tips and scalloped edge.
  const edge = [0, 0, 0.17, 0.31, 0.035, 0.29, 0.69, 0.02, 0.18, 0.53, -0.04, -0.015,
    0.49, -0.06, -0.17, 0.39, -0.03, -0.1, 0.27, -0.04, -0.25, 0.15, 0, -0.17, 0, 0, -0.22];
  const vertices = [], colors = [];
  const dye = new THREE.Color();
  for (let i = 0; i < edge.length - 3; i += 3) {
    vertices.push(0, 0, 0, ...edge.slice(i, i + 6));
    for (const c of [ink, 0x724877, i % 2 ? 0x461f51 : 0x361e4d]) {
      dye.setHex(c);
      colors.push(dye.r, dye.g, dye.b);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  const bat = new THREE.Group();
  const right = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  const left = right.clone();
  left.scale.x = -1;
  bat.add(left, right);
  return bat;
}

function orbWeb() {
  const silk = [];
  for (let i = 0; i < 16; i++) {
    const a = i * TAU / 16, b = (i + 1) * TAU / 16;
    const y = WEB.ry * sin(a), z = WEB.rz * cos(a);
    silk.push(0, 0, 0, 0, y, z);
    for (let r = 1; r <= 8; r++) {
      const f = r * 0.125;
      silk.push(0, f * y, f * z, 0, f * WEB.ry * sin(b), f * WEB.rz * cos(b));
    }
  }
  // Anchor the orb to the two gateposts, not to empty air.
  for (const s of [-1, 1]) for (const u of [-1, 1]) {
    silk.push(0, s * WEB.ry * Math.SQRT1_2, u * WEB.rz * Math.SQRT1_2, 0, s * 0.53, u * 0.72);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(silk, 3));
  return new THREE.LineSegments(geo, new THREE.LineBasicMaterial({
    color: 0xc1e6ff, transparent: true, opacity: 0.61, depthWrite: false,
  }));
}

/** Permanent batches, not one object per drop, leg or wing. No GPU allocations
 * on Night changes. Gameplay clocks own trajectories; wall time only drives idle detail. */
export class WeatherView {
  private readonly parts = new Facets(240);
  private readonly bat = membrane();
  private readonly car = traffic();
  private readonly web = orbWeb();
  private readonly streaks = new THREE.BufferAttribute(new Float32Array(6 * 640), 3);
  private readonly drizzle = new THREE.LineSegments(new THREE.BufferGeometry(),
    new THREE.LineBasicMaterial({ transparent: true, depthWrite: false }));
  private readonly drop = new THREE.Vector3();

  constructor(parent: THREE.Group) {
    this.parts.frustumCulled = false;
    this.parts.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.streaks.setUsage(THREE.DynamicDrawUsage);
    this.drizzle.geometry.setAttribute("position", this.streaks);
    this.drizzle.frustumCulled = false;
    parent.add(this.parts, this.bat, this.car, this.web, this.drizzle);
  }

  sync(world: NightWorld | null, eye: THREE.Vector3, t: number): void {
    const o = world?.res.outdoors;
    const b = this.parts;
    b.count = 0;
    this.bat.visible = this.car.visible = this.web.visible = false;
    if (o) {
      if (o.pond.visible) this.dragonfly(o.pond, t);
      if (o.pool.visible) this.dragonfly(o.pool, t);
      if (o.bat.visible) this.wings(o.bat, t);
      if (o.webX !== null && Math.abs(eye.x - o.webX) < 10 && Math.abs(eye.z - WEB.z) < 10) {
        this.silk(o.webX, o.stuck, eye, t);
      }
      if (Math.abs(eye.x - SPRINKLER.x) < 11 && Math.abs(eye.z - SPRINKLER.z) < 10) this.jet(o, t);
      if (Math.abs(eye.x - o.carX) < 24) this.wheels(o);
    }
    b.visible = b.count !== 0;
    if (b.visible) {
      b.instanceMatrix.needsUpdate = true;
      b.instanceColor!.needsUpdate = true;
    }
    this.air(world, eye, t);
  }

  private dragonfly(f: Outdoors["pond"], t: number): void {
    const b = this.parts;
    b.pose.position.copy(f);
    b.pose.rotation.set(-0.06, f.yaw, f.bank, "YXZ");
    b.pose.updateMatrix();
    b.oval(0, 0, 0, 0.048, 0.052, 0.093, 0x14668d);
    b.oval(0, 0, 0.084, 0.069, 0.045, 0.042, ink);
    for (let i = 0; i < 8; i++) {
      const r = 0.023 - 0.0015 * i;
      b.oval(0, 0.006 * i, -0.085 - 0.036 * i, r, r, 0.024, i % 2 ? 0x2086ba : 0x8dffeb);
    }
    for (let s = -1; s <= 1; s += 2) {
      b.oval(s * 0.043, 0.017, 0.105, 0.038, 0.042, 0.034, f.threatening ? coral : 0xffc144);
      b.oval(s * 0.047, 0.027, 0.133, 0.019, 0.024, 0.012, ink);
      b.oval(s * 0.051, 0.038, 0.141, 0.007, 0.008, 0.006, 0xffffff);
      for (let j = -1; j <= 1; j += 2) {
        const flap = 0.22 + sin(t * 71 + j) * 0.46;
        const x = s * cos(flap), y = sin(flap);
        b.oval(x * 0.158, 0.027 + y * 0.158, j * 0.068, 0.171, 0.008, 0.042,
          j > 0 ? 0xb1f9ff : 0x71c1d9, 0, -s * j * 0.23, s * flap);
        b.oval(x * 0.28, 0.028 + y * 0.28, j * 0.098, 0.025, 0.01, 0.014,
          f.threatening ? coral : ink, 0, 0, s * flap);
        b.oval(s * 0.036, -0.047, j * 0.037, 0.005, 0.039, 0.005, ink, j * 0.39, 0, s * 0.42);
      }
    }
  }

  private wings(f: Outdoors["bat"], t: number): void {
    const b = this.parts;
    const bat = this.bat;
    bat.visible = true;
    bat.position.copy(f);
    bat.rotation.set(f.threatening ? 0.27 : 0, f.yaw, f.bank, "YXZ");
    const beat = 0.75 * sin(t * 18);
    bat.children[0]!.rotation.z = -beat;
    bat.children[1]!.rotation.z = beat;
    bat.updateMatrix();
    b.pose.matrix.copy(bat.matrix);
    b.oval(0, 0, -0.053, 0.108, 0.098, 0.215, 0x321e42);
    b.oval(0, -0.065, -0.03, 0.074, 0.049, 0.133, 0x874665);
    b.oval(0, 0, 0.13, 0.125, 0.115, 0.114, ink);
    for (let s = -1; s <= 1; s += 2) {
      b.oval(s * 0.087, 0.105, 0.14, 0.05, 0.111, 0.038, ink, 0, 0, -s * 0.3);
      b.oval(s * 0.087, 0.114, 0.167, 0.028, 0.068, 0.018, 0xb55b6c, 0, 0, -s * 0.3);
      b.oval(s * 0.054, 0.01, 0.228, 0.028, 0.023, 0.018, f.threatening ? coral : butter);
      b.oval(s * 0.03, -0.061, 0.223, 0.008, 0.029, 0.009, butter);
    }
  }

  private silk(x: number, stuck: number, eye: THREE.Vector3, t: number): void {
    const b = this.parts;
    this.web.visible = true;
    this.web.position.set(x, WEB.y, WEB.z);
    this.web.material.color.setHex(stuck ? coral : 0xc1e6ff);
    this.web.material.opacity = stuck ? 0.89 : 0.61;
    b.pose.matrix.makeTranslation(x, WEB.y, WEB.z);
    for (let i = 0; i < 24; i++) {
      const a = i * TAU / 16, r = 1 - (i % 5) * 0.125;
      const d = 0.007 + 0.003 * sin(i + t * 3);
      b.oval(0, r * WEB.ry * sin(a), r * WEB.rz * cos(a), d, d * 1.15, d, 0xc9f5ff);
    }
    // The spider reaches the point of contact as the escape interval closes.
    const f = Math.min(1, stuck / WEB.catchTime);
    const y = WEB.y + 0.38 + f * (eye.y - WEB.y - 0.38);
    const z = WEB.z + 0.18 + f * (eye.z - WEB.z - 0.18);
    b.pose.position.set(x, y, z);
    b.pose.rotation.set(0, eye.x < x ? -PI / 2 : PI / 2, 0);
    b.pose.updateMatrix();
    b.oval(0, 0.036, 0, 0.053, 0.075, 0.048, ink);
    b.oval(0, 0.038, 0.042, 0.021, 0.036, 0.008, coral);
    b.oval(0, -0.041, 0, 0.044, 0.044, 0.037, 0x392440);
    for (let s = -1; s <= 1; s += 2) {
      b.oval(s * 0.017, -0.053, 0.033, 0.01, 0.01, 0.009, butter);
      for (let j = 0; j < 4; j++) {
        const reach = (j - 1.5) * 0.062 + 0.009 * sin(j + t * (stuck ? 25 : 4));
        b.oval(s * 0.063, reach * 0.54, 0, 0.065, 0.006, 0.006, ink, 0, 0, s * reach * 6.5);
        b.oval(s * 0.121, reach - 0.023, 0, 0.007, 0.046, 0.006, ink, 0, 0, s * 0.37);
      }
    }
  }

  private jet(o: Outdoors, t: number): void {
    const b = this.parts;
    b.pose.position.set(SPRINKLER.x, SPRINKLER.y, SPRINKLER.z);
    b.pose.rotation.set(0, o.jetAngle, 0);
    b.pose.updateMatrix();
    b.oval(0, -0.203, 0, 0.19, 0.054, 0.19, 0x197467);
    b.oval(0, -0.1, 0, 0.053, 0.131, 0.053, ink);
    b.oval(0, -0.05, 0, 0.071, 0.039, 0.071, o.jetIn <= 1 && sin(t * 19) > 0 ? coral : 0xffaf49);
    b.oval(0, 0, 0, 0.128, 0.043, 0.045, 0x75c7b5);
    if (o.jetIn > 0) return;
    for (let i = 0; i < 56; i++) {
      const f = (i * 0.618 + o.time * 1.87) % 1;
      const spread = sin(i * 17);
      const h = jetHeight(f) - SPRINKLER.y + 0.13 * sin(i * 7) * sin(PI * f);
      const slope = Math.atan((5 - SPRINKLER.y - 10 * f) / SPRINKLER.reach);
      b.oval(-SPRINKLER.reach * f, h, spread * f * 0.35, 0.069, 0.012, 0.011,
        i % 3 ? 0x8cdcff : 0xe8faff, 0, spread * 0.13, -slope);
    }
  }

  private wheels(o: Outdoors): void {
    const b = this.parts;
    this.car.visible = true;
    this.car.position.set(o.carX, 0, ROAD.z);
    b.pose.matrix.makeTranslation(o.carX, 0, ROAD.z);
    for (let s = -1; s <= 1; s += 2) {
      b.oval(ROAD.halfLength, 0.61, s * 0.563, 0.049, 0.106, 0.173, 0xfff5b8);
      b.oval(-ROAD.halfLength, 0.61, s * 0.563, 0.049, 0.102, 0.18, 0xff2743);
      for (let j = -1; j <= 1; j += 2) {
        b.oval(1.12 * j, 0.314, s * 0.743, 0.327, 0.327, 0.163, ink);
        b.oval(1.12 * j, 0.314, s * 0.88, 0.193, 0.193, 0.045, 0x9bbfcb);
        b.oval(1.12 * j, 0.314, s * 0.923, 0.142, 0.048, 0.012, 0xffe8c2, 0, 0, -o.carX / 0.32);
      }
    }
  }

  /** Wrap a world-space volume around the eye. Motion is independent of camera
   * turns, and exposed raindrops outside remain visible from under cover. */
  private air(world: NightWorld | null, eye: THREE.Vector3, t: number): void {
    const o = world?.res.outdoors;
    const rain = o?.shower ?? 0;
    const time = o && !world?.res.life ? o.time : t * 0.4;
    const wx = world?.res.conditions.wind.x ?? 0.31, wz = world?.res.conditions.wind.z ?? -0.1;
    const streakX = (o?.air.x ?? wx) * (rain ? 0.033 : 0.11);
    const streakZ = (o?.air.z ?? wz) * (rain ? 0.033 : 0.11);
    const p = this.drop;
    const n = rain ? Math.round(640 * rain) : 72;
    let count = 0;
    for (let i = 0; i < n; i++) {
      const x = 37.27 * i + time * wx, z = 18.17 * i + time * wz;
      p.x = x - 12 * Math.floor((x - eye.x + 6) / 12);
      p.z = z - 12 * Math.floor((z - eye.z + 6) / 12);
      const h = i * 0.618034 - time * (rain ? 1.14 : 0.014);
      p.y = 7 * (h - Math.floor(h));
      if (indoors(p) || (rain && leafCover(p.x, p.y, p.z))) continue;
      this.streaks.setXYZ(count++, p.x, p.y, p.z);
      this.streaks.setXYZ(count++, p.x - streakX, p.y + (rain ? 0.26 : 0.008), p.z - streakZ);
    }
    this.streaks.needsUpdate = true;
    this.drizzle.geometry.setDrawRange(0, count);
    this.drizzle.material.color.setHex(rain ? 0xb7e1ff : 0xffe4a4);
    this.drizzle.material.opacity = rain ? 0.35 : 0.57;
  }
}
