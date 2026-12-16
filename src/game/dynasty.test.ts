import { afterEach, describe, expect, it, vi } from "vitest";
import { FOUNDER_CARD, newColony, nextCharacter, promoteOffspring, restart, type Colony } from "../domain/colony.js";
import { flightReady, milestones, objective } from "../domain/dynasty.js";
import type { HabitatId, OffspringCard } from "../domain/types.js";
import { loadColony, saveColony } from "../persist.js";
import { EGG_SPOTS } from "./bedroom.js";
import { SPRAY, WINDOW } from "./conditions.js";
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

function visitWindow(w: NightWorld) {
  Object.assign(playerState(w)!.pos, WINDOW, { z: -2 });
  w.update(0.01);
  const action = w.res.night.action?.kind;
  w.res.input.interactPressed = true;
  w.update(0.01);
  return action;
}

function storage(initial = "") {
  let saved = initial;
  vi.stubGlobal("localStorage", { getItem: () => saved, setItem: (_: string, data: string) => { saved = data; } });
}
afterEach(() => vi.unstubAllGlobals());

describe("the dynasty", () => {
  it("plays all 30 Nights, recovers an occupied Egg Spot, rallies once per Night and leaves with the colony", () => {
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
    expect(c.dynasty.escapedSpray).toBe(true);
    saveColony(c, played);
    c = loadColony()!;
    expect(c.dynasty.family.at(-1)?.motherId).toBe(played.motherId);
    expect(c.dynasty.feedingRuns).toBe(4);
    while (c.night < 13) perch(adult(c));
    expect(c.dynasty.occupied.glass).toBeUndefined();
    expect(objective(c).goal).toContain("three Egg Spots");
    played = lay(adult(c), "saucer");
    perch(adult(c, played));
    while (c.night < 23) perch(adult(c));
    const early = adult(c);
    Object.assign(playerState(early)!.pos, WINDOW);
    early.update(0.02);
    expect(early.res.night.action?.kind).not.toBe("rally");
    perch(early);
    const first = adult(c);
    expect(visitWindow(first)).toBe("rally");
    expect(first.res.night.action?.kind).not.toBe("rally");
    expect(c.dynasty.rallies).toBe(1);
    perch(first);
    while (c.night < 30) perch(adult(c));
    const last = adult(c);
    expect(flightReady(c)).toBe(false);
    expect(visitWindow(last)).toBe("rally");
    expect(flightReady(c)).toBe(true);
    expect(visitWindow(last)).toBe("escape");
    const remaining = last.res.night.dawn;
    for (let i = 0; i < 101; i++) last.update(0.05);
    expect(last.res.night.dawn).toBe(remaining);
    expect(playerState(last)!.pos.z).toBeCloseTo(-4.2);
    expect(last.res.swarm.members.every(m => m.pos.z < -3)).toBe(true);
    expect(finishNight(last, c).kind).toBe("escaped");
    expect(c.dynasty.ending).toBe("freedom");
    expect(milestones(c).every(m => m.complete)).toBe(true);
    expect(c.dynasty.family.reduce((n, a) => n + a.nights, 0)).toBe(30);
    expect(c.endlessUnlocked).toBe(true);
  });

  it("awards Dominion on selection, persists the win and lifts the deadline only in endless survival", () => {
    storage();
    let c = newColony();
    let played = FOUNDER_CARD;
    for (let i = 1; i < 18; i++) played = lay(adult(c, played), "vase");
    expect(c.dynasty.ending).toBe("dominion");
    expect(c.roster).toHaveLength(18);
    saveColony(c);
    c = restart(loadColony()!, true);
    c.night = 30;
    const w = adult(c);
    expect(w.res.conditions.windowOpen).toBe(false);
    perch(w);
    expect(c.night).toBe(31);
    expect(c.dynasty.ending).toBeNull();
  });

  it.each([0.35, 0.5])("fumigates everyone except a protected egg from a %s ml vase Brood", blood => {
    const c = newColony();
    c.skills.add("keenSense");
    const chosen = lay(adult(c), "vase", blood);
    c.night = 30;
    const w = adult(c, chosen);
    expect(visitWindow(w)).toBe("rally");
    expect(w.res.night.action?.kind).not.toBe("escape");
    w.res.night.dawn = 0.02;
    w.update(0.03);
    finishNight(w, c);
    expect(c.dynasty.ending).toBe(blood < 0.5 ? "collapse" : "lastEgg");
    expect(c.dynasty.family.every(a => a.death === "Fumigation" && a.died === 30)).toBe(true);
    const next = restart(c, false);
    const egg = nextCharacter(next);
    expect(egg.habitat).toBe(blood < 0.5 ? "glass" : "vase");
    expect(egg.id).not.toBe(chosen.id);
    expect(next.skills.has("keenSense")).toBe(true);
    expect(next.dynasty.reserve).toBeNull();
    expect(next.night).toBe(1);
    expect(startNight(next, egg, { rng }).res.life?.phase).toBe("egg");
  });

  it("does not let rest bypass a committed Swat, an early perch or the deadline", () => {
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
    expect(canRest(deadline)).toBe(false);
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
