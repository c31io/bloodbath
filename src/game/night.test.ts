import { describe, expect, it } from "vitest";
import {
  FOUNDER_CARD,
  newColony,
  nextCharacter,
  promoteOffspring,
  returnToRoster,
  type Colony,
} from "../domain/colony.js";
import { drawBrood } from "../domain/brood.js";
import type { OffspringCard } from "../domain/types.js";
import type { NightResult } from "./flow.js";
import type { NightWorld } from "./night.js";
import { finishNight, startNight } from "./flow.js";
import { inFlight } from "./flight.fixture.js";
import type { Host } from "./components.js";
import { Tutorial } from "./tutorial.js";
import {
  eggSpotWithQuality,
  findFirst,
  hostOfKind,
  hostStateOf,
  mosquitoOf,
  nightInput,
  playerId,
  playerState,
  posOf,
  tickWorld,
} from "./night.js";

const FAIR_RNG = () => 0.5;
function freshFemaleNight(colony: Colony = newColony()): NightWorld {
  return inFlight(colony, FOUNDER_CARD, { rng: FAIR_RNG, worldScale: 1 });
}

/** Land on the human and drink for a while. */
function feed(world: NightWorld, seconds: number, held = true): void {
  const player = playerId(world);
  const human = hostOfKind(world, "human");
  Object.assign(posOf(world, player), posOf(world, human));
  world.res.input.interactPressed = true; // land
  tickWorld(world, 0.05);
  world.res.input.interactHeld = held; // drink while held
  tickWorld(world, seconds);
}

function takeOff(world: NightWorld): void {
  world.res.input.interactHeld = false;
  world.res.input.spacePressed = true;
  tickWorld(world, 0.05);
  world.res.input.spacePressed = false;
}

function layAtRoyalSpot(world: NightWorld): void {
  takeOff(world);
  const player = playerId(world);
  Object.assign(posOf(world, player), posOf(world, eggSpotWithQuality(world, "royal")));
  world.res.input.interactPressed = true;
  tickWorld(world, 0.1);
}

describe("input routing", () => {
  it("runs the Night on the caller's live input object", () => {
    const external = nightInput();
    const world = startNight(newColony(), FOUNDER_CARD, { rng: FAIR_RNG, input: external });
    expect(world.res.input).toBe(external);
    external.interactPressed = true;
    expect(world.res.input.interactPressed).toBe(true);
  });
});

describe("flight and guidance", () => {
  it("strafes relative to yaw and brakes even with thrust still held", () => {
    const world = freshFemaleNight();
    const p = playerState(world)!;
    Object.assign(p.pos, { x: 0, y: 1, z: 1 });
    p.mosquito.yaw = Math.PI / 2;
    world.res.input.right = true;
    for (let i = 0; i < 10; i++) tickWorld(world, 0.05);
    expect(p.vel.z).toBeLessThan(-0.5);
    world.res.input.brake = true;
    tickWorld(world, 0.05);
    expect(Math.abs(p.vel.z)).toBeLessThan(0.1);
    Object.assign(world.res.input, { brake: false, right: false, left: true });
    for (let i = 0; i < 10; i++) tickWorld(world, 0.05);
    expect(p.vel.z).toBeGreaterThan(0.5);
  });

  it("slows approaches to furniture without limiting boost", () => {
    const approach = (boost: boolean) => {
      const world = freshFemaleNight();
      const p = playerState(world)!;
      Object.assign(p.pos, { x: -1.65, y: 0.5, z: -1.3 });
      p.vel.x = -1;
      world.res.input.boost = boost;
      tickWorld(world, 1 / 60);
      return -p.vel.x;
    };
    expect(approach(false)).toBeLessThan(0.6);
    expect(approach(true)).toBeGreaterThan(0.9);
  });

  it("guides steering, flight, a Host, and the Egg Spot across consumed input edges", () => {
    const world = freshFemaleNight();
    const tutorial = new Tutorial();
    const { input } = world.res;
    expect(tutorial.hint(world)).toContain("steer");
    input.mouseDX = 120;
    tutorial.observe(input);
    tickWorld(world, 0.02);
    expect(input.mouseDX).toBe(0);
    expect(tutorial.hint(world)).toContain("strafe");
    input.forward = true;
    tutorial.observe(input);
    tickWorld(world, 0.02);
    expect(tutorial.hint(world)).toContain("CO2");
    input.forward = false;
    feed(world, 1);
    expect(tutorial.hint(world)).toContain("Suspicion");
    takeOff(world);
    Object.assign(posOf(world, playerId(world)), { x: 0, y: 1, z: 1 });
    tickWorld(world, 0.5);
    expect(tutorial.hint(world)).toContain("ripples");
  });

  it("previews and lands on an angled approach rather than straight below", () => {
    const world = freshFemaleNight();
    const p = playerState(world)!;
    Object.assign(p.pos, { x: 2.2, y: 0.8, z: 0.4 });
    p.mosquito.yaw = Math.PI / 2;
    p.mosquito.pitch = -Math.PI / 4;
    tickWorld(world, 0.01);
    const choice = world.res.night.action;
    if (choice?.kind !== "host") throw new Error("Expected an aimed Host");
    expect(choice.point.x).toBeLessThan(2.05);
    expect(p.pos.x - choice.point.x).toBeCloseTo(p.pos.y - choice.point.y);
    world.res.input.interactPressed = true;
    tickWorld(world, 0.01);
    expect(p.pos.x).toBeCloseTo(choice.point.x);
    expect(p.mosquito.landedOn).toBe(choice.id);
  });

  it("uses the indicated contact even if momentum would carry it out of reach", () => {
    const world = freshFemaleNight();
    const p = playerState(world)!;
    Object.assign(p.pos, { x: 2.2, y: 1.16, z: 0.4 });
    tickWorld(world, 0.01);
    const choice = world.res.night.action;
    if (choice?.kind !== "host") throw new Error("Expected a Host in reach");
    p.vel.y = 1.8;
    world.res.input.interactPressed = true;
    tickWorld(world, 0.05);
    expect(p.mosquito.landedOn).toBe(choice.id);
    expect(p.pos.y).toBeCloseTo(choice.point.y + 0.06 * choice.normal.y);
    expect(world.res.night.action).toBeNull();
  });
});

describe("edge flags", () => {
  it("clears every one-frame input edge at end of tick, whoever set it", () => {
    const world = freshFemaleNight();
    const input = world.res.input;
    input.interactPressed = true;
    input.spacePressed = true;
    input.mouseDX = 42;
    input.mouseDY = -7;
    tickWorld(world, 0.05);
    expect(input.interactPressed).toBe(false);
    expect(input.spacePressed).toBe(false);
    expect(input.mouseDX).toBe(0);
    expect(input.mouseDY).toBe(0);
  });

  it("counts sips monotonically: the audio hook needs no clear", () => {
    const world = freshFemaleNight();
    feed(world, 1); // landed, not sipping
    takeOff(world);
    const plant = findFirst(world, "plant");
    Object.assign(posOf(world, playerId(world)), posOf(world, plant));
    const input = world.res.input;
    input.interactPressed = true;
    tickWorld(world, 0.1);
    expect(world.res.night.sips).toBe(1);
    input.interactPressed = true;
    tickWorld(world, 0.1);
    expect(world.res.night.sips).toBe(2);
  });
});

describe("a female Night", () => {
  it("pays blood and Energy while drinking, and the Host stirs", () => {
    const world = freshFemaleNight();
    feed(world, 2);
    expect(world.res.night.blood).toBeCloseTo(0.7);
    expect(mosquitoOf(world, playerId(world)).energy).toBeGreaterThan(96);
    expect(hostStateOf(world, hostOfKind(world, "human")).suspicion).toBeGreaterThan(5);
  });

  it("lets suspicion decay between bursts, so a careful feeder never gets swatted", () => {
    const world = freshFemaleNight();
    for (let i = 0; i < 6; i++) {
      feed(world, 1);
      takeOff(world);
      const p = playerState(world)!;
      Object.assign(p.pos, { x: -1.95, y: 0.85, z: -1.3 });
      world.res.input.interactPressed = true;
      tickWorld(world, 0.05);
      expect(p.mosquito.landedOn).not.toBeNull();
      tickWorld(world, 8);
      expect(hostStateOf(world, hostOfKind(world, "human")).suspicion).toBe(0);
      takeOff(world);
    }
    expect(hostStateOf(world, hostOfKind(world, "human")).stage).not.toBe("hunting");
  });

  it("ends at an Egg Spot: laying sets the Brood's rarity ceiling", () => {
    const world = freshFemaleNight();
    feed(world, 1.6);
    layAtRoyalSpot(world);
    expect(world.res.night.eggSpot).toBe("bowl");
    const result = finishNight(world, world.res.colony);
    expect(result.kind).toBe("survived");
    if (result.kind === "survived") {
      expect(result.brood.length).toBeGreaterThanOrEqual(2);
      expect(result.spotCeiling).toBe("royal");
    }
  });

  it("picking a card grows the colony", () => {
    const world = freshFemaleNight();
    const colony = world.res.colony;
    feed(world, 1.6);
    layAtRoyalSpot(world);
    const result = finishNight(world, colony);
    if (result.kind !== "survived") throw new Error("expected a survived night");
    const card = result.brood[0]!;
    promoteOffspring(colony, card);
    expect(colony.population).toBe(2);
    // the picked card is now being played: it is not in the roster
    expect(colony.roster).not.toContain(card);
  });
});

describe("a greedy feeder", () => {
  it.each(["human", "cat"] as const)("warns before the %s Swats with blood still available at ordinary Mosquito Time", (kind) => {
    const world = inFlight(newColony(), FOUNDER_CARD, { rng: FAIR_RNG });
    const id = hostOfKind(world, kind);
    const host = world.get<Host>(id, "host")!;
    Object.assign(posOf(world, playerId(world)), kind === "human"
      ? { x: 2.2, y: 1.05, z: 0.4 } : { x: -1.5, y: 0.3, z: 1.9 });
    world.res.input.interactPressed = world.res.input.interactHeld = true;
    let warning = 0;
    for (let i = 0; i < 160 && world.res.night.outcome === "alive"; i++) {
      tickWorld(world, 0.05);
      if (host.state.stage === "hunting") warning += 0.05;
    }
    expect(warning).toBeGreaterThanOrEqual(1);
    expect(world.res.night.outcome).toBe("swatted");
    expect(host.pool.remaining).toBeGreaterThan(0);
  });

  it("lets a last-moment takeoff escape a committed Swat", () => {
    const world = freshFemaleNight();
    const host = hostStateOf(world, hostOfKind(world, "human"));
    feed(world, 2.2);
    expect(host.stage).toBe("hunting");
    takeOff(world);
    tickWorld(world, 0.1);
    expect(host.hasSwatted).toBe(true);
    expect(world.res.night.outcome).toBe("alive");
    expect(playerState(world)!.mosquito.landedOn).toBeNull();
  });

  it("gets swatted; with no other colony member the dynasty collapses", () => {
    const world = freshFemaleNight();
    const colony = world.res.colony;
    feed(world, 30); // 6/s rise, never backs off
    const result = finishNight(world, colony);
    expect(result.kind).toBe("swatted");
    if (result.kind === "swatted") expect(result.collapsed).toBe(true);
    expect(colony.population).toBe(1); // fresh colony
    expect(colony.generation).toBe(2);
  });
});

describe("a male Night", () => {
  it("Nectar decays per plant; a won Courtship pays SP and spends the male", () => {
    const colony = newColony();
    // a second colony member, so the male's death doesn't collapse the dynasty
    colony.population = 2; // a second colony member so the male's death doesn't collapse
    returnToRoster(colony, { ...FOUNDER_CARD, id: "spare", name: "Aedes" });
    const world = inFlight(colony, { ...FOUNDER_CARD, sex: "male" }, { rng: FAIR_RNG, worldScale: 1 });
    const player = playerId(world);
    const input = world.res.input;

    Object.assign(posOf(world, player), posOf(world, findFirst(world, "plant")));
    const gains: number[] = [];
    for (let i = 0; i < 3; i++) {
      mosquitoOf(world, player).energy = 10;
      input.interactPressed = true;
      tickWorld(world, 0.1);
      input.interactPressed = false;
      tickWorld(world, 0.1);
      gains.push(mosquitoOf(world, player).energy - 10);
    }
    // passive drain during each 0.1s tick shaves a hair off each gain
    expect(gains[0]).toBeCloseTo(25, 0);
    expect(gains[1]).toBeCloseTo(20, 0);
    expect(gains[2]).toBeCloseTo(16, 0);

    // courtship: ride the female's path, resonance fills to 100
    mosquitoOf(world, player).energy = 100;
    const female = findFirst(world, "femalePath");
    for (let i = 0; i < 600 && world.res.night.courtship.resonance < 100; i++) {
      Object.assign(posOf(world, player), posOf(world, female));
      tickWorld(world, 0.1);
    }
    expect(world.res.night.courtship.resonance).toBeGreaterThanOrEqual(100);

    const spBefore = colony.sp;
    const result = finishNight(world, colony);
    expect(result.kind).toBe("mated");
    if (result.kind === "mated") expect(result.sp).toBeGreaterThanOrEqual(2);
    expect(colony.sp).toBeGreaterThan(spBefore);
    expect(colony.population).toBe(1); // 2 -> 1: the male is spent
  });
});

describe("starvation", () => {
  it("kills a mosquito whose Energy stays at zero", () => {
    const world = freshFemaleNight();
    const colony = world.res.colony;
    mosquitoOf(world, playerId(world)).energy = 0.01;
    tickWorld(world, 5);
    const result = finishNight(world, colony);
    expect(result.kind).toBe("starved");
    expect(colony.population).toBe(1); // collapsed and re-founded
    expect(colony.generation).toBe(2);
  });
});

describe("dawn", () => {
  it("returns an adult without a Brood if no eggs were laid", () => {
    const world = freshFemaleNight();
    const colony = world.res.colony;
    for (let i = 0; i < 40 && world.res.night.dawn > 0; i++) tickWorld(world, 10);
    const result = finishNight(world, colony);
    expect(result.kind).toBe("rested");
    expect(colony.brood).toBeNull();
    const next = startNight(colony, nextCharacter(colony), { rng: FAIR_RNG });
    expect(next.res.life).toBeNull();
    expect(playerState(next)!.mosquito.landedOn).not.toBeNull();
  });
});

describe("colony sequencing", () => {
  it("plays the oldest rostered card next; an empty roster re-founds", () => {
    const colony = newColony();
    const card: OffspringCard = { ...FOUNDER_CARD, id: "x", name: "Aedes", sex: "male" };
    returnToRoster(colony, card);
    expect(nextCharacter(colony)).toBe(card);
    expect(nextCharacter(colony)).toEqual(FOUNDER_CARD);
  });

  it("a brood drawn from real blood never runs dry of cards", () => {
    const brood = drawBrood({ habitat: "vase", blood: 3, ceiling: "royal", rng: FAIR_RNG });
    expect(brood.length).toBeGreaterThan(1);
  });
});

// Exhaustiveness guard: every NightResult kind must stay represented.
const _guard: Record<NightResult["kind"], true> = {
  survived: true,
  swatted: true,
  starved: true,
  mated: true,
  rested: true,
  lostOutside: true,
  lostInWater: true,
};
void _guard;
