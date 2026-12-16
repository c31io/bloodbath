import { describe, expect, it } from "vitest";
import { HOST_PROFILE, SWAT_DELAY, createHostState, tickHost, type HostKind } from "./suspicion.js";

const tickFeeding = (kind: HostKind, dt: number, stealthMod = 1) => {
  const host = createHostState(kind);
  tickHost(host, kind, { feeding: true, inReach: true, dt, stealthMod });
  return host;
};

describe("host stages", () => {
  it("a fresh host is asleep with zero suspicion", () => {
    const host = createHostState("human");
    expect(host.suspicion).toBe(0);
    expect(host.stage).toBe("asleep");
  });

  it("moves asleep -> stirring -> awake at profile thresholds", () => {
    const { stirringAt, awakeAt, risePerSecond } = HOST_PROFILE.human;
    const host = tickFeeding("human", stirringAt / risePerSecond);
    expect(host.stage).toBe("stirring");
    const host2 = tickFeeding("human", awakeAt / risePerSecond);
    expect(host2.stage).toBe("awake");
  });

  it("warns at peak Suspicion, then Swats even if feeding stops in reach", () => {
    const host = tickFeeding("human", 100 / HOST_PROFILE.human.risePerSecond);
    expect(host.stage).toBe("hunting");
    expect(host.swatLanded).toBe(false);
    tickHost(host, "human", { feeding: false, inReach: true, dt: SWAT_DELAY, stealthMod: 1 });
    expect(host.swatLanded).toBe(true);
    expect(host.stage).toBe("stirring");
    tickHost(host, "human", { feeding: false, inReach: false, dt: 0.01, stealthMod: 1 });
    expect(host.swatLanded).toBe(false);
  });

  it("carries excess time into the warning and misses a mosquito that has left", () => {
    const host = tickFeeding("human", 100 / HOST_PROFILE.human.risePerSecond + SWAT_DELAY / 2);
    expect(host.swatIn).toBeCloseTo(SWAT_DELAY / 2);
    tickHost(host, "human", { feeding: false, inReach: false, dt: SWAT_DELAY, stealthMod: 1 });
    expect(host.hasSwatted).toBe(true);
    expect(host.swatLanded).toBe(false);
    expect(host.stage).toBe("stirring");
  });
});

describe("suspicion rates", () => {
  it("rises while feeding, faster from the cat than the human", () => {
    const human = tickFeeding("human", 0.5);
    const cat = tickFeeding("cat", 0.5);
    expect(human.suspicion).toBeCloseTo(HOST_PROFILE.human.risePerSecond * 0.5);
    expect(cat.suspicion).toBeCloseTo(HOST_PROFILE.cat.risePerSecond * 0.5);
    expect(cat.suspicion).toBeGreaterThan(human.suspicion);
  });

  it("stealth slows the rise but never reverses it", () => {
    const host = tickFeeding("human", 1, 0.5);
    expect(host.suspicion).toBeCloseTo(HOST_PROFILE.human.risePerSecond * 0.5);
  });

  it("rises more slowly in proximity than while feeding", () => {
    const host = createHostState("human");
    tickHost(host, "human", { feeding: false, inReach: true, dt: 1, stealthMod: 1 });
    expect(host.suspicion).toBeGreaterThan(0);
    expect(host.suspicion).toBeLessThan(tickFeeding("human", 1).suspicion);
  });

  it("decays when the mosquito is out of reach", () => {
    const host = createHostState("human");
    host.suspicion = 60;
    tickHost(host, "human", { feeding: false, inReach: false, dt: 1, stealthMod: 1 });
    expect(host.suspicion).toBeCloseTo(60 - HOST_PROFILE.human.decayPerSecond);
  });

  it("never decays below zero", () => {
    const host = createHostState("human");
    tickHost(host, "human", { feeding: false, inReach: false, dt: 100, stealthMod: 1 });
    expect(host.suspicion).toBe(0);
  });

  it("does not decay below the calm floor right after a swat", () => {
    const host = tickFeeding("human", 100 / HOST_PROFILE.human.risePerSecond + SWAT_DELAY);
    const floor = host.suspicion;
    tickHost(host, "human", { feeding: false, inReach: false, dt: 10, stealthMod: 1 });
    expect(host.suspicion).toBe(floor);
  });
});
