import { afterEach, describe, expect, it, vi } from "vitest";
import { FOUNDER_CARD, newColony, nextCharacter, promoteOffspring, restart, type Colony } from "../domain/colony.js";
import { DEADLINE, milestones, objective } from "../domain/dynasty.js";
import { season, settled } from "../domain/territory.js";
import type { HabitatId, OffspringCard } from "../domain/types.js";
import { loadColony, saveColony } from "../persist.js";
import { EGG_SPOTS } from "./bedroom.js";
import { SPRAY } from "./conditions.js";
import { inFlight } from "./flight.fixture.js";
import { finishNight, startNight } from "./flow.js";
import { canRest, DAWN_SECONDS, hostOfKind, hostStateOf, playerState, type NightWorld } from "./night.js";

const rng = () => 0.6;
function adult(c: Colony, who: OffspringCard = nextCharacter(c)): NightWorld {
  const w = inFlight(c, who, { rng });
  playerState(w)!.mosquito.landedOn = null;
  return w;
}

function lay(w: NightWorld, habitat: HabitatId, blood = 1): OffspringCard {
  const { colony, night, input } = w.res;
  night.blood = blood;
  Object.assign(playerState(w)!.pos, EGG_SPOTS[habitat].anchor, { y: EGG_SPOTS[habitat].anchor.y + 0.12 });
  input.interactPressed = true;
  w.update(0.02);
  expect(night.eggSpot).toBe(habitat);
  const result = finishNight(w, colony);
  if (result.kind !== "survived") throw Error("Expected a Brood");
  const chosen = result.brood.find(b => b.sex === "female")!;
  promoteOffspring(colony, chosen);
  return chosen;
}

function feedOnHuman(w: NightWorld) {
  const p = playerState(w)!;
  Object.assign(p.pos, { x: 2.2, y: 1.05, z: 0.4 });
  w.res.input.interactPressed = w.res.input.interactHeld = true;
  w.update(0.05);
  w.update(1.5);
  w.res.input.interactHeld = false;
  w.res.input.spacePressed = true;
  w.update(0.05);
  expect(w.res.night.blood).toBeGreaterThan(0.5);
  return w;
}

function perch(w: NightWorld) {
  Object.assign(playerState(w)!.pos, { x: -1.95, y: 0.85, z: -1.3 });
  w.res.input.interactPressed = true;
  w.update(0.02);
  w.res.night.dawn = DAWN_SECONDS - 12;
  expect(canRest(w)).toBe(true);
  w.res.input.restPressed = true;
  w.update(0.02);
  expect(w.res.night.dawn).toBe(0);
  finishNight(w, w.res.colony);
}

function storage(initial = "") {
  let saved = initial;
  vi.stubGlobal("localStorage", { getItem: () => saved, setItem: (_: string, data: string) => { saved = data; } });
}
afterEach(() => vi.unstubAllGlobals());

describe("the dynasty", () => {
  it("retains family links, selection and a stable forecast across reloads", () => {
    storage();
    let c = newColony();
    const foundress = feedOnHuman(adult(c));
    let played = lay(foundress, "glass", foundress.res.night.blood);
    expect(played).toMatchObject({ generation: 2, motherId: FOUNDER_CARD.id });
    const daughter = feedOnHuman(adult(c, played));
    played = lay(daughter, "bowl", daughter.res.night.blood);
    const wind = adult(c, played);
    expect(wind.res.conditions).toMatchObject({ blanket: true, fan: true, repellent: false });
    for (let i = 0; i < 42; i++) {
      Object.assign(playerState(wind)!.pos, { x: 0, y: 2, z: 0 });
      wind.update(0.05);
    }
    expect(c.dynasty.heritage.wings).toBe(2);
    played = lay(wind, "drain");
    expect(played.mutations).toContain("wings");
    const defended = adult(c, played);
    expect(defended.res.conditions.repellent).toBe(true);
    played = lay(defended, "bowl");
    expect(c.dynasty.peak).toBe(5);
    const forecast = season(c);
    saveColony(c, played);
    c = loadColony()!;
    expect(season(c)).toEqual(forecast);
    expect(c.dynasty.family.at(-1)?.motherId).toBe(played.motherId);
    expect(c.dynasty.feedingRuns).toBe(4);
    expect(settled(c)).toBe(0);
    while (c.night < 13) perch(adult(c));
    expect(c.dynasty.occupied.glass).toBeUndefined();
    expect(c.dynasty.ending).toBeNull();
  });

  it.each([1, 27])("establishes Legacy entirely outdoors starting on Night %i, including the last possible Brood", start => {
    storage();
    const c = newColony();
    c.night = start;
    let played = FOUNDER_CARD;
    for (const habitat of ["pond", "birdbath", "pool", "barrel"] as const) {
      const w = startNight(c, played, { rng });
      expect(w.res.life!.habitat).toBe(played.habitat);
      Object.assign(w.res.life!, { phase: "emergence", age: 8 });
      w.res.input.spacePressed = true;
      w.update(0.05);
      w.update(0.05);
      expect(c.dynasty.emerged).toBe(true);
      if (habitat !== "barrel") {
        played = lay(w, habitat);
        expect(c.dynasty.ending).toBeNull();
        continue;
      }
      expect(objective(c).chapter).toBe("Dispersal");
      Object.assign(playerState(w)!.pos, EGG_SPOTS.barrel.anchor, { y: 1.1 });
      w.res.night.blood = 1;
      w.res.input.interactPressed = true;
      w.update(0.02);
      finishNight(w, c);
      expect(c.dynasty.ending).toBeNull();
      saveColony(c);
    }
    const saved = loadColony()!;
    expect(saved.night).toBe(start + 3);
    promoteOffspring(saved, saved.brood![0]!);
    expect(saved.dynasty.ending).toBe("legacy");
    expect(saved.dynasty.explored).not.toContain("bedroom");
    expect(saved.population).toBe(5);
    expect(saved.roster).toHaveLength(5);
    expect(milestones(saved).every(m => m.complete)).toBe(true);
    expect(saved.endlessUnlocked).toBe(true);
    const endless = restart(saved, true);
    endless.night = DEADLINE;
    perch(adult(endless));
    expect(endless.night).toBe(DEADLINE + 1);
    expect(endless.dynasty.ending).toBeNull();
  });

  it.each([0.35, 0.5])("resolves the last pond Brood before winter at %s ml", blood => {
    const c = newColony();
    c.skills.add("keenSense");
    c.night = DEADLINE;
    const chosen = lay(adult(c), "pond", blood);
    expect(c.dynasty.ending).toBe(blood < 0.5 ? "collapse" : "lastEgg");
    expect(c.dynasty.family.every(a => a.death === "Winter" && a.died === DEADLINE)).toBe(true);
    const next = restart(c, false);
    const egg = nextCharacter(next);
    expect(egg.habitat).toBe("pond");
    expect(egg.id).not.toBe(chosen.id);
    expect(egg.id === FOUNDER_CARD.id).toBe(blood < 0.5);
    expect(next.skills.has("keenSense")).toBe(true);
    expect(next.dynasty.reserve).toBeNull();
    expect(next.night).toBe(1);
    expect(startNight(next, egg, { rng }).res.life?.phase).toBe("egg");
  });

  it("does not let rest bypass a committed Swat, an early perch or winter", () => {
    const c = newColony();
    const w = adult(c);
    Object.assign(playerState(w)!.pos, { x: -1.95, y: 0.85, z: -1.3 });
    w.res.input.interactPressed = true;
    w.update(0.02);
    expect(canRest(w)).toBe(false);
    w.res.night.dawn = 150;
    const host = hostStateOf(w, hostOfKind(w, "human"));
    host.swatIn = 0.2;
    w.res.input.restPressed = true;
    w.update(0.05);
    expect(w.res.night.dawn).toBeGreaterThan(149);
    expect(w.res.input.restPressed).toBe(false);
    host.swatIn = null;
    expect(canRest(w)).toBe(true);
    finishNight(w, c);
    c.night = 30;
    const deadline = startNight(c, nextCharacter(c), { rng });
    deadline.res.night.dawn = 80;
    expect(canRest(deadline)).toBe(true);
    deadline.res.input.restPressed = true;
    deadline.update(0.05);
    finishNight(deadline, c);
    expect(c.dynasty.ending).toBe("collapse");
  });

  it("retains a pre-campaign adult, Skills and Population without inheriting an expired deadline", () => {
    storage(JSON.stringify({ population: 1, night: 51, skills: ["keenSense"], roster: [{ ...FOUNDER_CARD, habitat: undefined }] }));
    const c = loadColony()!;
    expect(c.dynasty.family[0]?.id).toBe(FOUNDER_CARD.id);
    expect(c.night).toBe(1);
    expect(c.skills.has("keenSense")).toBe(true);
    expect(startNight(c, nextCharacter(c), { rng }).res.life).toBeNull();
  });
});

describe("inherited tradeoffs", () => {
  it("makes repellent exposure train resistance and protects descendants, not the parent", () => {
    const c = newColony();
    c.night = 13;
    const exposure = (w: NightWorld) => {
      const p = playerState(w)!;
      Object.assign(p.pos, SPRAY.active, { y: 0.8 });
      w.res.input.brake = true;
      for (let i = 0; i < 101; i++) w.update(0.05);
      return p.mosquito.energy;
    };
    const w = adult(c);
    const before = exposure(w);
    const chosen = lay(w, "vase");
    expect(chosen.mutations).toContain("resistance");
    expect(exposure(adult(c, chosen)) - before).toBeGreaterThan(29);
  });

  it("makes Storm wings noisier, Rapid Development cost Energy and Deep reserves allow eight choices", () => {
    const c = newColony();
    c.skills.add("rapidDevelopment");
    const w = adult(c, { ...FOUNDER_CARD, mutations: ["wings", "reservoir"] });
    expect(playerState(w)!.mosquito).toMatchObject({ maxEnergy: 85, stealthMod: 1.25, windMod: 0.3 });
    Object.assign(w.res.night, { eggSpot: "bowl", blood: 3.5 });
    finishNight(w, c);
    expect(c.brood).toHaveLength(8);
    expect(c.dynasty.heritage.reservoir).toBe(1);
  });
});
