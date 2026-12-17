import { makePool } from "../domain/resources.js";
import { createHostState } from "../domain/suspicion.js";
import { HOMES } from "./block.js";
import { boxHull, type Collider } from "./collision.js";
import { makePlume, type Host, type Pos } from "./components.js";
import { NORMALS } from "./hull.js";
import { playerState, type NightWorld } from "./night.js";

interface Walk {
  center: number;
  radius: number;
  rate: number;
  phase: number;
}

export interface Roamer {
  id: number;
  role: "walker" | "dog" | "cottage" | "porch" | "singer" | "dancer" | "guest";
  label: string;
  pos: Pos;
  velocity: Pos;
  yaw: number;
  stride: number;
  host: Host;
  collider: Collider;
  breath: Pos;
  walk?: Walk;
}

// Rounded boxes in the standing pose: centre above ground, half sizes, bevel.
// Separate legs leave room under the dog; the head and back are stable perches.
type Part = [x: number, y: number, z: number, rx: number, ry: number, rz: number, bevel: number];
const HUMAN: Part[] = [
  [0, 1.54, 0, 0.163, 0.19, 0.162, 0.133],
  [0, 1.072, 0, 0.205, 0.32, 0.147, 0.1],
];
const DOG: Part[] = [
  [0, 0.33, -0.02, 0.148, 0.155, 0.286, 0.135],
  [0, 0.49, 0.29, 0.158, 0.154, 0.16, 0.13],
  [0, 0.446, 0.431, 0.084, 0.069, 0.084, 0.06],
  [0, 0.46, -0.308, 0.065, 0.128, 0.092, 0.06],
];
for (const side of [-1, 1]) {
  HUMAN.push(
    [side * 0.228, 1.026, 0, 0.076, 0.324, 0.119, 0.072],
    [side * 0.098, 0.455, 0, 0.095, 0.397, 0.139, 0.085],
    [side * 0.098, 0.065, 0.036, 0.094, 0.065, 0.181, 0.052],
  );
  DOG.push(
    [side * 0.094, 0.626, 0.27, 0.052, 0.086, 0.048, 0.04],
    [side * 0.088, 0.145, 0.177, 0.059, 0.145, 0.094, 0.055],
    [side * 0.088, 0.145, -0.17, 0.059, 0.145, 0.094, 0.055],
  );
}

const origin = { x: 0, y: 0, z: 0 };
const clearance = boxHull({ center: origin, size: origin });

/** Project the posed body onto the same planes as the static scenery. The ECS,
 * flight sweep and landing queries all retain the very same arrays. */
function pose(r: Roamer): void {
  const dog = r.role === "dog";
  const parts = dog ? DOG : HUMAN;
  const s = Math.sin(r.yaw), c = Math.cos(r.yaw);
  const reach = dog ? 0.53 : 0.18;
  r.breath.x = r.pos.x + s * reach;
  r.breath.y = dog ? 0.43 : 1.468;
  r.breath.z = r.pos.z + c * reach;
  for (let j = 0; j < parts.length; j++) {
    const [x, y, z, rx, ry, rz, b] = parts[j]!;
    const hull = r.collider.hulls[j]!;
    for (let i = 0; i < NORMALS.length; i++) {
      const n = NORMALS[i]!;
      const nx = n.x * c - n.z * s, nz = n.z * c + n.x * s;
      hull[i] = clearance[i]! + n.x * r.pos.x + n.z * r.pos.z + nx * x + n.y * y + nz * z + b
        + Math.abs(nx) * (rx - b) + Math.abs(n.y) * (ry - b) + Math.abs(nz) * (rz - b);
    }
  }
}

function advance(r: Roamer, walk: Walk, elapsed: number): void {
  walk.phase += elapsed * walk.rate;
  const speed = Math.cos(walk.phase);
  r.velocity.x = walk.radius * walk.rate * speed;
  r.pos.x = walk.center + walk.radius * Math.sin(walk.phase);
  // Pivot during the slow part of the turn, not in a single frame at the end.
  const turn = Math.max(-1, Math.min(1, speed * 5));
  r.yaw = Math.PI * 0.25 * turn * (3 - turn * turn);
  r.stride = Math.sin(r.pos.x * (r.role === "dog" ? 16 : 7)) * turn;
}

export function spawnRoamers(w: NightWorld): Roamer[] {
  const people: Roamer[] = [];
  const { solids, gathering, seed } = w.res.conditions;
  const add = (role: Roamer["role"], label: string, x: number, z: number, yaw: number, walk?: Walk) => {
    const id = w.entity();
    const dog = role === "dog";
    const kind = dog ? "dog" : "human";
    const breath = { ...origin };
    const r: Roamer = {
      id, role, label, yaw, stride: 0, walk, breath,
      pos: w.add(id, "pos", { x, y: dog ? 0.33 : 0.94, z }),
      velocity: w.add(id, "vel", { ...origin }),
      host: w.add<Host>(id, "host", { kind, pool: makePool(dog ? 1.6 : 4), state: createHostState(kind) }),
      collider: w.add<Collider>(id, "collider", { hulls: (dog ? DOG : HUMAN).map(() => new Array<number>(NORMALS.length)) }),
    };
    w.add(id, "roamer", r);
    if (walk) advance(r, walk, 0);
    pose(r);
    solids.push(...r.collider.hulls);
    const plume = w.entity();
    w.add(plume, "pos", breath);
    w.add(plume, "plume", makePlume(breath, dog ? 0.75 : 1));
    people.push(r);
  };
  // Keep the first trail on the pond side of the gate. Other walkers vary
  // with the forecast, without taking any draws from the inheritance stream.
  add("walker", "Garden walker", -3.7, -5.1, 0, { center: -3.7, radius: 3, rate: 0.36, phase: -1.32 + (seed & 255) / 540 });
  add("dog", "Porch dog", 9.5, -3.65, 0, { center: 9.5, radius: 2.5, rate: 0.57, phase: (seed >>> 16) / 10430 });
  add("cottage", "Cottage neighbor", HOMES[1]!.x + 1.6, 0.55, -2.4);
  add("porch", "Porch neighbor", HOMES[2]!.x + 1.6, 0.55, -2.1);
  if (gathering) {
    add("singer", "Garden singer", -1.52, -8.3, 1.3);
    add("dancer", "Dancing guest", -0.32, -8.3, -1.17);
    add("guest", "Party guest", 2.33, -8.3, 0, { center: 2.33, radius: 1.54, rate: 0.5, phase: (seed >>> 8 & 255) / 41 });
  }
  return people;
}

function rotate(v: Pos, c: number, s: number): void {
  const x = v.x;
  v.x = x * c + v.z * s;
  v.z = v.z * c - x * s;
}

export function tickRoamers(w: NightWorld, dt: number): void {
  const elapsed = dt * w.res.night.worldScale;
  if (!elapsed) return;
  for (const r of w.res.roamers) {
    if (!r.walk) continue;
    const x = r.pos.x, yaw = r.yaw;
    advance(r, r.walk, elapsed);
    if (yaw === r.yaw) {
      const dx = r.pos.x - x;
      r.breath.x += dx;
      for (const hull of r.collider.hulls) {
        for (let i = 0; i < NORMALS.length; i++) hull[i]! += NORMALS[i]!.x * dx;
      }
    } else {
      pose(r);
      // Flight adds the translated anchor. Carry its *local* landing offset
      // and launch normal around the turn as well, especially on the dog's nose.
      const m = playerState(w)?.mosquito;
      if (m?.landedOn === r.id) {
        const a = r.yaw - yaw, c = Math.cos(a), s = Math.sin(a);
        rotate(m.perch, c, s);
        rotate(m.perchNormal, c, s);
        m.yaw += a;
      }
    }
  }
}
