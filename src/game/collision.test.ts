import { describe, expect, it } from "vitest";
import { FOUNDER_CARD, newColony } from "../domain/colony.js";
import { inFlight } from "./flight.fixture.js";
import { hostOfKind, nightInput, playerState, tickWorld, type NightInput, type NightWorld } from "./night.js";
import { bodyOffset } from "./systems.js";
import { HERO_BODY } from "./components.js";
import { BEDROOM, EGG_SPOTS, ROOM, SILL } from "./bedroom.js";
import { COLLIDERS, insideSolid, move, sweep } from "./collision.js";

const FAIR_RNG = () => 0.5;

function input(overrides: Partial<NightInput> = {}): NightInput {
  return { ...nightInput(), ...overrides };
}

describe("solid furniture", () => {
  it.each(Object.entries(EGG_SPOTS))("leaves a clear launch and approach above the %s", (_, spot) => {
    const { anchor } = spot;
    const eye = { ...anchor, y: anchor.y + 0.12 };
    expect(insideSolid(eye)).toBe(false);
    expect(sweep(eye, { x: 0, y: 0.5, z: 0 })).toBeNull();
    if ("model" in spot) expect(sweep(eye, { x: 0, y: -0.14, z: 0 }, COLLIDERS.get(spot.model)!)).not.toBeNull();
  });

  it("inflates the sill once and stops a fast descent even when both endpoints are clear", () => {
    const pos = { x: 0.4, y: 1.6, z: -2.3 };
    const vel = { x: 0, y: -8, z: 0 };
    const top = SILL.center.y + SILL.size.y / 2;
    move(pos, vel, 0.05);
    expect(pos.y).toBeGreaterThanOrEqual(top + 0.025 - 1e-6);
    expect(pos.y).toBeLessThan(1.5);
    expect(vel.y).toBeGreaterThan(0);
    expect(insideSolid(pos)).toBe(false);
    expect(sweep({ x: 0.4, y: 1.6, z: -2.3 }, { x: 0, y: -0.4, z: 0 })?.time)
      .toBeCloseTo((1.6 - top - 0.025) / 0.4);
  });

  it("follows a bevel instead of blocking the empty corner of an inflated box", () => {
    const edge = sweep({ x: 0.4, y: 1.51, z: -2.1 }, { x: 0, y: -0.2, z: -0.2 });
    expect(edge?.time).toBeCloseTo((0.1 - 0.025 / Math.sqrt(2)) / 0.2, 5);
    expect(edge?.normal.y).toBeCloseTo(Math.SQRT1_2);
    expect(edge?.normal.z).toBeCloseTo(Math.SQRT1_2);
  });

  it("lands beneath the bed instead of reaching the Host through the mattress", () => {
    const world = inFlight(newColony(), FOUNDER_CARD, {
      rng: FAIR_RNG, input: input({ interactPressed: true }),
    });
    const p = playerState(world)!;
    Object.assign(p.pos, { x: 2.2, y: 0.05, z: 0.4 });
    tickWorld(world, 1 / 60);
    expect(p.mosquito.landedOn).not.toBeNull();
    expect(p.mosquito.landedOn).not.toBe(hostOfKind(world, "human"));
    expect(p.pos.y).toBeLessThan(0.1);
    expect(insideSolid(p.pos)).toBe(false);
  });

  it("clears the empty space beside the cat's tail but stops at the tail itself", () => {
    const delta = { x: 0, y: 0, z: 0.25 };
    expect(sweep({ x: -1.4, y: 0.4, z: 1.1 }, delta)).toBeNull();
    expect(sweep({ x: -1.5, y: 0.4, z: 1.1 }, delta)?.time).toBeLessThan(0.5);
  });

  it("slides along the inflated sill instead of snagging on its face", () => {
    const pos = { x: 0.3, y: 1.435, z: -2.3 };
    move(pos, { x: 1, y: 0, z: 0 }, 0.1);
    expect(pos.x).toBeCloseTo(0.4);
    expect(pos.y).toBeCloseTo(1.435);
  });

  it("stops free flight at the desk's east face", () => {
    const world: NightWorld = inFlight(newColony(), FOUNDER_CARD, {
      rng: FAIR_RNG,
      worldScale: 1,
      input: input({ forward: true }),
    });
    const p = playerState(world)!;
    Object.assign(p.pos, { x: -1.0, y: 0.5, z: -1.3 }); // aligned with the desk, east of it
    p.mosquito.yaw = Math.PI / 2; // forward = (-1, 0, 0): straight at the desk
    p.mosquito.pitch = 0;
    for (let i = 0; i < 60; i++) tickWorld(world, 1 / 30); // two seconds of thrust
    // held at the desk face (its colliders end near x -1.78), never through to the wall
    expect(p.pos.x).toBeGreaterThanOrEqual(-1.9);
    expect(p.pos.x).toBeLessThan(-1.5);
  });

  it("pushes a player out through the least-penetrated face, so surfaces hold", () => {
    const world: NightWorld = inFlight(newColony(), FOUNDER_CARD, { rng: FAIR_RNG, worldScale: 1 });
    const p = playerState(world)!;
    Object.assign(p.pos, { x: 2.35, y: 0.73, z: -1.7 }); // exposed nightstand top, clear of the phone and lamp
    tickWorld(world, 1 / 60);
    expect(insideSolid(p.pos)).toBe(false); // freed
    expect(p.pos.y).toBeGreaterThan(0.73); // upward, through the top — not sideways
  });

  it("escapes the overlapping phone and nightstand without being pushed back in", () => {
    const [x, , z] = BEDROOM.phone.model.pos;
    const pos = { x, y: 0.73, z };
    const vel = { x: 0, y: 0, z: 0 };
    expect(insideSolid(pos)).toBe(true);
    move(pos, vel, 1 / 60);
    expect(insideSolid(pos)).toBe(false);
    expect(Math.hypot(pos.x - x, pos.y - 0.73, pos.z - z)).toBeLessThan(0.08);
    const freed = { ...pos };
    move(pos, vel, 1 / 60);
    expect(pos).toEqual(freed);
  });

  it("keeps the sleeper landable: a player hovering above him still lands", () => {
    const world: NightWorld = inFlight(newColony(), FOUNDER_CARD, {
      rng: FAIR_RNG,
      worldScale: 1,
      input: input({ interactPressed: true }),
    });
    const p = playerState(world)!;
    Object.assign(p.pos, { x: 2.2, y: 1.05, z: 0.4 }); // above the sleeper's box, in land range
    tickWorld(world, 1 / 60);
    expect(p.mosquito.landedOn).toBe(hostOfKind(world, "human"));
  });

  it("lands on the human Host's head without entering its body, even far from the anchor", () => {
    const world = inFlight(newColony(), FOUNDER_CARD, {
      rng: FAIR_RNG,
      worldScale: 1,
      input: input({ interactPressed: true }),
    });
    const p = playerState(world)!;
    Object.assign(p.pos, { x: 1.38, y: 0.68, z: 0.4 });
    tickWorld(world, 1 / 60);
    expect(p.mosquito.landedOn).toBe(hostOfKind(world, "human"));
    tickWorld(world, 1 / 60);
    expect(insideSolid(p.pos)).toBe(false);
    expect(p.pos.x).toBeCloseTo(1.38, 2);
  });

  it("lands on furniture without feeding, then takes off from the same surface", () => {
    const world = inFlight(newColony(), FOUNDER_CARD, {
      rng: FAIR_RNG,
      worldScale: 1,
      input: input({ interactPressed: true, interactHeld: true }),
    });
    const p = playerState(world)!;
    Object.assign(p.pos, { x: -1.95, y: 0.85, z: -1.3 });
    tickWorld(world, 1 / 60);
    expect(p.mosquito.landedOn).not.toBeNull();
    expect(world.get(p.mosquito.landedOn!, "host")).toBeUndefined();
    tickWorld(world, 1 / 60);
    expect(p.pos.y).toBeCloseTo(0.69, 2);
    expect(insideSolid(p.pos)).toBe(false);
    expect(p.mosquito.feeding).toBe(false);
    world.res.input.spacePressed = true;
    tickWorld(world, 1 / 60);
    expect(p.mosquito.landedOn).toBeNull();
    expect(p.vel.y).toBeGreaterThan(0);
  });

  it("keeps a Host perch outside every solid after a click inside its collider", () => {
    const world = inFlight(newColony(), FOUNDER_CARD, {
      rng: FAIR_RNG,
      worldScale: 1,
      input: input({ interactPressed: true }),
    });
    const p = playerState(world)!;
    Object.assign(p.pos, { x: 2.2, y: 0.55, z: 0.4 });
    tickWorld(world, 1 / 60);
    expect(p.mosquito.landedOn).toBe(hostOfKind(world, "human"));
    tickWorld(world, 1 / 60);
    expect(insideSolid(p.pos)).toBe(false);
  });

  it("clamps a wall-adjacent perch back inside the room shell", () => {
    const world: NightWorld = inFlight(newColony(), FOUNDER_CARD, { rng: FAIR_RNG, worldScale: 1 });
    const p = playerState(world)!;
    p.mosquito.landedOn = hostOfKind(world, "human");
    p.mosquito.perch.x = 0.9; // host x 2.09 + 0.9 = 2.99: past the shell standoff
    p.mosquito.perch.y = 0.1;
    p.mosquito.perch.z = 0;
    tickWorld(world, 1 / 60); // landed tick applies the perch, then clamps
    expect(p.pos.x).toBeCloseTo(ROOM.maxX - 0.06, 5); // eye held off the east wall
    expect(insideSolid(p.pos)).toBe(false);
  });
  it("perches where you touch down — on the body surface, not at the anchor", () => {
    const world: NightWorld = inFlight(newColony(), FOUNDER_CARD, {
      rng: FAIR_RNG,
      worldScale: 1,
      input: input({ interactPressed: true }),
    });
    const p = playerState(world)!;
    Object.assign(p.pos, { x: -1.5, y: 0.3, z: 1.9 }); // off the cat's north flank, in land range
    tickWorld(world, 1 / 60); // land: perch recorded from the touch point
    tickWorld(world, 1 / 60); // landed tick: pos moves onto the perch
    expect(p.mosquito.landedOn).toBe(hostOfKind(world, "cat"));
    expect(p.pos.z).toBeGreaterThan(1.75); // on the near side, not at the anchor
    expect(p.pos.z).toBeLessThan(1.9);
    expect(p.pos.y).toBeGreaterThan(0.2); // above the feet
    expect(insideSolid(p.pos)).toBe(false);
  });

  it("frees a player who ends up inside a floor-standing box", () => {
    const world: NightWorld = inFlight(newColony(), FOUNDER_CARD, { rng: FAIR_RNG, worldScale: 1 });
    const p = playerState(world)!;
    // inside the plant pot near the floor: the bottom face is no exit (the floor
    // clamp keeps y above it), so the push-out must go sideways
    Object.assign(p.pos, { x: -2.6, y: 0.1, z: -2.0 });
    tickWorld(world, 1 / 60);
    expect(insideSolid(p.pos)).toBe(false);
  });

  it("lets a player fly under the desk, through where its bounding box lies", () => {
    const world: NightWorld = inFlight(newColony(), FOUNDER_CARD, {
      rng: FAIR_RNG,
      worldScale: 1,
      input: input({ forward: true }),
    });
    const p = playerState(world)!;
    Object.assign(p.pos, { x: -1.2, y: 0.15, z: -1.3 }); // under the desktop, between the legs
    p.mosquito.yaw = Math.PI / 2; // forward = (-1, 0, 0): straight through
    p.mosquito.pitch = 0;
    for (let i = 0; i < 60; i++) tickWorld(world, 1 / 30);
    expect(p.pos.x).toBeLessThan(-2.2); // through the desk: only the body at the west wall ends it
    const tip = bodyOffset(Math.PI / 2, 0); // the body rides 0.55 west of the eye
    expect(p.pos.x + tip.x).toBeGreaterThanOrEqual(ROOM.minX + HERO_BODY.margin - 1e-6); // nose rests on the wall
  });

  it("lets a player fly under the bed frame, through where its bounding box lies", () => {
    const world: NightWorld = inFlight(newColony(), FOUNDER_CARD, {
      rng: FAIR_RNG,
      worldScale: 1,
      input: input({ forward: true }),
    });
    const p = playerState(world)!;
    Object.assign(p.pos, { x: 0.6, y: 0.05, z: 0.4 }); // under the frame rail, between the posts
    p.mosquito.yaw = -Math.PI / 2; // forward = (1, 0, 0): straight through
    p.mosquito.pitch = 0;
    for (let i = 0; i < 75; i++) tickWorld(world, 1 / 30);
    expect(p.pos.x).toBeGreaterThan(2.2); // through the frame: only the body at the east wall ends it
    const tip = bodyOffset(-Math.PI / 2, 0); // the body rides 0.55 east of the eye
    expect(p.pos.x + tip.x).toBeLessThanOrEqual(ROOM.maxX - HERO_BODY.margin + 1e-6); // nose rests on the wall
  });

  it("rests the body on a wall nose-first, with the camera holding back", () => {
    const world: NightWorld = inFlight(newColony(), FOUNDER_CARD, { rng: FAIR_RNG, worldScale: 1, input: input({ forward: true }) });
    const p = playerState(world)!;
    p.mosquito.yaw = 0; // forward = (0, 0, -1): straight at the south wall
    p.mosquito.pitch = 0;
    for (let i = 0; i < 90; i++) tickWorld(world, 1 / 30);
    const tip = bodyOffset(0, 0);
    expect(p.pos.z + tip.z).toBeCloseTo(ROOM.minZ + HERO_BODY.margin, 5); // nose rests on the wall surface
    expect(p.pos.z).toBeGreaterThan(ROOM.minZ + 0.05); // the eye never crosses the shell
    expect(insideSolid(p.pos)).toBe(false);
  });
});
