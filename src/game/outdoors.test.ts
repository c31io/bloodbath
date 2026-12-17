import { describe, expect, it } from "vitest";
import { FOUNDER_CARD, newColony } from "../domain/colony.js";
import { LEAVES } from "./block.js";
import { inFlight } from "./flight.fixture.js";
import { playerState, tickWorld } from "./night.js";
import { ROAD, SPRINKLER, tickOutdoors, WEB } from "./outdoors.js";

function flight(night: number) {
  const colony = newColony();
  colony.night = night;
  colony.dynasty.seed = 42;
  const w = inFlight(colony, FOUNDER_CARD, { rng: () => 0.5, worldScale: 1 });
  const p = playerState(w)!;
  tickOutdoors(w, 0);
  return { w, p, o: w.res.outdoors };
}

describe("weather exposure", () => {
  it("moves a hovering adult with the air, but lets braking hold station", () => {
    const { w, p, o } = flight(2);
    Object.assign(p.pos, { x: -9, y: 2.1, z: -6.5 });
    w.res.input.brake = true;
    tickWorld(w, 1 / 60);
    expect(p.vel.x).toBe(0);
    expect(p.vel.z).toBe(0);
    w.res.input.brake = false;
    tickWorld(w, 1 / 60);
    expect(p.vel.x * o.wind.x + p.vel.z * o.wind.z).toBeGreaterThan(0);
  });

  it("presses wings down in rain, dries under a leaf and cuts the current entirely indoors", () => {
    const { w, p, o } = flight(3);
    const { center, size } = LEAVES[0]!;
    const full = p.mosquito.energy;
    Object.assign(p.pos, center, { y: center.y + size.y + 0.1 });
    tickOutdoors(w, 0.1);
    expect(o.rain).toBeGreaterThan(0);
    expect(p.vel.y).toBeLessThan(0);
    expect(p.mosquito.energy).toBeLessThan(full);
    const wet = p.mosquito.energy;
    const exposed = Math.hypot(o.wind.x, o.wind.z);
    p.pos.y = center.y - size.y - 0.1;
    p.vel.y = 0;
    tickOutdoors(w, 0.1);
    expect(o.sheltered).toBe(true);
    expect(o.rain).toBe(0);
    expect(Math.hypot(o.wind.x, o.wind.z)).toBeLessThan(exposed);
    expect(p.vel.y).toBe(0);
    expect(p.mosquito.energy).toBe(wet);
    Object.assign(p.pos, { x: 0, y: 1.5, z: 0 });
    tickOutdoors(w, 0.1);
    expect(Math.hypot(o.wind.x, o.wind.y, o.wind.z)).toBe(0);
    expect(p.mosquito.energy).toBe(wet);
  });

  it("telegraphs the sprinkler before its arc pushes and drains an exposed flier", () => {
    const { w, p, o } = flight(1);
    tickOutdoors(w, o.jetIn - 0.2);
    Object.assign(p.pos, { x: SPRINKLER.x - SPRINKLER.reach / 2, y: 1.37, z: SPRINKLER.z });
    const full = p.mosquito.energy;
    tickOutdoors(w, 0.01);
    expect(o.warning).toMatch(/sprinkler/i);
    expect(p.mosquito.energy).toBe(full);
    tickOutdoors(w, 0.2);
    expect(p.vel.x).toBeLessThan(0);
    expect(p.mosquito.energy).toBeLessThan(full);
    const wet = p.mosquito.energy;
    p.pos.y = 2.1;
    tickOutdoors(w, 0.1);
    expect(p.mosquito.energy).toBe(wet);
    expect(o.warning).toBe("");
  });
});

describe("outdoor encounters", () => {
  it("leaves the first gate clear and protects a hatchling even on a dragonfly's route, then warns before contact can kill", () => {
    const { w, p, o } = flight(1);
    expect(o.webX).toBeNull();
    for (let frame = 0; frame < 140; frame++) {
      const { x, y, z } = o.pond;
      Object.assign(p.pos, { x, y, z });
      tickOutdoors(w, 0.05);
      if (frame === 118) {
        expect(p.mosquito.alive).toBe(true);
        expect(o.warning).toMatch(/dragonfly/i);
      }
    }
    tickOutdoors(w, 0.001);
    expect(w.res.night.outcome).toBe("lostOutside");
    expect(w.res.night.hazard).toMatch(/dragonfly/i);
    expect(p.mosquito.alive).toBe(false);
  });

  it.each([false, true])("locks the bat's strike to the warned position (dodge: %s)", (dodge) => {
    const { w, p, o } = flight(1);
    Object.assign(p.pos, { x: 0, y: 2.5, z: -10 });
    tickOutdoors(w, 0.01);
    const { x, y, z } = o.bat;
    Object.assign(p.pos, { x, y, z });
    tickOutdoors(w, 0.01);
    expect(o.warning).toMatch(/bat/i);
    expect(p.mosquito.alive).toBe(true);
    if (dodge) p.pos.y = 2.6;
    tickOutdoors(w, o.strikeAt - o.time);
    expect(p.mosquito.alive).toBe(dodge);
    expect(w.res.night.outcome).toBe(dodge ? "alive" : "lostOutside");
  });

  it("slows a tangled mosquito, releases one that climbs and catches one that stays", () => {
    const { w, p, o } = flight(2);
    Object.assign(p.pos, { x: o.webX!, y: WEB.y, z: WEB.z });
    p.vel.x = 1;
    tickOutdoors(w, 0.1);
    expect(p.vel.x).toBeLessThan(1);
    expect(o.warning).toMatch(/silk/i);
    p.pos.y = 1.8;
    tickOutdoors(w, 0.1);
    expect(o.warning).toBe("");
    p.pos.y = WEB.y;
    tickOutdoors(w, WEB.catchTime - 0.05);
    expect(p.mosquito.alive).toBe(true);
    tickOutdoors(w, 0.06);
    expect(w.res.night.hazard).toMatch(/spider/i);
  });

  it.each([0.6, 2])("warns from the moving car and allows a crossing above its roof (height: %s)", (height) => {
    const { w, p, o } = flight(1);
    // Let the car reach the approach while the mosquito is still indoors.
    for (let i = 0; i < 120 && (o.carX < -6 || o.carX > -5); i++) tickOutdoors(w, 0.1);
    Object.assign(p.pos, { x: 0, y: 0.6, z: ROAD.z });
    tickOutdoors(w, 0.01);
    expect(o.warning).toMatch(/car/i);
    expect(o.source.x).toBeLessThan(p.pos.x);
    expect(o.vibration).toBeGreaterThan(0);
    expect(p.mosquito.alive).toBe(true);
    p.pos.y = height;
    tickOutdoors(w, -o.carX / ROAD.speed);
    expect(p.mosquito.alive).toBe(height > ROAD.roof);
  });
});
