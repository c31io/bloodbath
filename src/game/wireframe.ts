import { BufferGeometry, Float32BufferAttribute, LineBasicMaterial, LineSegments, Vector3 } from "three";
import { SOLIDS } from "./collision.js";
import { dot, NORMALS } from "./hull.js";

/** Each pair of supporting planes defines a line. Clip it to the remaining
 * half-spaces to show only actual hull edges, never triangulation diagonals. */
export function collisionWireframe(): LineSegments {
  const vertices: number[] = [];
  const origin = new Vector3(), direction = new Vector3(), point = new Vector3();
  const epsilon = 1e-8;
  for (let i = 0; i < NORMALS.length; i++) {
    const a = NORMALS[i]!;
    for (let j = i + 1; j < NORMALS.length; j++) {
      const b = NORMALS[j]!;
      direction.crossVectors(a, b);
      const det = direction.lengthSq();
      if (det < epsilon) continue;
      const cosine = dot(a, b);
      hull: for (const h of SOLIDS) {
        const u = h[i]!, v = h[j]!;
        origin.copy(a).multiplyScalar((u - cosine * v) / det).addScaledVector(b, (v - cosine * u) / det);
        let lo = -Infinity, hi = Infinity;
        for (let k = 0; k < h.length; k++) {
          const n = NORMALS[k]!;
          const slope = direction.dot(n);
          const gap = h[k]! - origin.dot(n);
          if (slope > epsilon) hi = Math.min(hi, gap / slope);
          else if (slope < -epsilon) lo = Math.max(lo, gap / slope);
          else if (gap < -epsilon) continue hull;
          if (hi - lo < epsilon) continue hull;
        }
        point.copy(origin).addScaledVector(direction, lo).toArray(vertices, vertices.length);
        point.copy(origin).addScaledVector(direction, hi).toArray(vertices, vertices.length);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(vertices, 3));
  // Keep luminance below the bloom threshold so dense edges stay distinct.
  return new LineSegments(geometry, new LineBasicMaterial({ color: 0x32cfba, fog: false, depthWrite: false }));
}
