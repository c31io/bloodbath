import type { Colony } from "./colony.js";
import { season, settled, type Territory } from "./territory.js";
import type { HabitatId, OffspringCard, Sex, TraitId } from "./types.js";

export const LEGACY_POPULATION = 5;
export const DEADLINE = 30;
export type Ending = "legacy" | "lastEgg" | "collapse";
export type Mutation = "wings" | "reflex" | "fur" | "gills" | "resistance" | "kinship" | "reservoir";

export const MUTATIONS = {
  wings: { name: "Storm wings", source: "Fly in gusts or the fan · seconds", description: "Resist wind, but make 25% more noise" },
  reflex: { name: "Quick reflexes", source: "Dodge committed Swats", description: "Stronger takeoff and a longer escape window" },
  fur: { name: "Fur combs", source: "Feed on a dog or cat · ml", description: "Grip fur from farther away and raise less Suspicion" },
  gills: { name: "Deep breath", source: "Emerge from the drain", description: "Larvae hold their breath twice as long and resist currents" },
  resistance: { name: "Resistant cuticle", source: "Fly through repellent · seconds", description: "Lose 75% less Energy to repellent" },
  kinship: { name: "Strong lineage", source: "Complete Courtship", description: "Pass traits and mutations on more reliably" },
  reservoir: { name: "Deep reserves", source: "Carry at least 2 ml in one Night", description: "Carry 3.5 ml instead of 2.5 ml; take off slower when full" },
} satisfies Record<Mutation, { name: string; source: string; description: string }>;
export const THRESHOLDS: Record<Mutation, number> = {
  wings: 2, reflex: 2, fur: 0.8, gills: 1, resistance: 5, kinship: 1, reservoir: 1,
};
const genes = Object.keys(MUTATIONS) as Mutation[];

export interface Ancestor {
  id: string;
  motherId?: string;
  generation: number;
  name: string;
  sex: Sex;
  habitat: HabitatId;
  trait: TraitId | null;
  mutations: Mutation[];
  born: number;
  nights: number;
  blood: number;
  death?: string;
  died?: number;
}

/** All persisted values are JSON data. No entity IDs survive a Night. */
export interface Dynasty {
  endless: boolean;
  ending: Ending | null;
  occupied: Partial<Record<HabitatId, number>>;
  glassUses: number;
  humanFeeds: number;
  peak: number;
  blood: number;
  feedingRuns: number;
  courtships: number;
  heritage: Record<Mutation, number>;
  sprayDeployed: boolean;
  seed: number;
  explored: Territory[];
  emerged: boolean;
  adapted: boolean;
  dispersed: boolean;
  reserve: OffspringCard | null;
  family: Ancestor[];
  news: string[];
}

export function newDynasty(endless = false): Dynasty {
  return {
    endless, ending: null, occupied: {}, glassUses: 0, humanFeeds: 0,
    peak: 1, blood: 0, feedingRuns: 0, courtships: 0, sprayDeployed: false,
    seed: crypto.getRandomValues(new Uint32Array(1))[0]!, explored: [], emerged: false, adapted: false, dispersed: false,
    heritage: { wings: 0, reflex: 0, fur: 0, gills: 0, resistance: 0, kinship: 0, reservoir: 0 },
    reserve: null, family: [], news: [],
  };
}

export function report(colony: Colony, text: string): void {
  const { news } = colony.dynasty;
  news.unshift(`Night ${colony.night} · ${text}`);
  if (news.length > 12) news.pop();
}

export function remember(colony: Colony, card: OffspringCard): Ancestor {
  const { family } = colony.dynasty;
  const known = family.find(a => a.id === card.id);
  if (known) return known;
  const entry: Ancestor = {
    id: card.id, motherId: card.motherId, generation: card.generation ?? 1,
    name: card.name, sex: card.sex, trait: card.trait, habitat: card.habitat,
    mutations: card.mutations ?? [], born: colony.night, nights: 0, blood: 0,
  };
  family.push(entry);
  return entry;
}

export function recordDeath(colony: Colony, card: OffspringCard, reason: string): void {
  const member = remember(colony, card);
  member.death = reason;
  member.died = colony.night;
  report(colony, `${card.name} · ${reason}`);
}

export function hasMutation(card: OffspringCard, id: Mutation): boolean {
  return card.mutations?.includes(id) ?? false;
}

/** A behavior unlocks a heritable mutation, not an instant change to the parent. */
export function adapt(colony: Colony, gene: Mutation, amount: number): void {
  const { heritage } = colony.dynasty;
  if (amount <= 0 || heritage[gene] >= THRESHOLDS[gene]) return;
  heritage[gene] = Math.min(THRESHOLDS[gene], heritage[gene] + amount);
  if (heritage[gene] === THRESHOLDS[gene]) report(colony, `${MUTATIONS[gene].name} can now appear in the Brood.`);
}

/** Keep rarity ceilings intact. Genes are separate from rarity traits. A trained
 * dynasty always gets a winged choice, independent of the random trait rolls. */
export function inherit(d: Dynasty, mother: OffspringCard, brood: OffspringCard[], rng: () => number): void {
  const enabled = genes.filter(g => d.heritage[g] >= THRESHOLDS[g]);
  const strong = d.courtships > 0;
  const pilot = brood.find(c => c.sex === "female") ?? brood[0];
  const offset = enabled.length ? Math.floor(rng() * enabled.length) : 0;
  for (const [i, offspring] of brood.entries()) {
    offspring.motherId = mother.id;
    offspring.generation = (mother.generation ?? 1) + 1;
    const mutations = new Set<Mutation>();
    if (offspring === pilot && enabled.includes("wings")) mutations.add("wings");
    if (enabled.length) mutations.add(enabled[(offset + i) % enabled.length]!);
    const faithful = hasMutation(mother, "kinship") ? 0.95 : strong ? 0.8 : 0.4;
    if (mother.trait && offspring.trait && rng() < faithful) offspring.trait = mother.trait;
    for (const gene of mother.mutations ?? []) {
      if (rng() < faithful) mutations.add(gene);
    }
    offspring.mutations = [...mutations];
  }
}

export function occupiedCount(colony: Colony): number {
  return Object.keys(colony.dynasty.occupied).length;
}

/** Chapters are milestones, not timed gates. A short, successful season can
 * finish entirely outside, well before the first frost. */
export function legacyReady(colony: Colony): boolean {
  const d = colony.dynasty;
  return d.emerged && d.feedingRuns > 0 && d.explored.length >= 3 && settled(colony) >= 3 &&
    d.adapted && d.dispersed && colony.population >= LEGACY_POPULATION;
}

export function milestones(colony: Colony) {
  const d = colony.dynasty;
  const count = settled(colony);
  return [
    { chapter: "Emergence", range: "01", goal: "Grow from egg to first flight", progress: d.emerged ? "Airborne" : "Still in water", complete: d.emerged },
    { chapter: "First Blood", range: "02", goal: "Follow CO2 to a Host, feed and lay eggs", progress: `${d.feedingRuns} Feeding Runs`, complete: d.feedingRuns > 0 },
    { chapter: "Exploration", range: "03", goal: "Discover three territories", progress: `${d.explored.length} discovered`, complete: d.explored.length >= 3 },
    { chapter: "Expansion", range: "04", goal: "Lay at permanent Egg Spots in three outdoor territories", progress: `${count} / 3 occupied`, complete: count >= 3 },
    { chapter: "Adaptation", range: "05", goal: "Venture outside and survive a Night of gusts or rain", progress: d.adapted ? "Weathered" : "Find shelter", complete: d.adapted },
    { chapter: "Dispersal", range: "06", goal: "Cross the street to lay in the orchard barrel or construction tire", progress: d.dispersed ? "Established" : "Beyond the street", complete: d.dispersed },
    { chapter: "Legacy", range: "07", goal: `Sustain ${LEGACY_POPULATION} Population before winter`, progress: `${colony.population} / ${LEGACY_POPULATION} Population`, complete: d.ending === "legacy" },
  ];
}

export function objective(colony: Colony) {
  if (colony.dynasty.endless) return {
    chapter: "Endless survival", range: "∞", goal: "Keep the dynasty alive", progress: `Peak Population ${colony.dynasty.peak}`, complete: false,
  };
  const steps = milestones(colony);
  return steps.find(step => !step.complete) ?? steps[steps.length - 1]!;
}

export interface Defenses {
  fan: boolean;
  blanket: boolean;
  net: boolean;
  repellent: boolean;
  glassEmpty: boolean;
}

/** Read once at dusk for geometry and again between Nights for the chronicle. */
export function defenses(colony: Colony): Defenses {
  const d = colony.dynasty;
  return {
    blanket: d.humanFeeds >= 2,
    fan: d.peak >= 3,
    glassEmpty: (colony.night >= 13 || d.glassUses >= 2) && d.occupied.glass !== colony.night - 1,
    repellent: colony.night >= 13 || occupiedCount(colony) >= 3 || d.sprayDeployed,
    net: d.peak >= 8,
  };
}

export function responses(colony: Colony): string[] {
  const c = defenses(colony);
  const forecast = season(colony);
  const entries = [
    forecast.rain ? "Rain · take shelter beneath leaves. A puddle forms by the street."
      : forecast.gusts ? "Gusts · drift with the wind or shelter beneath leaves." : "Light wind · follow the drifting CO2 trails.",
    "Bedroom open · " + (forecast.windows[1] ? "west window open" : "west door only") +
      (forecast.windows[2] ? " · east window open" : " · east door only"),
  ];
  if (forecast.gathering) entries.push("Gathering · guests are in the backyard.");
  if (c.blanket) entries.push("Blanket · feed on the exposed face");
  if (c.fan) entries.push("Fan · fly in the current to develop Storm wings");
  if (c.glassEmpty) entries.push("Drinking glass emptied");
  if (c.repellent) entries.push("Repellent · fly above the green cloud near the window");
  if (c.net) entries.push("Mosquito net · enter the gold gap above the headboard from the center");
  if (!colony.dynasty.endless && colony.night === DEADLINE) entries.push("Winter arrives at dawn.");
  return entries;
}
