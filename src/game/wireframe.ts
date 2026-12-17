import { BufferGeometry, Float32BufferAttribute, Group, LineBasicMaterial, LineSegments, Vector3 } from "three";
import { BLOCK, LEAVES, panes } from "./block.js";
import { boxHull, SOLIDS } from "./collision.js";
import { dot, NORMALS } from "./hull.js";
import type { NightWorld } from "./night.js";
import type { Roamer } from "./roamers.js";

/** Each pair of supporting planes defines a line. Clip it to the remaining
 * half-spaces to show only actual hull edges, never triangulation diagonals. */
function edges(solids: number[][]): BufferGeometry {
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
      hull: for (const h of solids) {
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
  return geometry;
}

/** Only build hull edges when the instrument is on. The block stays fixed
 * for a Night; only a change of facing changes a moving Host's local hull. */
export class CollisionView extends Group {
  private material = new LineBasicMaterial({ color: 0x32cfba, fog: false, depthWrite: false });
  private current?: NightWorld | null;
  private moving: { roamer: Roamer; mesh: LineSegments; yaw: number }[] = [];

  reset(): void {
    for (const mesh of this.children) (mesh as LineSegments).geometry.dispose();
    this.clear();
    this.moving.length = 0;
    this.current = undefined;
  }

  sync(world: NightWorld | null): void {
    if (this.current !== world) {
      this.reset();
      this.current = world;
      const dynamic = new Set<number[]>();
      if (world) {
        for (const roamer of world.res.roamers) {
          if (!roamer.walk) continue;
          for (const hull of roamer.collider.hulls) dynamic.add(hull);
          const mesh = new LineSegments(edges(roamer.collider.hulls), this.material);
          const { x, y, z } = roamer.pos;
          mesh.geometry.translate(-x, -y, -z);
          this.moving.push({ roamer, mesh, yaw: roamer.yaw });
          this.add(mesh);
        }
      }
      const fixed = world ? world.res.conditions.solids.filter(h => !dynamic.has(h))
        : SOLIDS.concat([...BLOCK, ...LEAVES, ...panes([true, true, true])].map(boxHull));
      this.add(new LineSegments(edges(fixed), this.material));
    }
    for (const entry of this.moving) {
      const { mesh, roamer: { pos, yaw } } = entry;
      if (entry.yaw !== yaw) {
        mesh.geometry.dispose();
        mesh.geometry = edges(entry.roamer.collider.hulls).translate(-pos.x, -pos.y, -pos.z);
        entry.yaw = yaw;
      }
      mesh.position.copy(pos);
    }
  }
}
