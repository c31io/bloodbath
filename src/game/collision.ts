import { BEDROOM, SILL, type ModelSpec } from "./bedroom.js";
import { BOUNDS } from "./block.js";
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

/** Use the same bevel and flight clearance for procedural and baked props. */
export function boxHull({ center, size }: { center: Pos; size: Pos }): Hull {
  return NORMALS.map((n) => dot(n, center) + CLEARANCE +
    (Math.abs(n.x) * size.x + Math.abs(n.y) * size.y + Math.abs(n.z) * size.z) / 2);
}

export const SILL_COLLIDER: Collider = { hulls: [boxHull(SILL)] };
export const SOLIDS = [...COLLIDERS.values(), SILL_COLLIDER].flatMap((c) => c.hulls);

function contains(h: Hull, p: Pos): boolean {
  for (let i = 0; i < h.length; i++) if (dot(p, NORMALS[i]!) >= h[i]! - EPS) return false;
  return true;
}

export function insideSolid(p: Pos, solids = SOLIDS): boolean {
  for (const h of solids) if (contains(h, p)) return true;
  return false;
}

/** Clip the entire displacement against each convex part, not just the tip.
 * A segment parallel to a touching plane can slide along it. */
export function sweep(start: Pos, delta: Pos, surface?: Collider, solids = SOLIDS): { time: number; normal: Pos } | null {
  // An aimed landing uses the model surface, not the inflated flight boundary.
  const inset = surface ? CLEARANCE : 0;
  let time = 1, normal: Pos | undefined;
  // Axial supports are first in NORMALS. Reject distant houses, fences and
  // foliage using the swept bounds, not a point query that can miss a fly-through.
  const minX = start.x + Math.min(0, delta.x), maxX = start.x + Math.max(0, delta.x);
  const minZ = start.z + Math.min(0, delta.z), maxZ = start.z + Math.max(0, delta.z);
  hull: for (const h of surface?.hulls ?? solids) {
    if (minX > h[5]! || maxX < -h[0]! || minZ > h[3]! || maxZ < -h[2]!) continue;
    let enter = -Infinity, leave = time, face = 0;
    for (let i = 0; i < h.length; i++) {
      const n = NORMALS[i]!;
      const gap = h[i]! - inset - dot(start, n);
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
  return p.x >= BOUNDS.minX + margin && p.x <= BOUNDS.maxX - margin &&
    p.z >= BOUNDS.minZ + margin && p.z <= BOUNDS.maxZ - margin &&
    p.y >= margin - 0.02 && p.y <= BOUNDS.height - margin;
}

// For an embedded start, follow each direction through the union. Stopping at
// the first part's exit can leave the player inside its neighbor or the floor.
function escape(pos: Pos, solids: Hull[]): void {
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
      const h = solids.find((part) => contains(part, point));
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
export function move(pos: Pos, vel: Pos, dt: number, solids = SOLIDS): void {
  pos.x = Math.max(BOUNDS.minX + 0.05, Math.min(BOUNDS.maxX - 0.05, pos.x));
  pos.y = Math.max(0.03, Math.min(BOUNDS.height - 0.05, pos.y));
  pos.z = Math.max(BOUNDS.minZ + 0.05, Math.min(BOUNDS.maxZ - 0.05, pos.z));
  if (insideSolid(pos, solids)) escape(pos, solids);
  if (dt === 0) return;
  const delta = { x: 0, y: 0, z: 0 };
  for (let i = 0; i < 3; i++) {
    delta.x = Math.max(BOUNDS.minX + 0.05 - pos.x, Math.min(BOUNDS.maxX - 0.05 - pos.x, vel.x * dt));
    delta.y = Math.max(0.03 - pos.y, Math.min(BOUNDS.height - 0.05 - pos.y, vel.y * dt));
    delta.z = Math.max(BOUNDS.minZ + 0.05 - pos.z, Math.min(BOUNDS.maxZ - 0.05 - pos.z, vel.z * dt));
    const contact = sweep(pos, delta, undefined, solids);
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

/** Prefer a reachable contact on the chosen object straight ahead. Aiming
 * across a thin edge must not move the eye through an intervening solid. */
export function aimedPerch(collider: Collider, pos: Pos, ray: Pos, solids = SOLIDS) {
  const contact = sweep(pos, ray, collider);
  if (!contact) return null;
  const { normal, time } = contact;
  const point = { x: pos.x + ray.x * time, y: pos.y + ray.y * time, z: pos.z + ray.z * time };
  const eye = { x: point.x + normal.x * PERCH, y: point.y + normal.y * PERCH, z: point.z + normal.z * PERCH };
  if (!inBounds(eye, PERCH) || insideSolid(eye, solids)) return null;
  if (sweep(pos, { x: eye.x - pos.x, y: eye.y - pos.y, z: eye.z - pos.z }, undefined, solids)) return null;
  return { normal, point, eye };
}

/** Project onto the uninflated mesh so inflation never adds to landing range
 * or perch height. A corner can require projections onto several planes. */
export function nearestPerch(collider: Collider, pos: Pos, range: number, solids = SOLIDS) {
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
    const eye = { x: pos.x + delta.x, y: pos.y + delta.y, z: pos.z + delta.z };
    if (!inBounds(eye, PERCH) || insideSolid(eye, solids) || sweep(pos, delta, undefined, solids)) continue;
    const normal = { x: x / distance, y: y / distance, z: z / distance };
    nearest = { eye, point: { ...q }, normal, distance };
    range = distance;
  }
  return nearest;
}
