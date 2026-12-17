import { afterEach, describe, expect, it, vi } from "vitest";
import { FOUNDER_CARD, gainSkillPoints, newColony, nextCharacter, promoteOffspring, purchaseSkill } from "../domain/colony.js";
import { SKILL_CATALOG } from "../domain/skills.js";
import type { HabitatId } from "../domain/types.js";
import { loadColony, saveColony } from "../persist.js";
import { EGG_SPOTS } from "./bedroom.js";
import { insideSolid } from "./collision.js";
import { inFlight } from "./flight.fixture.js";
import { finishNight, startNight } from "./flow.js";
import { DAWN_SECONDS, playerState, type NightWorld } from "./night.js";

const rng = () => 0.5;
function swimFor(w: NightWorld, seconds: number) {
  for (let frame = 0; frame < Math.round(seconds * 20); frame++) w.update(0.05);
}

function hatch(habitat: HabitatId) {
  const colony = newColony();
  if (habitat === "puddle") colony.night = 4;
  const w = startNight(colony, { ...FOUNDER_CARD, habitat }, { rng });
  swimFor(w, 4.1);
  w.res.input.interactPressed = true;
  w.update(0.05);
  return w;
}

describe("from egg to first flight", () => {
  it.each(["female", "male"] as const)("grows a %s through four instars, then waits for a fresh takeoff press", (sex) => {
    const colony = newColony();
    if (sex === "male") {
      gainSkillPoints(colony, 4);
      purchaseSkill(colony, SKILL_CATALOG.rapidDevelopment);
    }
    const w = startNight(colony, { ...FOUNDER_CARD, sex }, { rng });
    const { input, life, night } = w.res;
    const p = playerState(w)!;
    input.interactPressed = true;
    swimFor(w, 4.1);
    expect(life!.phase).toBe("egg");
    input.interactPressed = true;
    w.update(0.05);
    expect(life!.phase).toBe("larva");
    const stages = new Set<number>();
    // Swim to actual meals, coming up for air between dives. Never alter growth state.
    const duration = sex === "male" ? 0.5 : 1;
    let breathing = false;
    let larvalFrames = 0;
    while (larvalFrames < 1200 && life!.phase === "larva") {
      larvalFrames++;
      stages.add(life!.instar);
      if (life!.air < 0.35) breathing = true;
      if (life!.air === 1) breathing = false;
      const food = life!.food.find(f => f.x === 8)!;
      const depth = breathing || life!.eaten >= life!.needed ? 0 : food.y;
      input.down = life!.y < depth;
      input.up = !input.down;
      w.update(0.05);
    }
    expect([...stages]).toEqual([1, 2, 3, 4]);
    expect(life!.phase).toBe("pupa");
    // The ascent after the last required meal can cross another food particle.
    expect(life!.needed).toBe(12 * duration);
    expect(life!.eaten).toBeGreaterThanOrEqual(life!.needed);
    expect(larvalFrames / 20).toBeCloseTo(32 * duration, 0);
    input.down = input.up = false;
    swimFor(w, 12 * duration + 0.1);
    expect(life!.phase).toBe("emergence");
    input.spacePressed = input.up = true;
    swimFor(w, 7 * duration + 0.2);
    expect(w.res.life?.progress).toBe(1);
    expect(night.dawn).toBe(DAWN_SECONDS);
    expect(p.mosquito.energy).toBe(p.mosquito.maxEnergy);
    expect(night.courtship.active).toBe(false);
    expect(night.action).toBeNull();
    input.spacePressed = true;
    w.update(0.05);
    expect(w.res.life).toBeNull();
    expect(p.vel.y).toBeGreaterThan(0);
    expect(p.pos.x).toBe(EGG_SPOTS.pond.anchor.x);
    expect(p.pos.z).toBe(EGG_SPOTS.pond.anchor.z);
    w.update(0.05);
    expect(night.dawn).toBeLessThan(DAWN_SECONDS);
    expect(w.query("femalePath").length).toBe(sex === "male" ? 1 : 0);
  });

  it("requires food as well as time, and running out of air can cause Dynasty Collapse", () => {
    const w = hatch("glass");
    swimFor(w, 35);
    expect(w.res.life?.phase).toBe("larva");
    w.res.input.down = true;
    swimFor(w, 16);
    const colony = w.res.colony;
    expect(finishNight(w, colony)).toEqual({ kind: "lostInWater", collapsed: true });
    const next = startNight(colony, nextCharacter(colony), { rng });
    expect(next.res.life?.phase).toBe("egg");
    expect(colony.population).toBe(1);
  });

  it("lets a pupa dive under a disturbance, float back and emerge only at the surface", () => {
    const w = hatch("glass");
    const life = w.res.life!;
    Object.assign(life, { phase: "pupa", age: 11, warning: 1 });
    w.res.input.brake = true;
    swimFor(w, 1.2);
    expect(life.health).toBe(1);
    expect(life.phase).toBe("pupa");
    w.res.input.brake = false;
    swimFor(w, 4);
    expect(life.phase).toBe("emergence");
  });
});

describe("the mother's Egg Spot", () => {
  afterEach(() => vi.unstubAllGlobals());
  it.each(Object.keys(EGG_SPOTS) as HabitatId[])("carries the %s through the Brood, selection, save and first flight", (habitat) => {
    const saved = new Map<string, string>();
    vi.stubGlobal("localStorage", { setItem: saved.set.bind(saved), getItem: saved.get.bind(saved) });
    const colony = newColony();
    if (habitat === "puddle") colony.night = 3;
    const w = inFlight(colony, FOUNDER_CARD, { rng });
    const p = playerState(w)!;
    const { anchor } = EGG_SPOTS[habitat];
    Object.assign(p.pos, anchor, { y: anchor.y + 0.12 });
    w.update(0.01);
    expect(w.res.night.action?.kind).not.toBe("eggs");
    w.res.night.blood = 1;
    w.res.input.interactPressed = true;
    w.update(0.02);
    expect(w.res.night.eggSpot).toBe(habitat);
    finishNight(w, colony);
    saveColony(colony);
    const savedColony = loadColony()!;
    const chosen = savedColony.brood![1]!;
    promoteOffspring(savedColony, chosen);
    saveColony(savedColony, chosen);
    const loaded = loadColony()!;
    expect(loaded.population).toBe(2);
    expect(loaded.brood).toBeNull();
    const child = startNight(loaded, nextCharacter(loaded), { rng });
    expect(child.res.life?.habitat).toBe(habitat);
    expect(child.res.life?.phase).toBe("egg");
    Object.assign(child.res.life!, { phase: "emergence", age: 8 });
    child.res.input.spacePressed = true;
    child.update(0.05);
    const launch = playerState(child)!;
    expect(launch.pos).toMatchObject({ x: anchor.x, z: anchor.z });
    expect(launch.pos.y).toBeGreaterThan(anchor.y);
    expect(insideSolid(launch.pos)).toBe(false);
    expect(loaded.roster[0]!.rest).toBeDefined();
  });

  it("restores a previous furniture perch without hatching again, even after flying away", () => {
    const colony = newColony();
    const w = inFlight(colony, FOUNDER_CARD, { rng });
    const p = playerState(w)!;
    Object.assign(p.pos, { x: -1.95, y: 0.85, z: -1.3 });
    w.res.input.interactPressed = true;
    w.update(0.05);
    const rest = { ...p.pos };
    w.res.input.spacePressed = true;
    swimFor(w, 0.5);
    expect(p.pos.y).toBeGreaterThan(rest.y);
    finishNight(w, colony);
    const next = startNight(colony, nextCharacter(colony), { rng });
    expect(next.res.life).toBeNull();
    const returning = playerState(next)!;
    expect(returning.mosquito.landedOn).not.toBeNull();
    expect(returning.pos).toEqual(rest);
  });

  it("lets swimmers cross the pool against the filter by diving into the return flow", () => {
    const w = hatch("pool");
    const life = w.res.life!;
    swimFor(w, 0.8);
    expect(life.x).toBeGreaterThan(8);
    w.res.input.down = true;
    swimFor(w, 1.8);
    const deep = life.x;
    swimFor(w, 0.8);
    expect(life.x).toBeLessThan(deep);
  });

  it("shelters pond hatchlings while rain, birds and tire predators threaten other broods", () => {
    const pond = hatch("pond");
    const rain = hatch("puddle");
    const birds = hatch("birdbath");
    for (const w of [pond, rain, birds]) swimFor(w, 6.1);
    expect(pond.res.life!.health).toBe(1);
    expect(rain.res.life!.health).toBeLessThan(1);
    expect(birds.res.life!.health).toBe(1);
    swimFor(birds, 2);
    expect(birds.res.life!.health).toBeLessThan(1);
    const tire = hatch("tire");
    const life = tire.res.life!;
    Object.assign(life, { x: life.predator!.x, y: life.predator!.y });
    tire.update(0.02);
    expect(life.health).toBeLessThan(1);
  });

  it("makes scarcity, competition, disturbances, predators and currents affect play", () => {
    const sheltered = hatch("vase");
    expect(sheltered.res.life!.food.length).toBeGreaterThan(hatch("glass").res.life!.food.length);
    const competition = hatch("saucer");
    const food = competition.res.life!.food[0]!;
    const previous = { ...food };
    swimFor(competition, 2);
    expect(food).not.toEqual(previous);
    expect(competition.res.life!.eaten).toBe(0);
    const bowl = hatch("bowl");
    swimFor(bowl, 6.1);
    swimFor(sheltered, 6.1);
    expect(bowl.res.life!.health).toBeLessThan(sheltered.res.life!.health);
    const drain = hatch("drain");
    const life = drain.res.life!;
    swimFor(drain, 1);
    expect(life.x).toBeGreaterThan(8);
    Object.assign(life, { x: life.predator!.x, y: life.predator!.y });
    drain.update(0.02);
    expect(life.health).toBeLessThan(1);
  });
});
