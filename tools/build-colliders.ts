// npm run colliders — offline only. Decode the same GLBs as Vision, without textures.
import { Box3, Group, Mesh, Vector3 } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { NodeIO } from "@gltf-transform/core";
import { EXTTextureWebP, KHRDracoMeshCompression } from "@gltf-transform/extensions";
import { BEDROOM, type ModelSpec } from "../src/game/bedroom.js";
import { placeModel } from "../src/game/props.js";
import { dot, NORMALS, poseKey } from "../src/game/hull.js";

const io = new NodeIO()
  .registerExtensions([KHRDracoMeshCompression, EXTTextureWebP])
  .registerDependencies({ "draco3d.decoder": await require("draco3dgltf").createDecoderModule() });
const loader = new GLTFLoader();

interface Face {
  vertices: Vector3[];
  bounds: Box3;
  center: Vector3;
}

async function triangles(model: ModelSpec): Promise<Face[]> {
  const doc = await io.read(`public/models/${model.file}.glb`);
  const gltf = doc.getRoot();
  for (const material of gltf.listMaterials()) material.dispose();
  for (const texture of gltf.listTextures()) texture.dispose();
  for (const ext of gltf.listExtensionsUsed()) ext.dispose();
  const buffer = await io.writeBinary(doc);
  const { scene } = await loader.parseAsync(buffer.buffer as ArrayBuffer, "");
  const root = new Group().add(scene);
  placeModel(root, { ...model, pos: [0, 0, 0], size: 1 });
  root.updateMatrixWorld(true);
  const faces: Face[] = [];
  root.traverse((mesh) => {
    if (!(mesh instanceof Mesh)) return;
    const { index, attributes } = mesh.geometry;
    const points = Array.from({ length: attributes.position.count }, (_, i) =>
      mesh.getVertexPosition(i, new Vector3()).applyMatrix4(mesh.matrixWorld));
    for (let i = 0; i < (index?.count ?? points.length); i += 3) {
      const vertices = [i, i + 1, i + 2].map((j) => points[index ? index.getX(j) : j]!);
      const bounds = new Box3().setFromPoints(vertices);
      faces.push({ vertices, bounds, center: bounds.getCenter(new Vector3()) });
    }
  });
  if (!faces.length) throw new Error(`No triangles in ${model.file}`);
  return faces;
}

// Weld coincident vertices across material/UV seams. Treat disconnected
// islands separately so a tabletop never bridges the space between its legs.
function islands(faces: Face[]): Face[][] {
  const adjacent = new Map<string, Face[]>();
  const key = (v: Vector3) => `${v.x},${v.y},${v.z}`;
  for (const face of faces) for (const v of face.vertices) {
    const k = key(v);
    const list = adjacent.get(k);
    if (list) list.push(face);
    else adjacent.set(k, [face]);
  }
  const parts: Face[][] = [];
  const unseen = new Set(faces);
  for (const first of unseen) {
    const part = [first];
    unseen.delete(first);
    for (const face of part) for (const v of face.vertices) {
      const k = key(v);
      const neighbors = adjacent.get(k);
      if (!neighbors) continue;
      adjacent.delete(k);
      for (const other of neighbors) if (unseen.delete(other)) part.push(other);
    }
    parts.push(part);
  }
  return parts;
}

// A joined frame can need several cuts before any empty space opens up.
// Partition from large to small, then merge from small to large.
interface Part { bounds: Box3; faces: Face[] }

function partition(faces: Face[], parts: Part[]): void {
  const bounds = new Box3();
  const centers = new Box3();
  for (const face of faces) {
    bounds.union(face.bounds);
    centers.expandByPoint(face.center);
  }
  const span = centers.getSize(new Vector3());
  const axis = span.x >= span.y && span.x >= span.z ? "x" : span.y >= span.z ? "y" : "z";
  if (span[axis] < 0.12) {
    parts.push({ bounds, faces });
    return;
  }
  const mid = (centers.min[axis] + centers.max[axis]) / 2;
  const left: Face[] = [], right: Face[] = [];
  for (const face of faces) (face.center[axis] < mid ? left : right).push(face);
  partition(left, parts);
  partition(right, parts);
}

function cost(b: Box3): number {
  return (b.max.x - b.min.x + 0.05) * (b.max.y - b.min.y + 0.05) * (b.max.z - b.min.z + 0.05);
}

// Allow 10% excess volume when combining nearby details. Don't count the
// overlap twice: stacked pieces would otherwise grow into one tall slab.
function merge(parts: Part[]): void {
  const union = new Box3(), overlap = new Box3();
  for (;;) {
    let best = 1.1, a = -1, b = -1;
    for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) {
      const x = parts[i]!.bounds, y = parts[j]!.bounds;
      overlap.copy(x).intersect(y);
      const ratio = cost(union.copy(x).union(y)) / (cost(x) + cost(y) - (overlap.isEmpty() ? 0 : cost(overlap)));
      if (ratio < best) {
        best = ratio;
        a = i;
        b = j;
      }
    }
    if (a < 0) return;
    parts[a]!.bounds.union(parts[b]!.bounds);
    parts[a]!.faces.push(...parts[b]!.faces);
    parts.splice(b, 1);
  }
}

function bake({ faces }: Part): number[] {
  // Round outwards: enclosing every vertex also encloses the entire triangle.
  return NORMALS.map((n) => {
    let support = -Infinity;
    for (const face of faces) for (const p of face.vertices) support = Math.max(support, dot(p, n));
    return Math.ceil(support * 10000) / 10000;
  });
}

const data: Record<string, number[][]> = {};
for (const { model } of Object.values(BEDROOM)) {
  if (!model || data[poseKey(model)]) continue;
  const faces = await triangles(model);
  const parts: Part[] = [];
  for (const island of islands(faces)) {
    const pieces: Part[] = [];
    partition(island, pieces);
    merge(pieces);
    // Keep compact bodies solid instead of replacing them with hollow shells.
    const bounds = new Box3();
    let total = 0;
    for (const piece of pieces) {
      bounds.union(piece.bounds);
      total += cost(piece.bounds);
    }
    if (cost(bounds) <= total * 1.25) parts.push({ bounds, faces: island });
    else parts.push(...pieces);
  }
  merge(parts);
  const hulls = parts.map(bake);
  data[poseKey(model)] = hulls;
  console.log(`${model.file}: ${faces.length} triangles -> ${hulls.length} hulls`);
}
const rows = Object.entries(data).map(([key, hulls]) =>
  `  ${JSON.stringify(key)}: [\n    ${hulls.map((h) => JSON.stringify(h)).join(",\n    ")}\n  ]`);
await Bun.write("src/game/hulls.json", `{\n${rows.join(",\n")}\n}\n`);
