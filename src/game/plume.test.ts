import { describe, expect, it } from "vitest";
import { FOUNDER_CARD, newColony } from "../domain/colony.js";
import type { Plume } from "./components.js";
import { inFlight } from "./flight.fixture.js";
import { findFirst, tickWorld, type NightWorld } from "./night.js";

const FAIR_RNG = () => 0.5;

describe("the CO2 plume", () => {
  it("advects with the air and rises, once particles have spawned", () => {
    const world: NightWorld = inFlight(newColony(), FOUNDER_CARD, { rng: FAIR_RNG, worldScale: 1 });
    const id = findFirst(world, "plume");
    const plume = world.get<Plume>(id, "plume")!;

    // Trace one living wisp. A continuous plume stays roughly centred as
    // older wisps are replaced at its origin.
    const x0 = plume.positions[0]!;
    const y0 = plume.positions[1]!;
    expect(plume.positions[plume.positions.length - 2]!).toBeGreaterThan(y0 + 0.5);

    tickWorld(world, 1.0);
    expect(plume.positions[0]).toBeGreaterThan(x0 + 0.03);
    expect(plume.positions[1]).toBeGreaterThan(y0 + 0.1);
    for (let i = 0; i < plume.life.length; i++) {
      expect(plume.life[i]).toBeGreaterThan(0);
    }
  });
});
