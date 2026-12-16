import { describe, expect, it } from "vitest";
import { FOUNDER_CARD, newColony, promoteOffspring, returnToRoster } from "../domain/colony.js";
import { DEADLINE } from "../domain/dynasty.js";
import type { OffspringCard } from "../domain/types.js";
import type { Host } from "./components.js";
import { NET, WINDOW } from "./conditions.js";
import { inFlight } from "./flight.fixture.js";
import { hostOfKind, playerState } from "./night.js";
import { swarmSwat, tickSwarm } from "./swarm.js";

// Force every eligible Swat to land. No random paths or player systems.
function bedroom(sexes: string, night: number, pilot = false) {
  const colony = newColony();
  colony.night = night;
  colony.dynasty.humanFeeds = 2;
  for (const [i, sex] of [...sexes].entries()) {
    const card: OffspringCard = {
      ...FOUNDER_CARD, name: `Sibling ${i}`, id: `sibling-${i}`, sex: sex === "m" ? "male" : "female",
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
    const w = bedroom("ffff", 7);
    const { colony, night, swarm } = w.res;
    const human = w.get<Host>(hostOfKind(w, "human"), "host")!;
    const cat = w.get<Host>(hostOfKind(w, "cat"), "host")!;
    const warned = new Set<string>();
    for (let i = 0; i < 30 / dt; i++) {
      tickSwarm(w, dt);
      for (const m of swarm.members) {
        if (m.host && swarmSwat(w, m.host) !== null) warned.add(m.card.id);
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
    const w = bedroom("fmmmmmm", 13, true);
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
    const w = bedroom("ffff", 8);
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
    const w = bedroom("ffm", 3);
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

  it("takes the whole living roster through the opening to the outside habitat", () => {
    const w = bedroom("ffmf", DEADLINE, true);
    for (let i = 0; i < 3 / dt; i++) tickSwarm(w, dt);
    const crossed = new Set<OffspringCard>();
    for (let i = 1; i <= 5 / dt; i++) {
      w.res.night.exitProgress = i * dt / 5;
      tickSwarm(w, dt);
      for (const { card, pos } of w.res.swarm.members) {
        if (pos.z < WINDOW.z && Math.abs(pos.x - WINDOW.x) < 0.3 && Math.abs(pos.y - WINDOW.y) < 0.3) crossed.add(card);
      }
    }
    expect(crossed).toEqual(new Set(w.res.colony.roster));
    for (const { pos } of w.res.swarm.members) {
      expect(pos.z).toBeLessThan(-4.5);
      expect(pos.y).toBeGreaterThan(1.16);
    }
  });
});
