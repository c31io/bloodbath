import { EGG_SPOTS, ROOM } from "./bedroom.js";
import type { Pos } from "./components.js";

export const BOUNDS = { minX: -16, maxX: 16, minZ: -21, maxZ: 4, height: 7 };
export const HOMES = [{ x: 0, z: 0 }, { x: -10, z: 0 }, { x: 10, z: 0 }];

export interface BlockBox {
  center: Pos;
  size: Pos;
  color: number;
  form?: "round" | "trunk" | "crown" | "fence" | "lamp" | "support" | "bookcase" | "crate" | "stone" | "barricade";
}

/** Static hulls in world metres. The renderer takes its dimensions from these
 * same rows. Perches are separate because each has its own landing collider. */
export const BLOCK: BlockBox[] = [];
export const LEAVES: BlockBox[] = [];
export const NECTAR: Pos[] = [];

function box(color: number, x: number, y: number, z: number, w: number, h: number, d: number, form?: BlockBox["form"]): BlockBox {
  return { center: { x, y, z }, size: { x: w, y: h, z: d }, color, form };
}

function solid(...args: Parameters<typeof box>) {
  BLOCK.push(box(...args));
}

export function panes(windows: boolean[]): BlockBox[] {
  const glass: BlockBox[] = [];
  HOMES.forEach(({ x }, i) => {
    glass.push(box(0x82c1df, x - 0.4, 1.78, ROOM.minZ, 0.75, 0.74, 0.018));
    if (!windows[i]) glass.push(box(0x82c1df, x + 0.4, 1.78, ROOM.minZ, 0.75, 0.74, 0.018));
  });
  return glass;
}

const trim = 0xffd6a4, walnut = 0x70413e, iron = 0x35364c;
for (const { x } of HOMES) {
  const wall = x === 0 ? 0x655a85 : x < 0 ? 0xb96556 : 0x42969a;
  const roof = x === 0 ? 0x383959 : x < 0 ? 0x53405c : 0x98475a;
  const front = ROOM.minZ - 0.05;
  const panel = (left: number, right: number, low = 0, high = ROOM.height) =>
    solid(wall, x + (left + right) / 2, (low + high) / 2, front, right - left, high - low, 0.1);
  for (const side of [-1, 1]) solid(wall, x + 3.05 * side, 1.5, 0, 0.1, 3, 5);
  solid(wall, x, 1.5, 2.55, 6.2, 3, 0.1);
  if (x === 0) panel(-3.1, -0.8);
  else {
    // A permanent second entrance, independent of the night's window state.
    panel(-3.1, -2.53);
    panel(-2.53, -1.47, 2.2);
    panel(-1.47, -0.8);
  }
  panel(0.8, 3.1);
  panel(-0.8, 0.8, 0, 1.41);
  panel(-0.8, 0.8, 2.15);
  for (const dx of [-0.8, 0, 0.8]) solid(trim, x + dx, 1.78, front, 0.05, 0.74, 0.12);
  for (const y of [1.37, 2.19]) solid(trim, x, y, front, 1.78, 0.08, 0.19);
  solid(iron, x + 1.28, 1.77, -2.73, 0.2, 0.4, 0.26, "lamp");
  solid(walnut, x, 3.08, 0, 6.68, 0.16, 5.82);
  // Shingle courses double as the stepped collision surface of the roof.
  for (let i = 0; i < 11; i++) {
    solid(i % 2 ? roof : roof + 0x090609, x, 3.22 + i * 0.12, 0, 6.72 - 0.61 * i, 0.12, 5.85);
  }
  solid(0x854755, x - 1.87, 4.03, 1.12, 0.6, 1.38, 0.63);
  solid(trim, x - 1.87, 4.76, 1.12, 0.72, 0.12, 0.75);
  if (x === 0) continue;

  // Reading corner and a low sofa. Keep the door, window and the far half
  // of the room clear for the moving Host and the approach to their face.
  solid(walnut, x - 1.98, 1.06, 2.26, 1.62, 2.12, 0.44, "bookcase");
  solid(0x522f44, x + 0.54, 0.25, 2.1, 2.17, 0.5, 0.7);
  solid(x < 0 ? 0x539ca5 : 0xd58665, x + 0.54, 0.72, 2.33, 2.17, 0.54, 0.25);
  for (const dx of [-0.44, 1.52]) solid(0x864258, x + dx, 0.57, 2.05, 0.21, 0.34, 0.73);
  solid(0x824c42, x - 0.84, 0.39, 0.36, 1.04, 0.08, 0.68);
  for (const dx of [-1.25, -0.43]) for (const z of [0.13, 0.59]) solid(walnut, x + dx, 0.18, z, 0.08, 0.36, 0.08);
  solid(0x664052, x + 2.54, 0.46, -1.49, 0.8, 0.92, 1.42);
  solid(trim, x + 2.54, 0.95, -1.49, 0.89, 0.06, 1.49);
  solid(0xe1a45e, x + 2.55, 1.26, -1.75, 0.34, 0.56, 0.34, "lamp");
}

// The pedestrian cut-through is just south of the two web gates.
for (const x of [-5, 5]) {
  for (const [a, b] of [[-9.66, -7.26], [-4.5, 2.65]] as const) {
    solid(0xa9705c, x, 0.51, (a + b) / 2, 0.095, 1.02, b - a, "fence");
  }
  for (const z of [-9.66, -7.26, -5.74, -4.5, -2, 0.4, 2.65]) solid(walnut, x, 0.61, z, 0.12, 1.22, 0.12);
}

// Stems attach at the edge, never below the rest point. Every bloom is
// within a short flight of the corresponding broad, rainproof leaf.
for (const [x, y, z, w] of [
  [-6.42, 1.04, -7.59, 1.02], [-11.32, 1.32, -5.41, 1.15], [-13.85, 1.92, -7.5, 1.36], [-8.06, 0.86, -9.12, 0.87],
  [-3.61, 1.27, -6.73, 1.12], [3.66, 1.05, -7, 1.04], [-3.7, 0.87, -3.52, 0.87], [3.85, 1.41, -3.52, 1.1],
  [6.39, 1.19, -7.76, 0.91], [13.21, 1.08, -5.63, 1.16], [14.55, 1.78, -8.67, 1.15],
  [-1.68, 1.18, -15.56, 0.97], [-5.66, 1.24, -18.4, 1.13], [-9.35, 1.36, -15.46, 1.21], [-14.5, 1.21, -18.12, 1.16],
  [2.04, 0.91, -17.43, 1.02], [6.04, 1.28, -15.28, 0.87], [10.64, 1.15, -18.67, 1.07], [14.58, 0.84, -15.43, 0.84],
] as const) {
  const stalk = x + (x > 0 ? 0.42 : -0.42) * w;
  LEAVES.push(box(0x6bb55e, x, y, z, w, 0.042, w * 0.69));
  NECTAR.push({ x: stalk, y: y + 0.29, z });
  solid(0x408247, stalk, y / 2, z, 0.047, y, 0.047, "round");
}

// Orchard, shade trees along the property lines and street lanterns.
for (const [x, z, h, width] of [
  [-14, -4.3, 2.54, 3.28], [-14.54, 1.2, 3.14, 2.87], [-5.67, 1.7, 2.58, 2.61],
  [4.67, 1.62, 2.63, 2.54], [14.51, -2.74, 3.15, 3.28], [14.67, 1.6, 2.62, 2.74],
  [-13.37, -15.92, 2.03, 3.16], [-10.37, -19, 2.56, 3.26], [-7.28, -15.78, 2.24, 3.08],
  [-5.01, -19.65, 2.44, 2.54], [-1.1, -18.88, 2.35, 2.46],
] as const) {
  solid(walnut, x, h * 0.5, z, 0.33, h, 0.33, "trunk");
  solid(z < -14 ? 0x578f48 : 0x317469, x, h + width * 0.29, z, width, width * 0.58, width * 0.92, "crown");
}
for (const x of [-13, -4.25, 4.76, 13]) {
  const z = x < 0 ? -9.68 : -14.28;
  solid(iron, x, 1.58, z, 0.105, 3.16, 0.105, "round");
  solid(iron, x, 3.41, z, 0.35, 0.5, 0.35, "lamp");
}

// Keep support hulls just below the target so even the inflated hulls
// leave the entire line of sight to the centre of the water unobstructed.
for (const id of ["barrel", "birdbath", "tire"] as const) {
  const { anchor: { x, y, z } } = EGG_SPOTS[id];
  const base = id === "birdbath" ? 0.85 : 0;
  const width = id === "tire" ? 1 : 0.93;
  if (base) solid(0xbda490, x, base / 2, z, 0.26, base, 0.26, "round");
  const height = y - base - 0.04;
  for (const f of [0.48, 0.8, 1]) solid(iron, x, base + height / 2, z, f * width, height, width * (f === 0.48 ? 1 : f === 1 ? 0.48 : f), "support");
}
const pond = EGG_SPOTS.pond;
for (let i = 0; i < 29; i++) {
  const a = i * Math.PI * 2 / 29, h = 0.08 + 0.04 * (1 + Math.sin(i * 41));
  const r = pond.diameter / 2 + 0.1;
  solid(i % 3 ? 0x8c8086 : 0x7f927b, pond.anchor.x + Math.cos(a) * r, h / 2, pond.anchor.z + Math.sin(a) * r, 0.28, h, 0.28, "stone");
}

// An unfinished frame, open through the lower storey, and scattered materials.
for (const x of [11.92, 15.14]) for (const z of [-16.85, -20.04]) solid(0xb98463, x, 2, z, 0.22, 4, 0.22);
for (const y of [2.5, 3.94]) {
  for (const x of [11.92, 15.14]) solid(0xa1624b, x, y, -18.43, 0.27, 0.24, 3.72);
  for (const z of [-16.85, -20.04]) solid(0xd99561, 13.53, y, z, 3.76, 0.28, 0.26);
}
solid(0x8d8185, 13.53, 2.71, -18.43, 3.78, 0.18, 3.76);
for (const [x, z, w, h] of [[3.2, -19.7, 1.22, 1.17], [4.48, -19.7, 1.12, 0.73], [9.64, -15.53, 0.92, 0.92], [13.45, -19.4, 1.22, 1.22], [-6.52, -17.87, 0.67, 0.46]] as const) {
  solid(0xc2824e, x, h / 2, z, w, h, w, "crate");
}
for (const x of [2.08, 11.91]) solid(0xf88743, x, 0.38, -14.71, 1.96, 0.76, 0.29, "barricade");
