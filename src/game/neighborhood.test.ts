import { describe, expect, it } from "vitest";
import { FOUNDER_CARD, newColony, nextCharacter, promoteOffspring } from "../domain/colony.js";
import { indoors, season, settled } from "../domain/territory.js";
import { EGG_SPOTS } from "./bedroom.js";
import { HOMES, LEAVES } from "./block.js";
import type { EggSpotC, Pos } from "./components.js";
import { conditionsFor, moveInWorld } from "./conditions.js";
import { inFlight } from "./flight.fixture.js";
import { finishNight, startNight } from "./flow.js";
import { type NightWorld, playerState } from "./night.js";

const rng = () => 0.6;
const dt = 1 / 30;
function fresh(night = 1) {
  const c = newColony();
  c.dynasty.seed = 17;
  c.night = night;
  return c;
}

/** Use the actual flight inputs, not changes of position or velocity. */
function steer(w: NightWorld, toward: Pos) {
  const { pos, mosquito } = playerState(w)!;
  const input = w.res.input;
  const x = toward.x - pos.x, y = toward.y - pos.y, z = toward.z - pos.z;
  input.mouseDX = (mosquito.yaw - Math.atan2(-x, -z)) / 0.0023;
  input.mouseDY = (mosquito.pitch - Math.atan2(y, Math.hypot(x, z))) / 0.0023;
  input.forward = true;
  w.update(dt);
}

describe("neighborhood flight", () => {
  it("flies out of the pond, rides a moving Host, feeds and returns to lay without entering the Bedroom", () => {
    const c = fresh();
    const w = startNight(c, FOUNDER_CARD, { rng });
    const { life, input, night, roamers } = w.res;
    expect(life?.habitat).toBe("pond");
    Object.assign(life!, { phase: "emergence", age: 8 });
    input.spacePressed = true;
    w.update(dt);
    const walker = roamers.find(r => r.role === "walker")!;
    for (let i = 0; i < 150 && night.action?.kind !== "host"; i++) steer(w, walker.pos);
    expect(night.action?.id).toBe(walker.id);
    const p = playerState(w)!;
    input.interactPressed = input.interactHeld = true;
    input.forward = false;
    w.update(dt);
    const ride = p.pos.x;
    for (let i = 0; i < 46; i++) w.update(dt);
    expect(p.mosquito.landedOn).toBe(walker.id);
    expect(p.pos.x).toBeGreaterThan(ride);
    expect(night.blood).toBeGreaterThan(0.5);
    input.interactHeld = false;
    input.spacePressed = true;
    w.update(dt);
    for (let i = 0; i < 150 && night.action?.kind !== "eggs"; i++) steer(w, EGG_SPOTS.pond.anchor);
    expect(night.action?.kind).toBe("eggs");
    input.interactPressed = true;
    w.update(dt);
    expect(finishNight(w, c).kind).toBe("survived");
    expect(c.dynasty.occupied.pond).toBe(1);
    expect(c.dynasty.explored).not.toContain("bedroom");
    expect(c.dynasty.humanFeeds).toBe(0);
    promoteOffspring(c, c.brood![0]!);
    expect(c.dynasty.reserve?.habitat).toBe("pond");
    expect(c.night).toBe(2);
  });

  it("makes a full return flight slower than an empty outbound flight", () => {
    function travel(blood: number) {
      const w = inFlight(fresh(), FOUNDER_CARD, { rng });
      const p = playerState(w)!;
      Object.assign(p.pos, { x: -9, y: 2.2, z: -6.5 });
      p.mosquito.yaw = -Math.PI / 2;
      w.res.night.blood = blood;
      w.res.input.forward = true;
      for (let i = 0; i < 30; i++) w.update(dt);
      return p.pos.x + 9;
    }
    expect(travel(2.5)).toBeLessThan(travel(0) * 0.85);
  });

  it("enters the Bedroom from the garden, then flies back out over the sill", () => {
    const w = inFlight(fresh(), FOUNDER_CARD, { rng });
    const p = playerState(w)!;
    Object.assign(p.pos, { x: 0.42, y: 1.82, z: -3.65 });
    for (let i = 0; i < 60 && p.pos.z < -1.9; i++) steer(w, { x: 0.42, y: 1.82, z: -1 });
    expect(indoors(p.pos)).toBe(true);
    for (let i = 0; i < 90 && p.pos.z > -3.5; i++) steer(w, { x: 0.42, y: 1.82, z: -4 });
    expect(p.pos.z).toBeLessThan(-3.4);
    expect(w.res.night.outcome).toBe("alive");
  });

  it.each([1, 2])("keeps home %i accessible through a real door even when the pane is closed", i => {
    const x = HOMES[i]!.x;
    const states = new Set<boolean>();
    for (let night = 1; night <= 4; night++) {
      const c = conditionsFor(fresh(night));
      const crossing = (dx: number) => {
        const pos = { x: x + dx, y: 1.78, z: -3.3 };
        moveInWorld(c, pos, { x: 0, y: 0, z: 4 }, 0.5);
        return indoors(pos);
      };
      expect(crossing(-2)).toBe(true);
      expect(crossing(-0.4)).toBe(false);
      expect(crossing(0.4)).toBe(c.windows[i]);
      states.add(c.windows[i]!);
    }
    expect(states.size).toBe(2);
  });

  it("dries temporary water after the last emergence without counting it toward Legacy", () => {
    const c = fresh(3);
    const w = inFlight(c, FOUNDER_CARD, { rng });
    expect(season(c).rain).toBe(true);
    Object.assign(playerState(w)!.pos, EGG_SPOTS.puddle.anchor, { y: 0.28 });
    w.res.night.blood = 1;
    w.res.input.interactPressed = true;
    w.update(dt);
    expect(w.res.night.eggSpot).toBe("puddle");
    finishNight(w, c);
    const chosen = c.brood![0]!;
    promoteOffspring(c, chosen);
    expect(settled(c)).toBe(0);
    const last = startNight(c, chosen, { rng });
    const spots = (world: NightWorld) => world.query("eggSpot").map(id => world.get<EggSpotC>(id, "eggSpot")!);
    expect(last.res.life?.habitat).toBe("puddle");
    expect(spots(last).find(s => s.habitat === "puddle")?.used).toBe(true);
    Object.assign(last.res.life!, { phase: "emergence", age: 8 });
    last.res.input.spacePressed = true;
    last.update(dt);
    finishNight(last, c);
    expect(c.dynasty.occupied.puddle).toBeUndefined();
    const dry = startNight(c, nextCharacter(c), { rng });
    expect(spots(dry).some(s => s.habitat === "puddle")).toBe(false);
  });

  it("can land under a leaf without sipping through it", () => {
    const w = inFlight(fresh(3), FOUNDER_CARD, { rng });
    const leaf = LEAVES[0]!;
    const p = playerState(w)!;
    Object.assign(p.pos, leaf.center, { y: leaf.center.y - 0.14 });
    w.res.input.interactPressed = true;
    w.update(dt);
    expect(w.has(p.mosquito.landedOn!, "leaf")).toBe(true);
    expect(w.res.night.sips).toBe(0);
    expect(w.res.outdoors.sheltered).toBe(true);
  });

  it("wakes an outdoor adult under a leaf and shields it from the next Night's rain", () => {
    const c = fresh(2);
    const w = inFlight(c, FOUNDER_CARD, { rng });
    Object.assign(playerState(w)!.pos, { x: -9, y: 1.8, z: -6 });
    w.res.night.dawn = 0.01;
    w.update(dt);
    finishNight(w, c);
    const rested = startNight(c, nextCharacter(c), { rng });
    rested.update(dt);
    const p = playerState(rested)!;
    expect(rested.has(p.mosquito.landedOn!, "leaf")).toBe(true);
    expect(p.mosquito.perchNormal.y).toBeCloseTo(-1);
    expect(rested.res.conditions.rain).toBe(true);
    expect(rested.res.outdoors.rain).toBe(0);
    expect(rested.res.outdoors.sheltered).toBe(true);
  });
});
