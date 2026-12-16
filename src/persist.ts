import type { Colony } from "./domain/colony.js";
import type { OffspringCard } from "./domain/types.js";
import { newDynasty, remember } from "./domain/dynasty.js";

const KEY = "bloodbath.save.v1";

interface SaveShape {
  dynasty: Colony["dynasty"];
  endlessUnlocked: boolean;
  population: number;
  sp: number;
  skills: string[];
  roster: Colony["roster"];
  brood: Colony["brood"];
  generation: number;
  night: number;
}

/** Save the active Offspring at the front for reload, without counting it twice. */
export function saveColony(colony: Colony, active?: OffspringCard): void {
  const data: SaveShape = {
    dynasty: colony.dynasty,
    endlessUnlocked: colony.endlessUnlocked,
    population: colony.population,
    sp: colony.sp,
    skills: [...colony.skills],
    roster: active ? [active, ...colony.roster] : colony.roster,
    brood: colony.brood,
    generation: colony.generation,
    night: colony.night,
  };
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch {
    // private mode / storage full: play without persistence
  }
}

export function loadColony(): Colony | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as SaveShape;
    if (typeof data.population !== "number" || typeof data.night !== "number") return null;
    // Saves predating development contain only adult survivors in the roster.
    for (const adult of data.roster ?? []) {
      if (!adult.habitat) {
        adult.habitat = "glass";
        adult.rest = { x: 0, y: 1.5, z: 0, yaw: 0, pitch: 0 };
      }
    }
    const colony: Colony = {
      dynasty: data.dynasty ?? newDynasty(),
      endlessUnlocked: data.endlessUnlocked ?? false,
      population: data.population,
      sp: data.sp ?? 0,
      skills: new Set(data.skills ?? []),
      roster: data.roster ?? [],
      brood: data.brood ?? null,
      generation: data.generation ?? 1,
      night: data.dynasty ? data.night : 1,
    };
    if (!data.dynasty) {
      colony.dynasty.peak = colony.population;
      for (const member of colony.roster) remember(colony, member);
    }
    return colony;
  } catch {
    return null;
  }
}

export function clearSave(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // nothing to clean up
  }
}

