import type { Colony } from "./colony.js";
import type { HabitatId, OffspringCard, Sex, TraitId } from "./types.js";

export const DOMINION = 18;
export const DEADLINE = 30;
export type Ending = "freedom" | "dominion" | "lastEgg" | "collapse";
export type Mutation = "wings" | "reflex" | "fur" | "gills" | "resistance" | "kinship" | "reservoir";

export const MUTATIONS = {
  wings: { name: "Storm wings", source: "Fly in the fan · seconds", description: "Lead the escape and resist wind, but make 25% more noise" },
  reflex: { name: "Quick reflexes", source: "Dodge committed Swats", description: "Stronger takeoff and a longer escape window" },
  fur: { name: "Fur combs", source: "Feed on the cat · ml", description: "Grip the cat from farther away and raise less Suspicion" },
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
  escapedSpray: boolean;
  rallies: number;
  reserve: OffspringCard | null;
  family: Ancestor[];
  news: string[];
}

export function newDynasty(endless = false): Dynasty {
  return {
    endless, ending: null, occupied: {}, glassUses: 0, humanFeeds: 0,
    peak: 1, blood: 0, feedingRuns: 0, courtships: 0, sprayDeployed: false, escapedSpray: false, rallies: 0,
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

function hasPilot(d: Dynasty): boolean {
  return d.family.some(a => !a.death && a.mutations.includes("wings"));
}

export function flightReady(colony: Colony): boolean {
  const d = colony.dynasty;
  return d.peak >= 5 && occupiedCount(colony) >= 3 && d.escapedSpray && d.rallies >= 2 && hasPilot(d);
}

export function milestones(colony: Colony) {
  const d = colony.dynasty;
  const count = occupiedCount(colony);
  const pilot = hasPilot(d);
  return [
    { chapter: "The Foundress", range: "1–3", goal: "Feed and lay your first Brood", progress: `${d.feedingRuns} Feeding Runs`, complete: d.feedingRuns > 0 },
    { chapter: "The Bloodline", range: "4–7", goal: "Reach five Population", progress: `Peak ${d.peak} / 5`, complete: d.peak >= 5 },
    { chapter: "Infestation", range: "8–12", goal: "Establish three Egg Spots", progress: `${count} / 3 occupied`, complete: count >= 3 },
    { chapter: "The Reckoning", range: "13–17", goal: "Survive a Night with repellent", progress: d.escapedSpray ? "Survived" : "Avoid the cloud", complete: d.escapedSpray },
    { chapter: "Adaptation", range: "18–23", goal: d.heritage.wings >= THRESHOLDS.wings ? "Choose Storm wings from a Brood" : "Fly through the fan, then choose Storm wings", progress: pilot ? "Pilot ready" : `${d.heritage.wings.toFixed(1)} / 2 s in wind`, complete: pilot },
    { chapter: "The Exodus", range: "24–29", goal: "Rally at the right window pane on two Nights", progress: `${d.rallies} / 2 rallies`, complete: d.rallies >= 2 },
    { chapter: "Freedom", range: "30", goal: "Fly to the open window before fumigation", progress: flightReady(colony) ? "Ready to leave" : "Finish preparations", complete: d.ending === "freedom" },
  ];
}

export function objective(colony: Colony) {
  if (colony.dynasty.endless) return {
    chapter: "Endless survival", range: "∞", goal: "Keep the dynasty alive", progress: `Peak Population ${colony.dynasty.peak}`, complete: false,
  };
  const steps = milestones(colony);
  const index = [3, 7, 12, 17, 23, 29, Infinity].findIndex(end => colony.night <= end);
  const current = steps[index]!;
  const missed = steps.slice(0, index).find(s => !s.complete);
  if (!missed) return current;
  return { ...current, goal: missed.goal, progress: missed.progress, complete: false };
}

/** Read once at dusk for geometry and again between Nights for the chronicle. */
export function defenses(colony: Colony) {
  const d = colony.dynasty;
  return {
    blanket: d.humanFeeds >= 2,
    fan: d.peak >= 3,
    glassEmpty: (colony.night >= 13 || d.glassUses >= 2) && d.occupied.glass !== colony.night - 1,
    repellent: colony.night >= 13 || occupiedCount(colony) >= 3 || d.sprayDeployed,
    net: d.peak >= 8,
    windowOpen: !d.endless && colony.night === DEADLINE,
  };
}

export function responses(colony: Colony): string[] {
  const c = defenses(colony);
  const entries: string[] = [];
  if (c.blanket) entries.push("Blanket · feed on the exposed face");
  if (c.fan) entries.push("Fan · fly in the current to develop Storm wings");
  if (c.glassEmpty) entries.push("Drinking glass emptied");
  if (c.repellent) entries.push("Repellent · fly above the green cloud near the window");
  if (c.net) entries.push("Mosquito net · enter the gold gap above the headboard from the center");
  if (c.windowOpen) entries.push("Window open · fumigation at dawn");
  return entries;
}
