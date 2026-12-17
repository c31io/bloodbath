import { describe, expect, it } from "vitest";
import { FOUNDER_CARD, newColony } from "../domain/colony.js";
import { SWAT_DELAY } from "../domain/suspicion.js";
import { insideSolid } from "./collision.js";
import type { Plume } from "./components.js";
import { blocked } from "./conditions.js";
import { inFlight } from "./flight.fixture.js";
import { playerState, posOf, tickWorld, type NightWorld } from "./night.js";
import { tickRoamers, type Roamer } from "./roamers.js";

function flight(night = 1, worldScale = 1) {
  const colony = newColony();
  colony.night = night;
  colony.dynasty.seed = 73;
  return inFlight(colony, FOUNDER_CARD, { rng: () => 0.5, worldScale });
}

function actor(w: NightWorld, role: Roamer["role"]) {
  return w.res.roamers.find(r => r.role === role)!;
}

function landFromAbove(w: NightWorld, host: Roamer) {
  const p = playerState(w)!;
  Object.assign(p.pos, host.pos, { y: host.role === "dog" ? 0.82 : 2.04 });
  p.mosquito.pitch = -Math.PI / 2;
  w.res.input.interactPressed = w.res.input.interactHeld = true;
  tickWorld(w, 1 / 60);
  w.res.input.interactPressed = false;
  expect(p.mosquito.landedOn).toBe(host.id);
  return p;
}

describe("neighborhood feeding", () => {
  it("moves the flight obstacle in Mosquito Time without leaving a ghost or moving another Night", () => {
    const slow = flight(1, 0.5), fast = flight();
    const a = actor(slow, "walker"), b = actor(fast, "walker");
    const start = { ...a.pos };
    tickRoamers(slow, 6);
    expect(insideSolid(start, slow.res.conditions.solids)).toBe(false);
    expect(insideSolid(start, fast.res.conditions.solids)).toBe(true);
    expect(insideSolid(a.pos, slow.res.conditions.solids)).toBe(true);
    expect(blocked(slow.res.conditions, { ...a.pos, x: a.pos.x - 0.5 }, { ...a.pos, x: a.pos.x + 0.5 })).toBe(false);
    tickRoamers(fast, 3);
    expect(a.pos.x).toBeCloseTo(b.pos.x);
  });

  it("leaves old CO2 in the air while fresh breath comes from the moving face", () => {
    const w = flight();
    const walker = actor(w, "walker");
    const id = w.query("plume").find(id => posOf(w, id) === walker.breath)!;
    const plume = w.get<Plume>(id, "plume")!;
    const oldX = plume.positions[0]!;
    tickRoamers(w, 3);
    plume.life[1] = 0;
    tickWorld(w, 0.01);
    expect(Math.abs(plume.positions[0]! - oldX)).toBeLessThan(0.02);
    expect(Math.abs(plume.positions[3]! - walker.breath.x)).toBeLessThan(0.05);
    expect(plume.positions[3]! - oldX).toBeGreaterThan(1);
  });

  it("carries a face landing and its takeoff normal through a U-turn", () => {
    const w = flight();
    const r = actor(w, "walker"), p = playerState(w)!;
    Object.assign(p.pos, r.pos, { x: r.pos.x + 0.47, y: 1.54 });
    p.mosquito.yaw = Math.PI / 2;
    w.res.input.interactPressed = true;
    tickWorld(w, 0.01);
    expect(p.mosquito.landedOn).toBe(r.id);
    const offset = p.pos.x - r.pos.x;
    expect(offset).toBeGreaterThan(0);
    const walk = r.walk!;
    tickRoamers(w, (Math.PI - walk.phase) / walk.rate);
    tickWorld(w, 0.01);
    expect(p.pos.x - r.pos.x).toBeCloseTo(-offset);
    expect(insideSolid(p.pos, w.res.conditions.solids)).toBe(false);
    w.res.input.spacePressed = true;
    tickWorld(w, 0.01);
    expect(p.vel.x).toBeLessThan(0);
  });

  it("feeds on the moving dog without alerting the Bedroom human, but staying through its warning is fatal", () => {
    const w = flight(), dog = actor(w, "dog");
    const p = landFromAbove(w, dog);
    tickWorld(w, 0.25);
    expect(w.res.night.blood).toBeGreaterThan(0);
    expect(w.res.night.fedOnHuman).toBe(false);
    expect(insideSolid(p.pos, w.res.conditions.solids)).toBe(false);
    tickWorld(w, 1);
    expect(dog.host.state.stage).toBe("hunting");
    expect(w.res.night.outcome).toBe("alive");
    tickWorld(w, SWAT_DELAY);
    expect(w.res.night.outcome).toBe("swatted");
  });

  it("makes both homes and the party reachable meals, removing the party when it rains", () => {
    for (const role of ["cottage", "porch", "singer", "dancer", "guest"] as const) {
      const w = flight(2);
      const p = landFromAbove(w, actor(w, role));
      tickWorld(w, 0.1);
      expect(w.res.night.blood).toBeGreaterThan(0);
      expect(insideSolid(p.pos, w.res.conditions.solids)).toBe(false);
    }
    const rain = flight(3);
    const p = playerState(rain)!;
    Object.assign(p.pos, actor(flight(2), "singer").pos);
    tickWorld(rain, 0.01);
    expect(rain.res.night.action?.kind).not.toBe("host");
    expect(insideSolid(p.pos, rain.res.conditions.solids)).toBe(false);
  });
});
