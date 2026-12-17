import { World } from "../ecs/ecs.js";
import { BLOOD_CAPACITY, drawBrood } from "../domain/brood.js";
import { adapt, hasMutation, inherit, recordDeath, remember, report } from "../domain/dynasty.js";
import { indoors, territoryAt } from "../domain/territory.js";
import { createOutdoors } from "./outdoors.js";
import { spawnRoamers } from "./roamers.js";
import { LEAVES } from "./block.js";
import { arrangeNeighborhood, conditionsFor } from "./conditions.js";
import { createSwarm } from "./swarm.js";
import {
  resolveSeason,
  gainSkillPoints,
  killMosquito,
  returnToRoster,
  type Colony,
} from "../domain/colony.js";
import type { OffspringCard, SpotQuality, TraitId } from "../domain/types.js";
import { EGG_SPOTS } from "./bedroom.js";
import { awaken } from "./life.js";
import { buildNeighborhood } from "./spawn.js";
import type { Mosquito, Mods } from "./components.js";
import { registerLogicSystems } from "./systems.js";
import {
  DAWN_SECONDS,
  nightInput,
  playerState,
  type NightInput,
  type NightResources,
  type NightState,
  type NightWorld,
} from "./night.js";


export interface StartNightOpts {
  rng: () => number;
  /** Mosquito Time multiplier override; defaults to the shipped 0.4. */
  worldScale?: number;
  /** Live DOM input; when omitted the Night runs on a private zeroed struct. */
  input?: NightInput;
}

/** Rebuild the neighborhood from the saved season and return the chosen mosquito. */
export function startNight(colony: Colony, character: OffspringCard, opts: StartNightOpts): NightWorld {
  const world = new World<NightResources>();
  world.res.conditions = conditionsFor(colony);
  buildNeighborhood(world);
  remember(colony, character);

  const mods = computeMods(character, colony);
  const player = world.entity();
  const origin = EGG_SPOTS[character.habitat].anchor;
  const rest = character.rest;
  const pos = rest
    ? { x: rest.x, y: rest.y, z: rest.z }
    : { x: origin.x, y: origin.y + 0.12, z: origin.z };
  world.add(player, "pos", pos);
  world.add(player, "vel", { x: 0, y: 0, z: 0 });
  const mosquito: Mosquito = {
    sex: character.sex,
    energy: mods.maxEnergy,
    landedOn: null,
    perch: { x: 0, y: 0, z: 0 },
    perchNormal: { x: 0, y: 1, z: 0 },
    escapeTime: 0,
    feeding: false,
    alive: true,
    yaw: rest?.yaw ?? (indoors(pos) ? Math.atan2(pos.x, pos.z) : Math.atan2(pos.x, pos.z + 6.5)),
    pitch: rest?.pitch ?? 0.12,
    roll: 0,
    ...mods,
  };
  world.add(player, "mosquito", mosquito);
  world.add(player, "player", {});

  if (character.sex === "male") {
    const female = world.entity();
    world.add(female, "pos", { ...EGG_SPOTS.pond.anchor, y: 1.7 });
    world.add(female, "femalePath", { t: 0 });
  }

  world.res.life = rest ? null : awaken(character.habitat, colony.skills.has("rapidDevelopment"), hasMutation(character, "gills"));
  world.res.input = opts.input ?? nightInput();
  world.res.night = {
    sex: character.sex,
    action: null,
    blood: 0,
    capacity: BLOOD_CAPACITY + (hasMutation(character, "reservoir") ? 1 : 0),
    fedOnHuman: false,
    spraying: false,
    territory: territoryAt(pos),
    outsideSeconds: 0,
    hazard: null,
    eggSpot: null,
    rest: rest ?? null,
    sips: 0,
    courtship: { active: false, resonance: 0, within: false, timeWithin: 0, timeTotal: 0 },
    outcome: "alive",
    dawn: DAWN_SECONDS,
    worldScale: opts.worldScale ?? 0.4,
  } satisfies NightState;
  world.res.colony = colony;
  world.res.rng = opts.rng;
  world.res.character = character;

  world.res.roamers = spawnRoamers(world);
  arrangeNeighborhood(world);
  world.res.outdoors = createOutdoors(world);
  world.res.swarm = createSwarm(world);
  registerLogicSystems(world);
  return world;
}


/** Fold the character's trait and the colony's Skills into multipliers. */
export function computeMods(character: OffspringCard, colony: Colony): Mods {
  const trait = (id: TraitId): boolean => character.trait === id;
  const skill = (id: string): boolean => colony.skills.has(id);
  return {
    maxEnergy: (skill("rapidDevelopment") ? 85 : 100) * (trait("vital") ? 1.25 : 1),
    speedMod: 1 + (trait("swift") ? 0.2 : 0),
    feedRateMod: (skill("deepDrill") ? 1.3 : 1) * (trait("drinker") ? 1.25 : 1),
    stealthMod: (skill("stealthFlight") ? 0.65 : 1) * (trait("ghost") ? 0.6 : 1) * (hasMutation(character, "wings") ? 1.25 : 1),
    windMod: (skill("drugResistance") ? 0.5 : 1) * (trait("tough") ? 0.7 : 1) * (hasMutation(character, "wings") ? 0.3 : 1),
    sharpMod: 1 + (trait("sharp") ? 0.3 : 0),
    senseMod: 1 + (skill("keenSense") ? 0.5 : 0),
  };
}

export type NightResult =
  | { kind: "survived"; brood: OffspringCard[]; spotCeiling: SpotQuality }
  | { kind: "swatted"; collapsed: boolean }
  | { kind: "starved"; collapsed: boolean }
  | { kind: "mated"; sp: number; collapsed: boolean }
  | { kind: "lostInWater"; collapsed: boolean }
  | { kind: "lostOutside"; cause: string; collapsed: boolean }
  | { kind: "rested" };

/** Close the Night and apply every colony consequence. */
export function finishNight(world: NightWorld, colony: Colony): NightResult {
  const { night, character, conditions } = world.res;
  const d = colony.dynasty;
  if (night.outcome !== "lostInWater") {
    const entry = remember(colony, character);
    if (night.outcome === "alive") entry.nights++;
    entry.blood += night.blood;
    d.blood += night.blood;
    if (night.fedOnHuman && ++d.humanFeeds === 2) {
      report(colony, "The human pulled up a blanket. Look for the exposed face.");
    }
    if (night.blood >= 2) adapt(colony, "reservoir", 1);
    if (!d.adapted && night.outcome === "alive" && night.outsideSeconds > 0 && (conditions.gusts || conditions.rain)) {
      d.adapted = true;
      report(colony, conditions.rain ? "Survived the rain." : "Survived the gusts.");
    }
  }
  const result = settleNight(world, colony);
  if (night.outcome !== "lostInWater") resolveSeason(colony);
  return result;
}

function settleNight(world: NightWorld, colony: Colony): NightResult {
  const { night, rng, character } = world.res;
  const d = colony.dynasty;
  if (night.outcome === "lostOutside") {
    const cause = night.hazard!;
    recordDeath(colony, character, cause);
    return { kind: "lostOutside", cause, ...killMosquito(colony) };
  }
  if (night.outcome === "swatted" || night.outcome === "starved" || night.outcome === "lostInWater") {
    recordDeath(colony, character, { swatted: "Swat", starved: "Energy depleted", lostInWater: "Lost in water" }[night.outcome]);
    const { collapsed } = killMosquito(colony);
    return { kind: night.outcome, collapsed };
  }
  if (night.outcome === "mated") {
    const precision = night.courtship.timeTotal > 0 ? night.courtship.timeWithin / night.courtship.timeTotal : 0;
    const sp = 2 + Math.floor(precision * 2);
    gainSkillPoints(colony, sp);
    d.courtships++;
    adapt(colony, "kinship", 1);
    recordDeath(colony, character, "Courtship");
    const { collapsed } = killMosquito(colony);
    return { kind: "mated", sp, collapsed };
  }
  returnToRoster(colony, restingAdult(world));
  if (!night.eggSpot) return { kind: "rested" };
  const ceiling = EGG_SPOTS[night.eggSpot].quality;
  const brood = drawBrood({ habitat: night.eggSpot, blood: night.blood, capacity: night.capacity, ceiling, rng });
  d.occupied[night.eggSpot] = colony.night;
  if (night.eggSpot === "barrel" || night.eggSpot === "tire") d.dispersed = true;
  d.feedingRuns++;
  if (night.eggSpot === "glass") d.glassUses++;
  inherit(d, character, brood, rng);
  colony.brood = brood;
  return { kind: "survived", brood, spotCeiling: ceiling };
}

/** If no perch was chosen, shelter below a nearby leaf until next dusk. */
export function restingAdult(world: NightWorld): OffspringCard {
  const { character, night } = world.res;
  if (night.rest) return { ...character, rest: night.rest };
  const { pos, mosquito } = playerState(world)!;
  const rest = { ...pos, yaw: mosquito.yaw, pitch: mosquito.pitch };
  if (!indoors(pos)) {
    let nearest = Infinity;
    for (const { center, size } of LEAVES) {
      const distance = (center.x - pos.x) ** 2 + (center.z - pos.z) ** 2;
      if (distance < nearest) {
        rest.x = center.x;
        rest.y = center.y - size.y / 2 - 0.06;
        rest.z = center.z;
        nearest = distance;
      }
    }
  }
  return { ...character, rest };
}

