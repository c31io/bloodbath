import type { OffspringCard, SkillDef } from "./types.js";
import { DEADLINE, defenses, legacyReady, newDynasty, recordDeath, remember, report, type Dynasty } from "./dynasty.js";
import { season } from "./territory.js";

/**
 * The colony: abstract Population, unplayed Offspring, Skills, Skill Points.
 * Invariant: population == roster.length + 1 while a mosquito is being played.
 */
export interface Colony {
  dynasty: Dynasty;
  endlessUnlocked: boolean;
  population: number;
  sp: number;
  skills: Set<string>;
  roster: OffspringCard[];
  brood: OffspringCard[] | null;
  generation: number;
  night: number;
}

/** The colony's first female, played on Night 1. */
export const FOUNDER_CARD: OffspringCard = {
  id: "founder",
  habitat: "pond",
  name: "Culex the Foundress",
  sex: "female",
  rarity: "plain",
  trait: null,
};

export function newColony(): Colony {
  return {
    population: 1, sp: 0, skills: new Set(), roster: [], brood: null, generation: 1, night: 1,
    dynasty: newDynasty(), endlessUnlocked: false,
  };
}

/** A pending Brood belongs to the current Night. Even the final choice
 * counts before winter; only a continuing dynasty advances to another dusk. */
export function resolveSeason(colony: Colony, chosen?: OffspringCard): void {
  const d = colony.dynasty;
  if (d.ending || colony.brood) return;
  const won = !d.endless && legacyReady(colony);
  if (!won && (d.endless || colony.night < DEADLINE)) {
    advanceNight(colony);
    return;
  }
  if (chosen) colony.roster.unshift(chosen);
  if (won) {
    d.ending = "legacy";
    colony.endlessUnlocked = true;
    report(colony, "A new generation will rise across the neighborhood next spring.");
  } else {
    for (const card of colony.roster) recordDeath(colony, card, "Winter");
    endBloodline(colony);
  }
}

/** A picked Offspring becomes the next played mosquito: +1 Population. */
export function promoteOffspring(colony: Colony, card: OffspringCard): void {
  const d = colony.dynasty;
  const pending = colony.brood;
  const spare = pending?.find(c => c.id !== card.id);
  if (spare && (card.habitat === "pond" || card.habitat === "vase") && !d.reserve) {
    // A concealed sister is not playable Population unless the adults are lost.
    d.reserve = { ...spare, sex: "female" };
    report(colony, card.habitat === "pond" ? "An egg is sheltered among pond reeds." : "One egg lies hidden in the forgotten vase.");
  }
  colony.brood = null;
  colony.population++;
  d.peak = Math.max(d.peak, colony.population);
  remember(colony, card);
  if (pending) resolveSeason(colony, card);
}

/** A mosquito who finished her Night alive rejoins the colony pool. */
export function returnToRoster(colony: Colony, card: OffspringCard): void {
  colony.roster.push(card);
}

/** Who plays next Night: the oldest rostered Offspring, or a fresh Foundress. */
export function nextCharacter(colony: Colony): OffspringCard {
  return colony.roster.shift() ?? FOUNDER_CARD;
}

/**
 * A mosquito died (Swat, starvation, or a male spent on Courtship): -1 Population.
 * At zero the dynasty collapses: fresh colony, Skills and SP persist, generation advances.
 */
export function killMosquito(colony: Colony): { collapsed: boolean } {
  colony.population--;
  if (colony.population > 0) return { collapsed: false };
  endBloodline(colony);
  return { collapsed: colony.dynasty.ending === "collapse" };
}

export function endBloodline(colony: Colony): void {
  const { dynasty: d } = colony;
  d.ending = d.reserve ? "lastEgg" : "collapse";
  // Keep the chronicle until the player acknowledges the ending.
  colony.population = 1;
  colony.roster = d.reserve ? [d.reserve] : [];
  colony.brood = null;
  colony.generation++;
}

/** Species progress persists. Only the hidden egg can bridge two campaigns. */
export function restart(colony: Colony, endless: boolean): Colony {
  const next = newColony();
  next.skills = colony.skills;
  next.sp = colony.sp;
  next.endlessUnlocked = colony.endlessUnlocked;
  next.generation = colony.generation;
  const d = colony.dynasty;
  next.dynasty.endless = endless && next.endlessUnlocked;
  if (d.ending === "lastEgg" && d.reserve && !endless) {
    next.roster.push(d.reserve);
    next.dynasty.family = d.family;
    next.dynasty.heritage = d.heritage;
    remember(next, d.reserve);
    report(next, "The last egg survived. The neighborhood awakens to a new season.");
  }
  return next;
}

export function gainSkillPoints(colony: Colony, n: number): void {
  colony.sp += n;
}

/** Buy a Skill: full cost up front, each Skill once. */
export function purchaseSkill(colony: Colony, def: SkillDef): boolean {
  if (colony.skills.has(def.id) || colony.sp < def.cost) return false;
  colony.sp -= def.cost;
  colony.skills.add(def.id);
  return true;
}

export function advanceNight(colony: Colony): void {
  if (colony.dynasty.ending) return;
  colony.night++;
  const after = defenses(colony);
  if (after.repellent && !colony.dynasty.sprayDeployed) {
    colony.dynasty.sprayDeployed = true;
    report(colony, "Repellent now guards the approach to the window.");
  }
  if (after.glassEmpty && colony.dynasty.occupied.glass !== undefined) {
    delete colony.dynasty.occupied.glass;
    report(colony, "The glass was emptied. Its Egg Spot is gone.");
  }
  if (colony.dynasty.occupied.puddle && !season(colony).puddle) {
    delete colony.dynasty.occupied.puddle;
    report(colony, "The roadside puddle dried up.");
  }
  if (!colony.dynasty.endless && colony.night === DEADLINE) report(colony, "Last Night before winter.");
}
