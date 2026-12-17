import type { Colony } from "./colony.js";
import type { HabitatId } from "./types.js";

export const TERRITORIES = {
  pond: "Garden pond", backyard: "Backyard", pool: "Swimming pool",
  street: "Street", orchard: "Orchard", works: "Construction site",
  cottage: "West cottage", bedroom: "Bedroom", porch: "East porch",
};
export type Territory = keyof typeof TERRITORIES;

type Point = { x: number; y: number; z: number };

export function indoors(p: Point): boolean {
  return p.y < 3 && Math.abs(p.z) <= 2.5 && Math.abs(p.x - 10 * Math.round(p.x / 10)) <= 3;
}

export function territoryAt({ x, z }: Point): Territory {
  if (z <= -14) return x < 0 ? "orchard" : "works";
  if (z <= -10) return "street";
  if (z <= -4) return x < -5 ? "pond" : x > 5 ? "pool" : "backyard";
  return x < -5 ? "cottage" : x > 5 ? "porch" : "bedroom";
}

const sites: Record<HabitatId, Territory> = {
  pond: "pond", birdbath: "backyard", barrel: "orchard", pool: "pool", tire: "works", puddle: "backyard",
  glass: "bedroom", bowl: "bedroom", vase: "bedroom", saucer: "bedroom", drain: "bedroom",
};

export function territoryOf(habitat: HabitatId): Territory {
  return sites[habitat];
}

/** Each of the five outdoor territories has exactly one permanent Egg Spot. */
export function settled({ dynasty: { occupied } }: Colony): number {
  let count = 0;
  for (const key in occupied) {
    if (key !== "puddle" && territoryOf(key as HabitatId) !== "bedroom") count++;
  }
  return count;
}

export interface Forecast {
  seed: number;
  rain: boolean;
  gusts: boolean;
  puddle: boolean;
  gathering: boolean;
  windows: boolean[];
  wind: Point;
}

/** Deterministic dusk forecast. The opening Nights teach flight, gusts and
 * rain in sequence. Thereafter each season varies without rerolling on load. */
export function season({ night, dynasty }: Colony): Forecast {
  const seed = (Math.imul(dynasty.seed, 1664525) + Math.imul(night, 1013904223)) >>> 0;
  const rain = night % 5 === 3;
  const gusts = night % 5 === 2 || (night > 3 && seed % 4 === 1);
  const angle = (seed >>> 8) * (Math.PI * 2 / 0x1000000);
  const speed = (gusts ? 0.75 : 0.25) + (seed & 255) / 1280;
  return {
    seed, rain, gusts, puddle: rain || night % 5 === 4,
    gathering: !rain && (night % 4 === 2 || (night > 3 && seed % 7 === 1)),
    windows: [true, (seed & 1) === 0, (seed & 2) === 0],
    wind: { x: Math.cos(angle) * speed, y: 0, z: Math.sin(angle) * speed },
  };
}
