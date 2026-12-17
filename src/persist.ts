import type { Colony } from "./domain/colony.js";
import type { OffspringCard } from "./domain/types.js";
import { newDynasty, remember, report } from "./domain/dynasty.js";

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
    // Earlier bloodlines had no geography. Keep their adults, pending Brood,
    // ancestry, adaptations and unlocks; give them a whole season to explore.
    const migrated = !data.dynasty?.explored;
    const colony: Colony = {
      dynasty: migrated ? newDynasty() : data.dynasty,
      endlessUnlocked: data.endlessUnlocked ?? false,
      population: data.population,
      sp: data.sp ?? 0,
      skills: new Set(data.skills ?? []),
      roster: data.roster ?? [],
      brood: data.brood ?? null,
      generation: data.generation ?? 1,
      night: migrated ? 1 : data.night,
    };
    if (migrated) {
      const previous = data.dynasty;
      const d = colony.dynasty;
      if (previous) {
        d.peak = previous.peak;
        d.family = previous.family;
        d.blood = previous.blood;
        d.feedingRuns = previous.feedingRuns;
        d.courtships = previous.courtships;
        d.heritage = previous.heritage;
        d.reserve = previous.reserve;
        d.endless = previous.endless;
        if (previous.ending === "lastEgg" || previous.ending === "collapse") d.ending = previous.ending;
      } else {
        d.peak = colony.population;
      }
      d.emerged = colony.roster.some(member => member.rest) || d.feedingRuns > 0;
      if (!d.ending) for (const member of colony.roster) remember(colony, member);
      report(colony, "A new season begins. Explore the neighborhood beyond the Bedroom window.");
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

