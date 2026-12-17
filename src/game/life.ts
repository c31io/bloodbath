import type { HabitatId } from "../domain/types.js";
import type { NightInput } from "./night.js";

export const HABITATS = {
  pond: { name: "Garden pond", description: "Plentiful food beneath the lily pads", food: 18, interval: Infinity },
  barrel: { name: "Rain barrel", description: "Rich food · competing larvae", food: 18, interval: 15 },
  birdbath: { name: "Birdbath", description: "Birds disturb the surface", food: 13, interval: 8 },
  pool: { name: "Swimming pool", description: "Scarce food · strong filter currents", food: 8, interval: Infinity },
  tire: { name: "Discarded tire", description: "Rich food · a lurking predator", food: 16, interval: Infinity },
  puddle: { name: "Rain puddle", description: "Temporary water · frequent raindrops", food: 12, interval: 6 },
  glass: { name: "Drinking glass", description: "Scarce food · still water", food: 6, interval: Infinity },
  saucer: { name: "Plant saucer", description: "Rich food · a hungry rival", food: 15, interval: 13 },
  bowl: { name: "Cat’s water bowl", description: "A thirsty cat disturbs the surface", food: 10, interval: 6 },
  drain: { name: "Drain", description: "Rich food · strong currents and a predator", food: 16, interval: 10 },
  vase: { name: "Forgotten vase", description: "Rich food · sheltered water", food: 18, interval: Infinity },
} as const;

export interface Swimmer {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

/** Side view of a drop. x: 0..16 left to right, y: 0..8 surface to bottom. */
export interface Life extends Swimmer {
  habitat: HabitatId;
  phase: "egg" | "larva" | "pupa" | "emergence";
  /** Seconds since entering this phase (not scaled by development speed). */
  age: number;
  /** Development within the phase, 0..1. */
  progress: number;
  /** Air and health, both 0..1. */
  air: number;
  health: number;
  /** Instar 1..4. Positive during the second after each molt. */
  instar: number;
  molt: number;
  eaten: number;
  needed: number;
  food: { x: number; y: number }[];
  predator: Swimmer | null;
  rival: Swimmer | null;
  /** Signed horizontal current in units per second. */
  current: number;
  /** Seconds until a disturbance at the surface; Infinity when safe. */
  warning: number;
  /** Seconds of invulnerability after injury. */
  hurt: number;
  accelerated: boolean;
  deepBreath: boolean;
}

export function awaken(habitat: HabitatId, accelerated: boolean, deepBreath: boolean): Life {
  return {
    habitat, accelerated, deepBreath, phase: "egg", age: 0, progress: 0,
    x: 8, y: 0.45, vx: 0, vy: 0, air: 1, health: 1, hurt: 0,
    instar: 1, molt: 0, eaten: 0, needed: accelerated ? 6 : 12,
    food: [], predator: null, rival: null, current: 0, warning: Infinity,
  };
}

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

function hatch(life: Life, rng: () => number): void {
  life.phase = "larva";
  life.age = life.progress = 0;
  const habitat = HABITATS[life.habitat];
  life.warning = habitat.interval;
  for (let i = 0; i < habitat.food; i++) {
    // Stratify horizontally, including a first meal a short dive below the egg.
    life.food.push({
      x: 1 + (i + rng()) * 14 / habitat.food,
      y: 1.3 + rng() * (life.habitat === "pond" ? 4.2 : 5.8),
    });
  }
  Object.assign(life.food[Math.floor(habitat.food / 2)]!, { x: 8, y: 2.3 });
  if (life.habitat === "saucer" || life.habitat === "barrel") {
    life.rival = { x: 2, y: 3, vx: 0, vy: 0 };
  }
  if (life.habitat === "drain" || life.habitat === "bowl" || life.habitat === "tire") {
    life.predator = { x: 14, y: 6, vx: -1.5, vy: 0 };
  }
}

/** Shared with the streaks marking the still band and return flow in the pool. */
export function poolCurrent(depth: number): number {
  return 2.2 * Math.tanh(4 - depth);
}

function swim(life: Life, input: NightInput, dt: number): void {
  const dive = input.down || input.brake;
  const rise = input.up || input.forward;
  const dx = Number(input.right) - Number(input.left);
  const dy = Number(dive) - Number(rise);
  const pupa = life.phase === "pupa";
  const stroke = (pupa ? 4 : 3.6) + 0.8 * Math.sin(life.age * 14);
  if (life.habitat === "pool") life.current = poolCurrent(life.y);
  else if (life.habitat === "drain") life.current = 2.5 * Math.sin(life.age * 1.15 + life.y * 0.4);
  const response = 1 - Math.exp(-dt * 11);
  life.vx += (dx * stroke + life.current * (life.deepBreath ? 0.4 : 1) - life.vx) * response;
  life.vy += ((dy ? dy * stroke : pupa ? -1.65 : -0.18) - life.vy) * response;
  life.x = clamp(life.x + life.vx * dt, 0.45, 15.55);
  life.y = clamp(life.y + life.vy * dt, 0.35, 7.6);
}

function approach(actor: Swimmer, x: number, y: number, speed: number, dt: number): void {
  const dx = x - actor.x, dy = y - actor.y;
  const rate = speed / Math.max(0.2, Math.hypot(dx, dy));
  actor.vx = dx * rate;
  actor.vy = dy * rate;
  actor.x += actor.vx * dt;
  actor.y += actor.vy * dt;
}

function feed(life: Life, dt: number, rng: () => number): void {
  const rival = life.rival;
  let closest = Infinity;
  let meal = life.food[0]!;
  for (const flake of life.food) {
    const distance = Math.hypot(life.x - flake.x, life.y - flake.y);
    const other = rival ? Math.hypot(rival.x - flake.x, rival.y - flake.y) : Infinity;
    if (distance < 0.53 || other < 0.42) {
      if (distance < 0.53) {
        life.eaten++;
        life.health = Math.min(1, life.health + 0.05);
      }
      // Keep replacement food outside both mouths, even with a constant RNG.
      flake.x = 1 + rng() * 14;
      flake.y = flake.y < 4 ? 5 + rng() * 2 : 1.4 + rng() * 1.6;
    } else if (other < closest) {
      closest = other;
      meal = flake;
    }
  }
  if (rival) approach(rival, meal.x, meal.y, 1.65, dt);
}

function injure(life: Life): void {
  if (life.hurt > 0) return;
  life.hurt = 1.6;
  life.health = Math.max(0, life.health - 0.38);
}

function survive(life: Life, dt: number): void {
  life.hurt = Math.max(0, life.hurt - dt);
  life.air = clamp(life.air + (life.y <= 0.6 ? 1.3 : life.deepBreath ? -0.05 : -0.1) * dt, 0, 1);
  if (!life.air) injure(life);
  life.warning -= dt;
  if (life.warning <= 0) {
    if (life.y < 2) {
      injure(life);
      life.vy = 9;
    }
    life.warning = HABITATS[life.habitat].interval;
  }
  const hunter = life.predator;
  if (!hunter) return;
  const distance = Math.hypot(hunter.x - life.x, hunter.y - life.y);
  if (distance < 0.72) injure(life);
  if (!life.hurt && distance < 3.4 && life.y > 1.5) {
    approach(hunter, life.x, life.y, 2.05, dt);
  } else {
    approach(hunter, 8 + 6 * Math.cos(life.age * 0.48), 5 + 1.6 * Math.sin(life.age * 0.85), 1.8, dt);
  }
}

/** Returns true only on a deliberate first takeoff, never on a held dive/ascend key. */
export function develop(life: Life, input: NightInput, dt: number, rng: () => number): boolean {
  life.age += dt;
  const elapsed = life.age * (life.accelerated ? 2 : 1);
  if (life.phase === "egg") {
    life.progress = Math.min(1, elapsed / 4);
    if (life.progress === 1 && input.interactPressed) hatch(life, rng);
    return false;
  }
  if (life.phase === "emergence") {
    life.progress = Math.min(1, elapsed / 7);
    return life.progress === 1 && input.spacePressed;
  }
  swim(life, input, dt);
  survive(life, dt);
  if (!life.health) return false;
  if (life.phase === "larva") {
    feed(life, dt, rng);
    life.progress = Math.min(1, elapsed / 32, life.eaten / life.needed);
    life.molt = Math.max(0, life.molt - dt);
    if (life.instar < 4 && life.progress >= life.instar / 4) {
      life.instar++;
      life.molt = 1;
    }
    if (life.progress === 1 && life.instar === 4) {
      life.phase = "pupa";
      life.age = life.progress = life.molt = 0;
      life.rival = null;
      life.food.length = 0;
      life.warning = life.accelerated ? 3 : 5;
    }
  } else {
    life.progress = Math.min(1, elapsed / 12);
    if (life.progress === 1 && life.y <= 0.6) {
      life.phase = "emergence";
      life.age = life.progress = life.vx = life.vy = life.current = life.hurt = 0;
      life.predator = null;
      life.warning = Infinity;
    }
  }
  return false;
}
