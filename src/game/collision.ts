import { BEDROOM, ROOM, SILL, type ModelSpec } from "./bedroom.js";
import type { Pos } from "./components.js";
import { dot, NORMALS, poseKey } from "./hull.js";
import baked from "./hulls.json";

const CLEARANCE = 0.025;
const PERCH = 0.06;
const EPS = 1e-7;

type Hull = number[];
export interface Collider { hulls: Hull[] }

// All queries share these inflated world-space planes. The bake contains only
// unit-scale, grounded geometry, never positions or gameplay clearances.
const poses: Record<string, Hull[]> = baked;
export const COLLIDERS = new Map<ModelSpec, Collider>();
for (const { model } of Object.values(BEDROOM)) {
  if (!model) continue;
  const local = poses[poseKey(model)];
  if (!local) throw new Error(`Missing collision for ${model.file}; run npm run colliders`);
  const [x, y, z] = model.pos;
  const origin = { x, y, z };
  const hulls = local.map((part) => part.map((d, i) => dot(origin, NORMALS[i]!) + d * model.size + CLEARANCE));
  COLLIDERS.set(model, { hulls });
}
export const SILL_COLLIDER: Collider = {
  hulls: [NORMALS.map((n) => dot(n, SILL.center) + CLEARANCE +
    (Math.abs(n.x) * SILL.size.x + Math.abs(n.y) * SILL.size.y + Math.abs(n.z) * SILL.size.z) / 2)],
};
export const SOLIDS = [...COLLIDERS.values(), SILL_COLLIDER].flatMap((c) => c.hulls);

function contains(h: Hull, p: Pos): boolean {
  for (let i = 0; i < h.length; i++) if (dot(p, NORMALS[i]!) >= h[i]! - EPS) return false;
  return true;
}

export function insideSolid(p: Pos): boolean {
  for (const h of SOLIDS) if (contains(h, p)) return true;
  return false;
}

/** Clip the entire displacement against each convex part, not just the tip.
 * A segment parallel to a touching plane can slide along it. */
export function sweep(start: Pos, delta: Pos): { time: number; normal: Pos } | null {
  let time = 1, normal: Pos | undefined;
  hull: for (const h of SOLIDS) {
    let enter = -Infinity, leave = time, face = 0;
    for (let i = 0; i < h.length; i++) {
      const n = NORMALS[i]!;
      const gap = h[i]! - dot(start, n);
      const speed = dot(delta, n);
      if (speed < -EPS) {
        const t = Math.abs(gap) <= EPS ? 0 : gap / speed;
        if (t > enter) {
          enter = t;
          face = i;
        }
      } else if (gap <= EPS) continue hull;
      else if (speed > EPS) leave = Math.min(leave, gap / speed);
      if (enter >= leave) continue hull;
    }
    if (enter >= 0) {
      time = enter;
      normal = NORMALS[face];
    }
  }
  return normal ? { time, normal } : null;
}

function inBounds(p: Pos, margin: number): boolean {
  return p.x >= ROOM.minX + margin && p.x <= ROOM.maxX - margin &&
    p.z >= ROOM.minZ + margin && p.z <= ROOM.maxZ - margin &&
    p.y >= margin - 0.02 && p.y <= ROOM.height - margin;
}

// For an embedded start, follow each direction through the union. Stopping at
// the first part's exit can leave the player inside its neighbor or the floor.
function escape(pos: Pos): void {
  let best = Infinity;
  const point = { ...pos };
  const exit = { ...pos };
  for (const dir of NORMALS) {
    let distance = 0;
    while (distance < best) {
      point.x = pos.x + dir.x * distance;
      point.y = pos.y + dir.y * distance;
      point.z = pos.z + dir.z * distance;
      if (!inBounds(point, 0.05)) break;
      const h = SOLIDS.find((part) => contains(part, point));
      if (!h) {
        best = distance;
        Object.assign(exit, point);
        break;
      }
      let step = Infinity;
      for (let i = 0; i < h.length; i++) {
        const n = NORMALS[i]!;
        const speed = dot(dir, n);
        if (speed > EPS) step = Math.min(step, (h[i]! - dot(point, n)) / speed);
      }
      distance += step + EPS;
    }
  }
  Object.assign(pos, exit);
}

/** Sweep then slide, retaining tangential velocity. Discard residual motion
 * after three contacts rather than tunnelling through a tight corner. */
export function move(pos: Pos, vel: Pos, dt: number): void {
  pos.x = Math.max(ROOM.minX + 0.05, Math.min(ROOM.maxX - 0.05, pos.x));
  pos.y = Math.max(0.03, Math.min(ROOM.height - 0.05, pos.y));
  pos.z = Math.max(ROOM.minZ + 0.05, Math.min(ROOM.maxZ - 0.05, pos.z));
  if (insideSolid(pos)) escape(pos);
  const delta = { x: 0, y: 0, z: 0 };
  for (let i = 0; i < 3; i++) {
    delta.x = Math.max(ROOM.minX + 0.05 - pos.x, Math.min(ROOM.maxX - 0.05 - pos.x, vel.x * dt));
    delta.y = Math.max(0.03 - pos.y, Math.min(ROOM.height - 0.05 - pos.y, vel.y * dt));
    delta.z = Math.max(ROOM.minZ + 0.05 - pos.z, Math.min(ROOM.maxZ - 0.05 - pos.z, vel.z * dt));
    const contact = sweep(pos, delta);
    const t = contact?.time ?? 1;
    pos.x += delta.x * t;
    pos.y += delta.y * t;
    pos.z += delta.z * t;
    if (!contact) {
      if (delta.x !== vel.x * dt) vel.x *= -0.2;
      if (delta.y !== vel.y * dt) vel.y *= -0.2;
      if (delta.z !== vel.z * dt) vel.z *= -0.2;
      break;
    }
    const n = contact.normal;
    const impulse = 1.2 * dot(vel, n);
    vel.x -= n.x * impulse;
    vel.y -= n.y * impulse;
    vel.z -= n.z * impulse;
    dt *= 1 - t;
  }
}

/** Project onto the uninflated mesh so inflation never adds to landing range
 * or perch height. A corner can require projections onto several planes. */
export function nearestPerch(collider: Collider, pos: Pos, range: number): { point: Pos; distance: number } | null {
  let nearest = null;
  const q = { ...pos };
  hull: for (const h of collider.hulls) {
    Object.assign(q, pos);
    for (let pass = 0; pass < 16; pass++) {
      let max = 0, face = 0;
      for (let i = 0; i < h.length; i++) {
        const gap = dot(q, NORMALS[i]!) - h[i]! + CLEARANCE;
        if (pass === 0 && gap >= range) continue hull;
        if (gap > max) {
          max = gap;
          face = i;
        }
      }
      if (max < EPS) break;
      const n = NORMALS[face]!;
      q.x -= n.x * max;
      q.y -= n.y * max;
      q.z -= n.z * max;
    }
    const x = pos.x - q.x, y = pos.y - q.y, z = pos.z - q.z;
    const distance = Math.hypot(x, y, z);
    if (distance >= range || distance < EPS) continue;
    const k = PERCH / distance - 1;
    const delta = { x: x * k, y: y * k, z: z * k };
    const point = { x: pos.x + delta.x, y: pos.y + delta.y, z: pos.z + delta.z };
    if (!inBounds(point, PERCH) || insideSolid(point) || sweep(pos, delta)) continue;
    nearest = { point, distance };
    range = distance;
  }
  return nearest;
}
