import type { World } from "../ecs/ecs.js";
import { makePool } from "../domain/resources.js";
import { createHostState } from "../domain/suspicion.js";
import type { HabitatId } from "../domain/types.js";
import { makePlume, type EggSpotC, type Fan, type Pos } from "./components.js";
import { BEDROOM, EGG_SPOTS, SILL } from "./bedroom.js";
import { COLLIDERS, SILL_COLLIDER } from "./collision.js";
import { LEAVES, NECTAR } from "./block.js";
import { leafHulls } from "./conditions.js";

/** Static entities share the exact anchors and hulls used by flight. */
export function buildNeighborhood<R>(world: World<R>): void {
  const spawn = (pos: Pos, comps: Array<[string, object]>): void => {
    const id = world.entity();
    world.add(id, "pos", { ...pos });
    for (const [name, data] of comps) world.add(id, name, data);
  };

  spawn(BEDROOM.bed.anchor, [
    ["host", { kind: "human", pool: makePool(4.0), state: createHostState("human") }],
    ["collider", COLLIDERS.get(BEDROOM.sleeper.model)!],
    ["hot", { strength: 0.9, body: BEDROOM.bed.body }],
  ]);
  spawn(BEDROOM.bed.breath, [["plume", makePlume(BEDROOM.bed.breath, 1.0)]]);
  spawn(BEDROOM.cat.anchor, [
    ["host", { kind: "cat", pool: makePool(1.2), state: createHostState("cat") }],
    ["collider", COLLIDERS.get(BEDROOM.cat.model)!],
    ["hot", { strength: 0.7, body: BEDROOM.cat.body }],
  ]);
  spawn(BEDROOM.cat.breath, [["plume", makePlume(BEDROOM.cat.breath, 0.6)]]);
  spawn(BEDROOM.lamp.anchor, [["hot", { strength: 1.0, body: BEDROOM.lamp.body }]]);
  spawn(BEDROOM.phone.anchor, [["hot", { strength: 0.5, body: BEDROOM.phone.body }]]);
  spawn(BEDROOM.laptop.anchor, [["hot", { strength: 0.8, body: BEDROOM.laptop.body }]]);

  for (const habitat of Object.keys(EGG_SPOTS) as HabitatId[]) {
    const { anchor, quality } = EGG_SPOTS[habitat];
    spawn(anchor, [["eggSpot", { habitat, quality, used: false } satisfies EggSpotC]]);
  }
  spawn(BEDROOM.pottedPlant.anchor, [["plant", { sips: 0 }]]);
  spawn(BEDROOM.windowsillPlant.anchor, [["plant", { sips: 0 }]]);
  for (const anchor of NECTAR) spawn(anchor, [["plant", { sips: 0 }]]);
  for (const [i, leaf] of LEAVES.entries()) {
    spawn(leaf.center, [["collider", { hulls: [leafHulls[i]!] }], ["leaf", {}]]);
  }

  for (const { anchor, model } of Object.values(BEDROOM)) {
    if (!model || model === BEDROOM.sleeper.model || model === BEDROOM.cat.model) continue;
    spawn(anchor, [["collider", COLLIDERS.get(model)!]]);
  }
  spawn(SILL.center, [["collider", SILL_COLLIDER]]);
  spawn(BEDROOM.fan.anchor, [["fan", {
    radius: 0.9, strength: 0, angle: 0, angularSpeed: 0, dust: new Float32Array(0),
  } satisfies Fan]]);
}
