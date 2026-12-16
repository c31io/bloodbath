import type { ModelSpec } from "./bedroom.js";
import type { Pos } from "./components.js";

/** A convex low mesh stored as support distances. Axes first for fast rejection,
 * then edge and corner diagonals. Unit normals make inflation a distance in metres. */
export const NORMALS: Pos[] = [];
for (let order = 1; order <= 3; order++) {
  for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
    if (x * x + y * y + z * z !== order) continue;
    const length = Math.sqrt(order);
    NORMALS.push({ x: x / length, y: y / length, z: z / length });
  }
}

export function dot(a: Pos, b: Pos): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

/** Bake the pose once; placement and uniform scale stay live. */
export function poseKey(m: ModelSpec): string {
  return [m.file, m.rotX ?? 0, m.rotY ?? 0, m.rotZ ?? 0].join(":");
}
