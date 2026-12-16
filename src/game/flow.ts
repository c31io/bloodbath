import { World } from "../ecs/ecs.js";
import { drawBrood } from "../domain/brood.js";
import {
  gainSkillPoints,
  killMosquito,
  returnToRoster,
  type Colony,
} from "../domain/colony.js";
import type { OffspringCard, SpotQuality, TraitId } from "../domain/types.js";
import { BEDROOM, EGG_SPOTS } from "./bedroom.js";
import { awaken } from "./life.js";
import { buildBedroom } from "./spawn.js";
import { makePlume, type Mosquito, type Mods } from "./components.js";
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

/** Build a fresh Night world: Bedroom, playable mosquito, female NPC for males. */
export function startNight(colony: Colony, character: OffspringCard, opts: StartNightOpts): NightWorld {
  const world = new World<NightResources>();
  buildBedroom(world);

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
    yaw: rest?.yaw ?? Math.atan2(pos.x, pos.z),
    pitch: rest?.pitch ?? 0.12,
    roll: 0,
    ...mods,
  };
  world.add(player, "mosquito", mosquito);
  world.add(player, "player", {});

  if (character.sex === "male") {
    const female = world.entity();
    world.add(female, "pos", { ...BEDROOM.femaleCenter.anchor });
    world.add(female, "femalePath", { t: 0 });
    world.add(female, "plume", makePlume(BEDROOM.femaleCenter.anchor, 0.8));
  }

  world.res.life = rest ? null : awaken(character.habitat, colony.skills.has("rapidDevelopment"));
  world.res.input = opts.input ?? nightInput();
  world.res.night = {
    sex: character.sex,
    action: null,
    blood: 0,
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

  registerLogicSystems(world);
  return world;
}


/** Fold the character's trait and the colony's Skills into multipliers. */
export function computeMods(character: OffspringCard, colony: Colony): Mods {
  const trait = (id: TraitId): boolean => character.trait === id;
  const skill = (id: string): boolean => colony.skills.has(id);
  return {
    maxEnergy: 100 * (trait("vital") ? 1.25 : 1),
    speedMod: 1 + (trait("swift") ? 0.2 : 0),
    feedRateMod: (skill("deepDrill") ? 1.3 : 1) * (trait("drinker") ? 1.25 : 1),
    stealthMod: (skill("stealthFlight") ? 0.65 : 1) * (trait("ghost") ? 0.6 : 1),
    windMod: (skill("drugResistance") ? 0.5 : 1) * (trait("tough") ? 0.7 : 1),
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
  | { kind: "rested" };

/** Close the Night and apply every colony consequence. */
export function finishNight(world: NightWorld, colony: Colony): NightResult {
  const { night, rng } = world.res;
  if (night.outcome === "swatted" || night.outcome === "starved" || night.outcome === "lostInWater") {
    const { collapsed } = killMosquito(colony);
    return { kind: night.outcome, collapsed };
  }
  if (night.outcome === "mated") {
    const precision = night.courtship.timeTotal > 0 ? night.courtship.timeWithin / night.courtship.timeTotal : 0;
    const sp = 2 + Math.floor(precision * 2);
    gainSkillPoints(colony, sp);
    const { collapsed } = killMosquito(colony);
    return { kind: "mated", sp, collapsed };
  }
  returnToRoster(colony, restingAdult(world));
  if (!night.eggSpot) return { kind: "rested" };
  const ceiling = EGG_SPOTS[night.eggSpot].quality;
  const brood = drawBrood({ habitat: night.eggSpot, blood: night.blood, ceiling, rng });
  colony.brood = brood;
  return { kind: "survived", brood, spotCeiling: ceiling };
}

/** At dawn, use the last perch, or settle near the final position if still flying. */
export function restingAdult(world: NightWorld): OffspringCard {
  const { character, night } = world.res;
  const { pos, mosquito } = playerState(world)!;
  return { ...character, rest: night.rest ?? { ...pos, yaw: mosquito.yaw, pitch: mosquito.pitch } };
}

