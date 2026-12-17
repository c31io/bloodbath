import type { HabitatId, SpotQuality } from "../domain/types.js";
import type { Pos } from "./components.js";

/** Bedroom shell: x in [-3,3], z in [-2.5,2.5], y in [0,3]. */
export const ROOM = { minX: -3, maxX: 3, minZ: -2.5, maxZ: 2.5, height: 3 };

/** A glTF model standing in for the object, normalized by loadProps.
 *  pos is the model's grounded bottom-center; the longest dimension is scaled to `size`. */
export interface ModelSpec {
  file: string;
  size: number;
  rotX?: number;
  rotY?: number;
  rotZ?: number;
  pos: [number, number, number];
}

export interface RoomObject {
  /** gameplay anchor: where entities spawn and interactions attach (Heat origin, sip point) */
  anchor: Pos;
  /** where the creature's CO2 emits — the nose. Breath is not the body: the
   *  landing anchor sits mid-body, so the plume spawns as its own entity. */
  breath?: Pos;
  /** model file whose meshes carry this row's Heat glow (view binds the fresnel
   *  to them). The human host spawns at the bed row, but HIS body glows. */
  body?: string;
  model?: ModelSpec;
}

const HALF_PI = Math.PI / 2;

/** Water at the inner lip: both interaction and emergence use the ripple centre. */
function vessel(model: ModelSpec, waterHeight: number, diameter: number, quality: SpotQuality) {
  const [x, base, z] = model.pos;
  return { model, anchor: { x, y: base + waterHeight, z }, diameter, quality };
}

/** The one placement vocabulary: one row per object in the Bedroom, gameplay and visuals.
 *  Quaternius (CC0) via poly.pizza plus the props from tools/build-vessels.ts.
 *
 *  Orientation: glTF files carry no facing metadata — there is no convention to lean on,
 *  so every row's rotX/rotY/rotZ (applied ZYX, see props.ts) was tuned by eye against
 *  rendered screenshots. Facings observed as loaded, before the row's own rotation:
 *  - man-a stands upright facing +Z; the sleeper row lays him on his back, face up,
 *    head toward -X, feet toward +X (his breath anchor sits at the -X end, his face).
 *  - cat-a faces +Z as loaded; its breath anchor sits just +Z of the body.
 *  - phone lies screen-up after rotX -HALF_PI (checked from overhead).
 *  - vessels, plants, night-stand are rotationally symmetric — facing immaterial. */
export const BEDROOM = {
  // The sleeper is skinned: placement measures his posed bounds after an explicit
  // skeleton settlement (see loadProps) — a plain Box3 would see bind-pose vertices.
  bed: { anchor: { x: 2.2, y: 0.54, z: 0.4 }, breath: { x: 1.4, y: 0.6, z: 0.4 }, body: "man-a", model: { file: "bed-double", pos: [2.1, 0, 0.4], size: 2.1, rotY: HALF_PI } },
  sleeper: { anchor: { x: 2.2, y: 0.6, z: 0.4 }, model: { file: "man-a", pos: [2.09, 0.3, 0.4], size: 1.75, rotY: HALF_PI, rotZ: HALF_PI } },
  cat: { anchor: { x: -1.5, y: 0.12, z: 1.5 }, breath: { x: -1.5, y: 0.35, z: 1.82 }, body: "cat-a", model: { file: "cat-a", pos: [-1.5, 0, 1.5], size: 0.55 } },
  nightstand: { anchor: { x: 2.55, y: 0, z: -1.85 }, model: { file: "night-stand", pos: [2.55, 0, -1.85], size: 0.75 } },
  lamp: { anchor: { x: 2.55, y: 1.3, z: -2 }, body: "light-desk", model: { file: "light-desk", pos: [2.55, 0.745, -1.95], size: 0.45 } },
  phone: { anchor: { x: 2.74, y: 0.76, z: -1.62 }, body: "phone", model: { file: "phone", pos: [2.78, 0.74, -1.62], size: 0.16, rotX: -HALF_PI, rotY: 0.35 } },
  desk: { anchor: { x: -2.4, y: 0.78, z: -1.5 }, model: { file: "desk", pos: [-2.4, 0, -1.3], size: 1.25 } },
  laptop: { anchor: { x: -2.4, y: 0.78, z: -1.5 }, body: "computer", model: { file: "computer", pos: [-2.4, 0.63, -1.5], size: 0.5 } },
  glassSpot: vessel({ file: "drinking-glass", pos: [-2.86, 0.633, -1.125], size: 0.2 }, 0.198, 0.126, "plain"),
  saucerSpot: vessel({ file: "plant-saucer", pos: [-0.39, 1.41, -2.34], size: 0.24 }, 0.036, 0.22, "ember"),
  vaseSpot: vessel({ file: "forgotten-vase", pos: [2.63, 0, 2.16], size: 0.26 }, 0.257, 0.124, "royal"),
  bowlSpot: vessel({ file: "bowl", pos: [-0.8, 0, 1.9], size: 0.24 }, 0.107, 0.212, "royal"),
  drainSpot: vessel({ file: "floor-drain", pos: [-2.77, 0, 0.6], size: 0.24 }, 0.014, 0.188, "plain"),
  pottedPlant: { anchor: { x: -2.6, y: 0.35, z: -2 }, model: { file: "plant-big", pos: [-2.6, 0, -2], size: 0.95 } },
  windowsillPlant: { anchor: { x: 0, y: 1.4, z: -2.4 }, model: { file: "plant", pos: [0, 1.43, -2.42], size: 0.45 } },
  fan: { anchor: { x: 0, y: 2.7, z: 0 }, model: undefined },
  femaleCenter: { anchor: { x: 0, y: 1.7, z: 0 }, model: undefined },
} satisfies Record<string, RoomObject>;

export const EGG_SPOTS = {
  glass: BEDROOM.glassSpot,
  saucer: BEDROOM.saucerSpot,
  bowl: BEDROOM.bowlSpot,
  drain: BEDROOM.drainSpot,
  vase: BEDROOM.vaseSpot,
  pond: { anchor: { x: -9, y: 0.04, z: -6.5 }, diameter: 2.7, quality: "royal" },
  birdbath: { anchor: { x: 2, y: 1.04, z: -7 }, diameter: 0.8, quality: "royal" },
  pool: { anchor: { x: 10, y: 0.06, z: -7 }, diameter: 3.5, quality: "ember" },
  barrel: { anchor: { x: -4, y: 0.85, z: -17 }, diameter: 0.8, quality: "ember" },
  tire: { anchor: { x: 8, y: 0.22, z: -17 }, diameter: 0.65, quality: "royal" },
  puddle: { anchor: { x: -2, y: 0.025, z: -9 }, diameter: 1.4, quality: "plain" },
} satisfies Record<HabitatId, { anchor: Pos; quality: SpotQuality; diameter: number }>;

export const SILL = { center: { x: 0, y: 1.38, z: -2.36 }, size: { x: 1.1, y: 0.06, z: 0.32 } };
