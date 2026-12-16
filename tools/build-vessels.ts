// bun tools/build-vessels.ts && npm run colliders
// Original low-poly props. Profiles are [radius, height] in millimetres;
// the Bedroom table sets the final scale and water plane for each model.
import * as THREE from "three";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";

// GLTFExporter reads its binary buffer through FileReader, absent in Bun.
class FileReaderShim {
  result?: ArrayBuffer;
  onloadend?: () => void;
  async readAsArrayBuffer(blob: Blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend?.();
  }
}
if (typeof FileReader === "undefined") Object.assign(globalThis, { FileReader: FileReaderShim });

function material(color: number, roughness: number, metalness = 0, opacity = 1) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, transparent: opacity < 1, opacity });
}

function turn(mat: THREE.Material, ...profile: [number, number][]) {
  const points = profile.map(([r, h]) => new THREE.Vector2(r, h));
  return new THREE.Mesh(new THREE.LatheGeometry(points, 24), mat);
}

async function save(name: string, ...parts: THREE.Mesh[]) {
  const data = await new GLTFExporter().parseAsync(new THREE.Group().add(...parts), { binary: true });
  await Bun.write(`public/models/${name}.glb`, data as ArrayBuffer);
}

const glass = material(0xb8ebff, 0.15, 0.12, 0.35);
const edge = material(0xd6f2ff, 0.22, 0.15, 0.82);
await save("drinking-glass",
  turn(glass, [0, 0], [51, 0], [55, 6], [66, 198], [63, 198], [51, 12], [0, 12]),
  turn(edge, [66, 198], [66, 200], [63, 200], [63, 198]),
  turn(edge, [55, 6], [56, 12], [55, 13]),
  turn(material(0x368fb1, 0.18, 0, 0.68), [0, 12], [51, 12], [62, 197], [0, 197]),
);

const glaze = material(0x654177, 0.22, 0.17);
const gold = material(0xe7ba76, 0.28, 0.46);
await save("forgotten-vase",
  turn(glaze, [0, 0], [59, 0], [66, 14], [104, 78], [109, 118], [99, 146],
    [59, 200], [57, 232], [69, 254], [63, 254], [52, 232], [52, 200]),
  turn(gold, [66, 250], [71, 254], [71, 260], [62, 260], [62, 254]),
  turn(gold, [103, 135], [106, 134], [108, 125], [106, 124]),
  turn(material(0x478899, 0.1), [0, 254], [62, 254], [62, 256], [0, 256]),
);

const clay = material(0xb65a39, 0.85);
await save("plant-saucer",
  turn(clay, [0, 0], [96, 0], [106, 6], [116, 31], [110, 31], [101, 10], [0, 10]),
  turn(material(0xf49658, 0.7), [116, 31], [120, 34], [120, 39], [110, 39], [110, 31]),
);

const steel = material(0x99a6b6, 0.38, 0.55);
const bars: THREE.Mesh[] = [];
for (let i = -3; i <= 3; i++) {
  const x = i * 24;
  const bar = new THREE.Mesh(new THREE.BoxGeometry(11, 6, 2 * Math.sqrt(96 ** 2 - x ** 2)), steel);
  bar.position.set(x, 9, 0);
  bars.push(bar);
}
await save("floor-drain",
  turn(material(0x10121e, 1), [0, 0], [105, 0], [105, 4], [0, 4]),
  turn(steel, [94, 0], [120, 0], [120, 8], [114, 16], [94, 16], [94, 0]),
  ...bars,
);
