import type { World } from "../ecs/ecs.js";
import type { Colony } from "../domain/colony.js";
import type { HabitatId, OffspringCard, Rest, Sex, SpotQuality } from "../domain/types.js";
import type { Life } from "./life.js";
import type { Conditions } from "./conditions.js";
import type { Outdoors } from "./outdoors.js";
import type { Roamer } from "./roamers.js";
import type { Territory } from "../domain/territory.js";
import type { Swarm } from "./swarm.js";
import type { HostKind, HostState } from "../domain/suspicion.js";
import type { Host, Mosquito, Pos } from "./components.js";

/** One run of the game: a single mosquito, dusk to dawn. */
export const DAWN_SECONDS = 180;

/** Raw per-frame player intent. Edge fields are cleared at end of frame. */
export interface NightInput {
  mouseDX: number;
  mouseDY: number;
  forward: boolean;
  left: boolean;
  right: boolean;
  brake: boolean;
  boost: boolean;
  up: boolean;
  down: boolean;
  interactPressed: boolean;
  interactHeld: boolean;
  spacePressed: boolean;
  restPressed: boolean;
}

export function nightInput(): NightInput {
  return {
    mouseDX: 0, mouseDY: 0, forward: false, left: false, right: false, brake: false,
    boost: false, up: false, down: false, interactPressed: false, interactHeld: false, spacePressed: false, restPressed: false,
  };
}

export interface CourtshipState {
  active: boolean;
  resonance: number;
  within: boolean;
  timeWithin: number;
  timeTotal: number;
}

/** The click choice shown to the player, including the contact on the model
 * and (for landing) the separate eye position clear of the surface. */
export type NightAction = { id: number; point: Pos; normal: Pos } & (
  | { kind: "host" | "perch"; eye: Pos }
  | { kind: "nectar" }
  | { kind: "eggs" }
);

export interface NightState {
  sex: Sex;
  action: NightAction | null;
  blood: number;
  capacity: number;
  fedOnHuman: boolean;
  spraying: boolean;
  territory: Territory;
  outsideSeconds: number;
  hazard: string | null;
  eggSpot: HabitatId | null;
  rest: Rest | null;
  /** count of Nectar sips so far this Night (audio hooks compare against their own cursor) */
  sips: number;
  courtship: CourtshipState;
  outcome: "alive" | "swatted" | "starved" | "mated" | "lostInWater" | "lostOutside";
  dawn: number;
  /** Mosquito Time: how slow the world moves relative to the player. */
  worldScale: number;
}

/** The Night's singletons, typed on World.res — no casts. */
export interface NightResources {
  conditions: Conditions;
  swarm: Swarm;
  roamers: Roamer[];
  outdoors: Outdoors;
  /** Before first flight only. Dawn and adult systems wait for emergence. */
  life: Life | null;
  input: NightInput;
  night: NightState;
  colony: Colony;
  rng: () => number;
  character: OffspringCard;
}

export type NightWorld = World<NightResources>;

/** The player, if alive this tick: entity, mosquito, position, velocity. */
export interface PlayerRef {
  player: number;
  mosquito: Mosquito;
  pos: Pos;
  vel: Pos;
}

/** The canonical "find the player" read — every consumer of a live Night starts here. */
export function playerState(world: NightWorld): PlayerRef | null {
  const player = world.query("player")[0];
  if (player === undefined) return null;
  const mosquito = world.get<Mosquito>(player, "mosquito")!;
  if (!mosquito.alive) return null;
  return {
    player,
    mosquito,
    pos: world.get<Pos>(player, "pos")!,
    vel: world.get<Pos>(player, "vel")!,
  };
}

/** Rest skips the remaining flight, never an impending Swat or predator. */
export function canRest(world: NightWorld): boolean {
  const { night, outdoors } = world.res;
  if (night.dawn > DAWN_SECONDS - 12 || outdoors.warning) return false;
  const id = playerState(world)?.mosquito.landedOn;
  return id != null && !world.has(id, "host")
    && world.query("host").every(host => hostStateOf(world, host).swatIn === null);
}

export function playerId(world: NightWorld): number {
  return world.query("player")[0]!;
}

export function posOf(world: NightWorld, id: number): Pos {
  return world.get<Pos>(id, "pos")!;
}

export function mosquitoOf(world: NightWorld, id: number): Mosquito {
  return world.get<Mosquito>(id, "mosquito")!;
}

export function hostOfKind(world: NightWorld, kind: HostKind): number {
  for (const id of world.query("host")) {
    if (world.get<Host>(id, "host")!.kind === kind) return id;
  }
  throw new Error(`no ${kind} in this world`);
}

export function hostStateOf(world: NightWorld, hostId: number): HostState {
  return world.get<Host>(hostId, "host")!.state;
}

export function findFirst(world: NightWorld, component: string): number {
  return world.query(component)[0]!;
}

export function eggSpotWithQuality(world: NightWorld, quality: SpotQuality): number {
  for (const id of world.query("eggSpot")) {
    if (world.get<{ quality: SpotQuality }>(id, "eggSpot")!.quality === quality) return id;
  }
  throw new Error(`no ${quality} egg spot`);
}

/** Advance the headless simulation by dt seconds. */
export function tickWorld(world: NightWorld, dt: number): void {
  world.update(dt);
}

/** Declared writer for Mosquito Time (the debug dial). */
export function setWorldScale(world: NightWorld, scale: number): void {
  world.res.night.worldScale = scale;
}
