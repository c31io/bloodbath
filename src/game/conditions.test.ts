import { describe, expect, it } from "vitest";
import { FOUNDER_CARD, newColony } from "../domain/colony.js";
import { EGG_SPOTS } from "./bedroom.js";
import { insideSolid } from "./collision.js";
import type { EggSpotC } from "./components.js";
import { conditionsFor, isSprayed, moveInBedroom, NET, SPRAY } from "./conditions.js";
import { inFlight } from "./flight.fixture.js";
import { hostOfKind, playerState, tickWorld } from "./night.js";

const rng = () => 0.5;

describe("Bedroom defenses", () => {
  it("blocks a landing through the blanket but leaves the face exposed", () => {
    const colony = newColony();
    colony.dynasty.humanFeeds = 2;
    const w = inFlight(colony, FOUNDER_CARD, { rng });
    const p = playerState(w)!;
    const human = hostOfKind(w, "human");
    Object.assign(p.pos, { x: 2.2, y: 1.05, z: 0.4 });
    w.res.input.interactPressed = true;
    tickWorld(w, 1 / 60);
    expect(p.mosquito.landedOn).not.toBe(human);
    Object.assign(p.pos, { x: 1.38, y: 0.8, z: 0.4 });
    w.res.input.interactPressed = true;
    tickWorld(w, 1 / 60);
    expect(p.mosquito.landedOn).toBe(human);
  });

  it("stops a fast crossing and a click through the net, but admits flight to the face through the opening", () => {
    const colony = newColony();
    colony.dynasty.peak = 8;
    colony.dynasty.humanFeeds = 2;
    const w = inFlight(colony, FOUNDER_CARD, { rng });
    const p = playerState(w)!;
    Object.assign(p.pos, { x: 0.6, y: 0.7, z: 0.4 });
    moveInBedroom(w.res.conditions, p.pos, { x: 7.8, y: 0, z: 0 }, 0.1);
    expect(p.pos.x).toBeLessThan(NET.gap.x);
    w.res.input.interactPressed = true;
    tickWorld(w, 1 / 60);
    expect(p.mosquito.landedOn).toBeNull();
    // Even with a clear line through the gap, clicking cannot skip the flight.
    Object.assign(p.pos, { x: 0.9, y: 0.94, z: 0.4 });
    w.res.input.interactPressed = true;
    tickWorld(w, 1 / 60);
    expect(p.mosquito.landedOn).toBeNull();
    Object.assign(p.pos, NET.gap, { x: 0.6 });
    moveInBedroom(w.res.conditions, p.pos, { x: 7.8, y: 0, z: 0 }, 0.1);
    expect(p.pos.x).toBeCloseTo(1.38);
    w.res.input.interactPressed = true;
    tickWorld(w, 1 / 60);
    expect(p.mosquito.landedOn).toBe(hostOfKind(w, "human"));
  });

  it("moves the solid diffuser with its cloud without changing a concurrent Night or covering a launch", () => {
    const colony = newColony();
    const quiet = conditionsFor(colony);
    colony.night = 13;
    colony.dynasty.peak = 8;
    colony.dynasty.humanFeeds = 2;
    const defended = conditionsFor(colony);
    expect(insideSolid(SPRAY.parked, defended.solids)).toBe(false);
    expect(insideSolid(SPRAY.active, defended.solids)).toBe(true);
    expect(insideSolid(SPRAY.parked, quiet.solids)).toBe(true);
    expect(insideSolid(SPRAY.active, quiet.solids)).toBe(false);
    expect(isSprayed({ ...SPRAY.active, y: 0.8 })).toBe(true);
    expect(isSprayed({ ...SPRAY.active, y: 1.5 })).toBe(false);
    for (const { anchor } of Object.values(EGG_SPOTS)) {
      const p = { ...anchor, y: anchor.y + 0.12 };
      expect(isSprayed(p)).toBe(false);
      moveInBedroom(defended, p, { x: 0, y: 1, z: 0 }, 0.5);
      expect(p.y).toBeCloseTo(anchor.y + 0.62);
    }
  });

  it("lets the last glass Brood emerge before removing the glass as a laying site", () => {
    const colony = newColony();
    colony.dynasty.glassUses = 2;
    colony.dynasty.occupied.glass = 2;
    const sites = (night: number) => {
      colony.night = night;
      const w = inFlight(colony, { ...FOUNDER_CARD, habitat: "saucer" }, { rng });
      return w.query("eggSpot").map((id) => w.get<EggSpotC>(id, "eggSpot")!.habitat);
    };
    expect(sites(3)).toContain("glass");
    expect(sites(4)).not.toContain("glass");
  });
});
