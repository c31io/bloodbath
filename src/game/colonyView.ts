import * as THREE from "three";
import { hasMutation } from "../domain/dynasty.js";
import { SWAT_DELAY } from "../domain/suspicion.js";
import { EGG_SPOTS } from "./bedroom.js";
import type { Water } from "./effects.js";
import { posOf, type NightWorld } from "./night.js";
import type { Member } from "./swarm.js";

const { cos, sin, PI } = Math;
const TAU = 2 * PI;
const shell = 0x72649c;
const ink = 0x30264d;
const bands = { plain: 0xa7cfff, striped: 0xe8f6ec, ember: 0xffab60, royal: 0xd69cff };

/** Body parts share one draw, including the wrigglers on the water. Bake a
 * soft highlight into the facets so the tiny silhouettes read in the dark. */
export class Facets extends THREE.InstancedMesh<THREE.SphereGeometry, THREE.MeshBasicMaterial> {
  private tint = new THREE.Color();
  private part = new THREE.Object3D();
  readonly pose = new THREE.Object3D();

  constructor(capacity: number) {
    super(new THREE.SphereGeometry(1, 8, 6), new THREE.MeshBasicMaterial({ vertexColors: true }), capacity);
    const normal = this.geometry.getAttribute("normal");
    const light = new THREE.BufferAttribute(new Float32Array(3 * normal.count), 3);
    for (let i = 0; i < normal.count; i++) {
      const v = 0.68 + normal.getY(i) * 0.34 - normal.getX(i) * 0.1;
      light.setXYZ(i, v, v, v);
    }
    this.geometry.setAttribute("color", light);
    this.count = 0;
  }

  oval(x: number, y: number, z: number, rx: number, ry: number, rz: number, tint: number,
    pitch = 0, yaw = 0, roll = 0): void {
    const part = this.part;
    part.position.set(x, y, z);
    part.rotation.set(pitch, yaw, roll, "YXZ");
    part.scale.set(rx, ry, rz);
    part.updateMatrix();
    this.setMatrixAt(this.count, part.matrix.premultiply(this.pose.matrix));
    this.setColorAt(this.count++, this.tint.setHex(tint));
  }
}

export class ColonyView {
  readonly bodies: Facets;

  constructor(memberCount: number, private nurseries: Water[], private size: number) {
    // Members can die during a Night, but the next Brood joins at dusk.
    const b = this.bodies = new Facets(40 * memberCount + 30 * nurseries.length);
    b.frustumCulled = false;
    b.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  }

  sync(world: NightWorld, t: number): void {
    const b = this.bodies;
    const { swarm, colony } = world.res;
    b.count = 0;
    const eye = posOf(world, swarm.player);
    for (const m of swarm.members) {
      const r2 = (eye.x - m.pos.x) ** 2 + (eye.y - m.pos.y) ** 2 + (eye.z - m.pos.z) ** 2;
      if (r2 > 0.12 ** 2 && r2 < 18 ** 2) this.adult(world, m, t, r2);
    }
    // A shared resonance wave connects the pair only once they meet.
    if (swarm.pair?.male.state === "courting") {
      const a = swarm.pair.male.pos, c = swarm.pair.female.pos;
      b.pose.matrix.identity();
      for (let i = 1; i < 8; i++) {
        const f = i / 8;
        const beat = sin(2 * TAU * f - t * 8);
        const r = 0.008 + 0.003 * beat;
        b.oval(a.x + f * (c.x - a.x), a.y + f * (c.y - a.y) + 0.04 + 0.035 * beat,
          a.z + f * (c.z - a.z), r, r, r, 0xff99cd);
      }
    }
    for (const water of this.nurseries) {
      if ((eye.x - water.pos.x) ** 2 + (eye.z - water.pos.z) ** 2 > 10 ** 2) continue;
      const age = colony.night - colony.dynasty.occupied[water.spot.habitat]!;
      this.larvae(water, t, Math.min(1, 0.62 + age * 0.12));
    }
    b.visible = b.count > 0;
    if (b.visible) {
      b.instanceMatrix.needsUpdate = true;
      b.instanceColor!.needsUpdate = true;
    }
  }

  private adult(world: NightWorld, m: Member, t: number, r2: number): void {
    const { pos, vel, state, card, phase } = m;
    const b = this.bodies;
    const feeding = state === "feeding";
    const pair = state === "courting";
    const down = state === "swatted";
    const landed = feeding || state === "resting";
    const wave = sin(t * 7 + phase);
    const yaw = landed ? phase : Math.atan2(vel.x, vel.z);
    const pitch = feeding ? 0.25 + 0.04 * wave : landed ? 0 : -0.38 * Math.tanh(vel.y);
    b.pose.position.copy(pos);
    b.pose.rotation.set(pitch, yaw, down ? PI + wave * 0.5 : pair ? 0.36 * wave : 0, "YXZ");
    b.pose.scale.setScalar(this.size * (landed ? 1 : 1.08 + 0.6 * Math.min(1, r2 / 36)));
    b.pose.updateMatrix();
    const wing = pair ? 0xffbde5 : card.sex === "female" ? 0xd9cfff : 0x89f5fd;
    if (r2 > 49) {
      // Preserve the band colour and wing flashes when the legs are subpixel.
      b.oval(0, 0.2, 0, 0.24, 0.24, 0.48, ink);
      b.oval(0, 0.26, -0.34, 0.19, 0.19, 0.21, bands[card.rarity]);
      const flap = landed ? 0 : 0.48 + 0.5 * sin(t * 76 + phase);
      for (let s = -1; s <= 1; s += 2) {
        b.oval(s * 0.42, 0.37 + flap * 0.3, -0.13, 0.42, 0.095, 0.16, wing, 0, s * 0.3, s * flap);
      }
      return;
    }

    // Indigo thorax, clubbed antennae and long proboscis, like the hero GLB.
    b.oval(0, 0.19, 0, 0.17, 0.15, 0.21, shell);
    b.oval(0, 0.22, 0.22, 0.22, 0.21, 0.2, shell);
    b.oval(0, 0, 0.52, 0.018, 0.018, 0.27, ink, 0.56);
    const belly = feeding ? 0.2 + 0.022 * wave : 0.145;
    b.oval(0, 0.31, -0.35, belly, belly, 0.34, feeding ? 0xff3961 : ink, 0.47);
    for (let j = -1; j <= 1; j++) {
      b.oval(0, 0.31 + j * 0.05, -0.35 - j * 0.1, belly + 0.012, belly + 0.012, 0.028,
        pair ? 0xff9cde : bands[card.rarity], 0.47);
    }
    const length = hasMutation(card, "wings") ? 0.48 : 0.36;
    const flap = landed ? 0.09 : down ? -0.5 : 0.47 + 0.5 * sin(t * 76 + phase);
    const sweep = landed ? 0.98 : 0.3;
    for (let s = -1; s <= 1; s += 2) {
      b.oval(0.085 * s, 0.25, 0.38, 0.092, 0.097, 0.077, 0xf2fcff);
      b.oval(0.09 * s, 0.26, 0.434, 0.049, 0.058, 0.041, ink);
      b.oval(0.12 * s, 0.46, 0.18, 0.015, 0.16, 0.015, ink, 0, 0, -s * 0.42);
      b.oval(0.18 * s, 0.6, 0.18, 0.032, 0.032, 0.032, bands[card.rarity]);
      for (let leg = -1; leg <= 1; leg++) {
        b.oval(0.236 * s, 0.056, leg * 0.15, 0.19, 0.022, 0.022, ink, 0, -s * leg * 0.51, -s * 0.69);
      }
      b.oval(s * (0.07 + length * cos(flap) * cos(sweep)), 0.31 + length * sin(flap),
        -length * sin(sweep) * cos(flap), length, 0.043, 0.113, wing, 0, s * sweep, s * flap);
    }
    // A closing corona over the threatened feeder; the Host also winds up.
    const swat = feeding ? world.res.swarm.visits.find(v => v.visitor === m)!.alert.swatIn : null;
    if (swat !== null) {
      const r = 0.48 + swat / SWAT_DELAY;
      for (let i = 0; i < 10; i++) {
        const a = TAU * i / 10;
        b.oval(r * sin(a), 0.52, r * cos(a), 0.04, 0.04, 0.18, 0xff5643, 0, a);
      }
    }
  }

  private larvae(water: Water, t: number, growth: number): void {
    const { pos, spot } = water;
    const radius = EGG_SPOTS[spot.habitat].diameter * 0.5;
    const b = this.bodies;
    for (let i = 0; i < 3; i++) {
      const a = TAU * i / 3 + t * 0.63;
      const r = radius * (0.5 + 0.13 * sin(i + t * 2));
      b.pose.position.set(pos.x + r * sin(a), pos.y + 0.002, pos.z + r * cos(a));
      b.pose.rotation.set(0, a + PI / 2, 0);
      b.pose.scale.setScalar(Math.min(radius, 0.26) * growth);
      b.pose.updateMatrix();
      b.oval(0, 0, 0.22, 0.104, 0.072, 0.111, 0xffdf88);
      for (let s = -1; s <= 1; s += 2) b.oval(s * 0.048, 0.056, 0.254, 0.026, 0.025, 0.025, ink);
      for (let j = 0; j < 7; j++) {
        const width = 0.074 - 0.007 * j;
        const curl = j * 0.017 * sin(t * 8 + i * 3 - j * 0.52);
        b.oval(curl, 0, 0.1 - j * 0.067, width, width * 0.76, 0.056, j % 2 ? 0x5bbfce : 0xaaffdf);
      }
    }
  }
}
