import type { Colony } from "../domain/colony.js";
import { defenses, type Defenses } from "../domain/dynasty.js";
import { season, type Forecast } from "../domain/territory.js";
import { BLOCK, LEAVES, panes } from "./block.js";
import { BEDROOM, ROOM } from "./bedroom.js";
import { boxHull, move, SOLIDS, sweep } from "./collision.js";
import type { EggSpotC, Fan, Pos } from "./components.js";
import { playerState, type NightWorld } from "./night.js";

const neighborhood = BLOCK.map(boxHull);
export const leafHulls = LEAVES.map(boxHull);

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

export interface Conditions extends Defenses, Forecast {
  barriers: number[][];
  solids: number[][];
}

/** Static block hulls are shared. Each Night gets its own windows, obstacles
 * and moving surfaces; a Headless Night never moves another Night’s Hosts. */
export function conditionsFor(colony: Colony): Conditions {
  const state = { ...defenses(colony), ...season(colony) };
  const barriers = neighborhood.concat(panes(state.windows).map(boxHull));
  barriers.push(state.repellent ? active : parked);
  if (state.blanket) barriers.push(quilt);
  if (state.net) barriers.push(...panels);
  return { ...state, barriers, solids: SOLIDS.concat(barriers, leafHulls) };
}

function underNet(p: Pos): boolean {
  return p.x > gap.x && p.x < ROOM.maxX && p.y < top && p.z > near && p.z < far;
}

/** Fly through the opening before landing; even a clear shot through it
 * mustn't snap the player across the net. Test the remaining click path
 * against the additional obstacles, not the static target itself. */
export function blocked(conditions: Conditions, from: Pos, to: Pos): boolean {
  if (conditions.net && underNet(from) !== underNet(to)) return true;
  const delta = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z };
  return sweep(from, delta, undefined, conditions.barriers) !== null;
}

export function moveInWorld(conditions: Conditions, pos: Pos, vel: Pos, dt: number): void {
  move(pos, vel, dt, conditions.solids);
}

export function arrangeNeighborhood(w: NightWorld): void {
  const { conditions } = w.res;
  for (const id of w.query("eggSpot")) {
    const spot = w.get<EggSpotC>(id, "eggSpot")!;
    if (spot.habitat === "glass" && conditions.glassEmpty || spot.habitat === "puddle" && !conditions.puddle) {
      w.destroy(id);
    } else if (spot.habitat === "puddle" && !conditions.rain ||
        spot.habitat === "glass" && (w.res.colony.dynasty.glassUses >= 2 || w.res.colony.night >= 13)) {
      // A final Brood can still emerge during the last Night of water.
      spot.used = true;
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
  moveInWorld(conditions, player.pos, player.vel, 0);
}
