import type { Colony } from "../domain/colony.js";
import { defenses } from "../domain/dynasty.js";
import { BEDROOM, ROOM } from "./bedroom.js";
import { boxHull, move, SOLIDS, sweep } from "./collision.js";
import type { EggSpotC, Fan, Pos } from "./components.js";
import { playerState, type NightWorld } from "./night.js";

export const WINDOW = { x: 0.42, y: 1.8, z: -2.4 };

function box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) {
  return {
    center: { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: (z0 + z1) / 2 },
    size: { x: x1 - x0, y: y1 - y0, z: z1 - z0 },
  };
}

// Leave the face and its CO2 plume exposed above the pillow.
export const BLANKET = box(1.62, ROOM.maxX, 0.4, 0.64, -0.18, 0.98);

// The foot of the bed is against the east wall. Four pieces around a real
// opening at the headboard, two sides and a roof enclose the rest of the bed.
const gap = { x: 0.94, y: 1.015, z: BEDROOM.bed.breath.z };
const halfWidth = 0.34, halfHeight = 0.235;
const near = -0.46, far = 1.26, top = 1.38, hem = 0.008;
export const NET = {
  gap, halfWidth, halfHeight,
  panels: [
    box(gap.x, gap.x + hem, 0, top, near, gap.z - halfWidth),
    box(gap.x, gap.x + hem, 0, top, gap.z + halfWidth, far),
    box(gap.x, gap.x + hem, 0, gap.y - halfHeight, gap.z - halfWidth, gap.z + halfWidth),
    box(gap.x, gap.x + hem, gap.y + halfHeight, top, gap.z - halfWidth, gap.z + halfWidth),
    box(gap.x, ROOM.maxX, 0, top, near, near + hem),
    box(gap.x, ROOM.maxX, 0, top, far - hem, far),
    box(gap.x, ROOM.maxX, top, top + hem, near, far),
  ],
};

// The diffuser moves from beside the nightstand into the path to the window.
export const SPRAY = {
  parked: { x: 2, y: 0.13, z: -2.23 },
  active: { x: 0.17, y: 0.13, z: -0.69 },
  size: { x: 0.2, y: 0.26, z: 0.2 },
  radius: 0.54, height: 1.33,
};

export function isSprayed(pos: Pos): boolean {
  return pos.y >= 0 && pos.y < SPRAY.height &&
    (pos.x - SPRAY.active.x) ** 2 + (pos.z - SPRAY.active.z) ** 2 < SPRAY.radius ** 2;
}

const parked = boxHull({ center: SPRAY.parked, size: SPRAY.size });
const active = boxHull({ center: SPRAY.active, size: SPRAY.size });
const quilt = boxHull(BLANKET);
const panels = NET.panels.map(boxHull);

export interface Conditions {
  fan: boolean;
  blanket: boolean;
  net: boolean;
  repellent: boolean;
  glassEmpty: boolean;
  windowOpen: boolean;
  barriers: number[][];
  solids: number[][];
}

/** Snapshot the active hulls once for this Night. Never move the baked room
 * or another world's colliders when a new Night begins. */
export function conditionsFor(colony: Colony): Conditions {
  const state = defenses(colony);
  const barriers = [state.repellent ? active : parked];
  if (state.blanket) barriers.push(quilt);
  if (state.net) barriers.push(...panels);
  return { ...state, barriers, solids: SOLIDS.concat(barriers) };
}

function underNet(p: Pos): boolean {
  return p.x > gap.x && p.y < top && p.z > near && p.z < far;
}

/** Fly through the opening before landing; even a clear shot through it
 * mustn't snap the player across the net. Test the remaining click path
 * against the additional obstacles, not the static target itself. */
export function blocked(conditions: Conditions, from: Pos, to: Pos): boolean {
  if (conditions.net && underNet(from) !== underNet(to)) return true;
  const delta = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z };
  return sweep(from, delta, undefined, conditions.barriers) !== null;
}

export function moveInBedroom(conditions: Conditions, pos: Pos, vel: Pos, dt: number): void {
  move(pos, vel, dt, conditions.solids);
}

export function arrangeBedroom(w: NightWorld): void {
  const { conditions } = w.res;
  if (conditions.glassEmpty) {
    // Leave the physical glass on the desk, but no ripple, larvae or laying.
    for (const id of w.query("eggSpot")) {
      if (w.get<EggSpotC>(id, "eggSpot")!.habitat === "glass") w.destroy(id);
    }
  }
  if (conditions.fan) {
    const fan = w.get<Fan>(w.query("fan")[0]!, "fan")!;
    fan.strength = 1;
    fan.angularSpeed = Math.PI;
    fan.dust = new Float32Array(96 * 3);
  }
  // A returning adult may have slept where a new barrier stands tonight.
  const player = playerState(w)!;
  moveInBedroom(conditions, player.pos, player.vel, 0);
}
