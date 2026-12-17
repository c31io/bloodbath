import { describe, expect, it } from "vitest";
import { FOUNDER_CARD, newColony, promoteOffspring, returnToRoster } from "../domain/colony.js";
import type { OffspringCard } from "../domain/types.js";
import { EGG_SPOTS } from "./bedroom.js";
import { LEAVES } from "./block.js";
import type { Host } from "./components.js";
import { NET } from "./conditions.js";
import { inFlight } from "./flight.fixture.js";
import { hostOfKind, playerState } from "./night.js";
import { tickRoamers } from "./roamers.js";
import { swarmSwat, tickSwarm } from "./swarm.js";

// Force every eligible Swat to land. No random paths or player systems.
function flock(sexes: string, night: number, pilot = false,
  origin: Pick<OffspringCard, "habitat" | "rest"> = { habitat: "glass" }) {
  const colony = newColony();
  colony.dynasty.seed = 1;
  colony.night = night;
  colony.dynasty.humanFeeds = 2;
  for (const [i, sex] of [...sexes].entries()) {
    const card: OffspringCard = {
      ...FOUNDER_CARD, ...origin, name: `Sibling ${i}`, id: `sibling-${i}`, sex: sex === "m" ? "male" : "female",
      mutations: pilot && i === 0 ? ["wings"] : [],
    };
    promoteOffspring(colony, card);
    returnToRoster(colony, card);
  }
  return inFlight(colony, FOUNDER_CARD, { rng: () => 0, worldScale: 1 });
}

const dt = 0.05;

describe("living colony", () => {
  it("loses at most one real adult to sibling Swats, without charging the player", () => {
    const w = flock("ffff", 7);
    const { colony, night, swarm } = w.res;
    const human = w.get<Host>(hostOfKind(w, "human"), "host")!;
    const cat = w.get<Host>(hostOfKind(w, "cat"), "host")!;
    const warned = new Set<string>();
    for (let i = 0; i < 30 / dt; i++) {
      tickSwarm(w, dt);
      for (const m of swarm.members) {
        if (m.host && m.host !== "dog" && swarmSwat(w, m.host) !== null) warned.add(m.card.id);
      }
    }
    const lost = colony.dynasty.family.filter(a => a.death);
    expect(lost).toHaveLength(1);
    expect(warned.has(lost[0]!.id)).toBe(true);
    expect(lost[0]!.blood).toBeGreaterThan(0);
    expect(colony.population).toBe(4);
    expect(colony.roster.some(c => c.id === lost[0]!.id)).toBe(false);
    expect(swarm.members.map(m => m.card)).toEqual(colony.roster);
    expect(night.blood).toBe(0);
    expect(night.outcome).toBe("alive");
    expect(human.state.suspicion + cat.state.suspicion).toBe(0);
    const taken = human.pool.max - human.pool.remaining + cat.pool.max - cat.pool.remaining;
    expect(colony.dynasty.blood).toBeCloseTo(taken);
    for (const { pool } of [human, cat]) expect(pool.remaining).toBeGreaterThanOrEqual(pool.max * 0.8);
  });

  it("lets the last winged adult reach the exposed face through the net, then dodge", () => {
    const w = flock("fmmmmmm", 13, true);
    const pilot = w.res.swarm.members[0]!;
    let entered = false, warned = false;
    for (let i = 0; i < 12 / dt; i++) {
      const prev = pilot.pos.x;
      tickSwarm(w, dt);
      if (pilot.host === "human" && prev <= NET.gap.x && pilot.pos.x > NET.gap.x) {
        entered = Math.abs(pilot.pos.y - NET.gap.y) < NET.halfHeight && Math.abs(pilot.pos.z - NET.gap.z) < NET.halfWidth;
      }
      if (swarmSwat(w, "human") !== null) warned = true;
    }
    expect(entered).toBe(true);
    expect(warned).toBe(true);
    expect(swarmSwat(w, "human")).toBeNull();
    expect(w.res.colony.roster).toContain(pilot.card);
    expect(w.res.colony.population).toBe(8);
  });

  it("yields a meal and a pending Swat when the player lands", () => {
    const w = flock("ffff", 8);
    const id = hostOfKind(w, "human");
    const host = w.get<Host>(id, "host")!;
    for (let i = 0; i < 8 / dt && swarmSwat(w, "human") === null; i++) tickSwarm(w, dt);
    expect(swarmSwat(w, "human")).not.toBeNull();
    const remaining = host.pool.remaining;
    const player = playerState(w)!;
    player.mosquito.landedOn = id;
    player.mosquito.feeding = true;
    for (let i = 0; i < 3 / dt; i++) tickSwarm(w, dt);
    expect(host.pool.remaining).toBe(remaining);
    expect(swarmSwat(w, "human")).toBeNull();
    expect(player.mosquito.alive).toBe(true);
  });

  it("pairs real adults in flight without awarding a player Courtship", () => {
    const w = flock("ffm", 3);
    for (let i = 0; i < 4 / dt; i++) tickSwarm(w, dt);
    const pair = w.res.swarm.members.filter(m => m.state === "courting");
    expect(pair.map(m => m.card.sex)).toEqual(["female", "male"]);
    const [a, b] = pair.map(m => m.pos);
    const separation = Math.hypot(a!.x - b!.x, a!.y - b!.y, a!.z - b!.z);
    expect(separation).toBeGreaterThan(0.1);
    expect(separation).toBeLessThan(0.4);
    expect(w.res.colony.dynasty.courtships).toBe(0);
    expect(w.res.colony.population).toBe(4);
  });

  it("wakes at the last outdoor perch instead of the indoor birthplace, then visits another nursery", () => {
    const rest = { ...EGG_SPOTS.pond.anchor, y: 0.35, yaw: 0, pitch: 0 };
    const w = flock("m", 1, false, { habitat: "glass", rest });
    const sibling = w.res.swarm.members[0]!;
    expect(sibling.pos).toEqual({ x: rest.x, y: rest.y, z: rest.z });
    let landed = false;
    for (let i = 0; i < 20 / dt; i++) {
      tickSwarm(w, dt);
      if (sibling.state === "resting" && LEAVES.some(({ center, size }) =>
        Math.abs(sibling.pos.x - center.x) < size.x / 2 && Math.abs(sibling.pos.z - center.z) < size.z / 2 &&
        Math.abs(sibling.pos.y - center.y) < 0.12)) landed = true;
    }
    expect(landed).toBe(true);
    const bath = EGG_SPOTS.birdbath.anchor;
    expect(Math.hypot(sibling.pos.x - bath.x, sibling.pos.z - bath.z)).toBeLessThan(2);
    expect(w.res.colony.dynasty.blood).toBe(0);
  });

  it("courts above the pond without pulling either sibling through a wall", () => {
    const w = flock("fm", 1, false, { habitat: "pond" });
    for (let i = 0; i < 4 / dt; i++) tickSwarm(w, dt);
    for (const m of w.res.swarm.members) {
      expect(m.state).toBe("courting");
      const { x, z } = EGG_SPOTS.pond.anchor;
      expect(Math.hypot(m.pos.x - x, m.pos.z - z)).toBeLessThan(2.3);
    }
    expect(w.res.colony.dynasty.courtships).toBe(0);
  });

  it("rides a moving Host until the player approaches, leaving the sleeper untouched", () => {
    const w = flock("f", 1, false, { habitat: "pond" });
    const walker = w.res.roamers.find(r => r.role === "walker")!;
    const sibling = w.res.swarm.members[0]!;
    for (let i = 0; i < 8 / dt && sibling.state !== "feeding"; i++) tickSwarm(w, dt);
    expect(sibling.state).toBe("feeding");
    for (let i = 0; i < 0.5 / dt; i++) {
      tickRoamers(w, dt);
      tickSwarm(w, dt);
    }
    expect(sibling.pos.x).toBeCloseTo(walker.pos.x);
    const remaining = walker.host.pool.remaining;
    expect(remaining).toBeLessThan(walker.host.pool.max);
    expect(w.res.colony.dynasty.blood).toBeCloseTo(walker.host.pool.max - remaining);
    Object.assign(playerState(w)!.pos, walker.pos, { y: 1.95 });
    tickSwarm(w, dt);
    expect(sibling.state).toBe("flying");
    expect(walker.host.pool.remaining).toBe(remaining);
    expect(walker.host.state.suspicion).toBe(0);
    const sleeper = w.get<Host>(hostOfKind(w, "human"), "host")!;
    expect(sleeper.pool.remaining).toBe(sleeper.pool.max);
  });
});
