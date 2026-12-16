import type { Colony } from "../domain/colony.js";
import type { OffspringCard } from "../domain/types.js";
import { startNight, type StartNightOpts } from "./flow.js";
import { playerState } from "./night.js";

/** Adult flight and collision cases start mid-flight facing the window. */
export function inFlight(colony: Colony, character: OffspringCard, opts: StartNightOpts) {
  const world = startNight(colony, character, opts);
  world.res.life = null;
  const p = playerState(world)!;
  Object.assign(p.pos, { x: 0, y: 1.5, z: 0 });
  p.mosquito.yaw = p.mosquito.pitch = 0;
  return world;
}
