export type HostKind = "human" | "cat" | "dog";
export type HostStage = "asleep" | "stirring" | "awake" | "hunting";

export interface HostProfile {
  risePerSecond: number;
  proximityPerSecond: number;
  decayPerSecond: number;
  stirringAt: number;
  awakeAt: number;
  calmFloor: number;
}

/** World seconds. At ordinary Mosquito Time the warning lasts 1.25 seconds. */
export const SWAT_DELAY = 0.5;
export const HOST_PROFILE: Record<HostKind, HostProfile> = {
  human: { risePerSecond: 56, proximityPerSecond: 10, decayPerSecond: 26, stirringAt: 40, awakeAt: 75, calmFloor: 40 },
  dog: { risePerSecond: 84, proximityPerSecond: 14, decayPerSecond: 38, stirringAt: 30, awakeAt: 65, calmFloor: 30 },
  cat: { risePerSecond: 125, proximityPerSecond: 18, decayPerSecond: 34, stirringAt: 35, awakeAt: 70, calmFloor: 45 },
};

export interface HostState {
  suspicion: number;
  stage: HostStage;
  swatIn: number | null;
  swatLanded: boolean;
  hasSwatted: boolean;
}

export function createHostState(_kind: HostKind): HostState {
  return { suspicion: 0, stage: "asleep", swatIn: null, swatLanded: false, hasSwatted: false };
}

export interface HostTick {
  feeding: boolean;
  inReach: boolean;
  dt: number;
  stealthMod: number;
}

/** Once hunting, the Host commits. Check reach at the end of the warning,
 * not when feeding crosses the threshold. Carry excess time into the Swat. */
export function tickHost(state: HostState, kind: HostKind, p: HostTick): void {
  const profile = HOST_PROFILE[kind];
  state.swatLanded = false;
  if (state.swatIn !== null) {
    state.swatIn -= p.dt;
  } else if (p.feeding || p.inReach) {
    const rate = (p.feeding ? profile.risePerSecond : profile.proximityPerSecond) * p.stealthMod;
    state.suspicion += rate * p.dt;
    if (state.suspicion >= 100) {
      state.swatIn = SWAT_DELAY - (state.suspicion - 100) / rate;
      state.suspicion = 100;
    }
  } else {
    const floor = state.hasSwatted ? profile.calmFloor : 0;
    state.suspicion = Math.max(floor, state.suspicion - profile.decayPerSecond * p.dt);
  }

  if (state.swatIn !== null) {
    if (state.swatIn > 0) {
      state.stage = "hunting";
      return;
    }
    state.swatIn = null;
    state.swatLanded = p.inReach;
    state.hasSwatted = true;
    state.suspicion = profile.calmFloor;
  }
  state.stage = state.suspicion >= profile.awakeAt ? "awake"
    : state.suspicion >= profile.stirringAt || state.hasSwatted ? "stirring" : "asleep";
}
