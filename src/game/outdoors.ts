import { indoors } from "../domain/territory.js";
import { LEAVES } from "./block.js";
import type { Pos } from "./components.js";
import { playerState, type NightWorld, type PlayerRef } from "./night.js";

const { sin, cos, PI } = Math;
const TAU = 2 * PI;

// The same surfaces, trajectories and clocks drive contacts and their silhouettes.
export const WEB = { y: 0.65, z: -6.5, ry: 0.56, rz: 0.67, catchTime: 3 };
export const ROAD = { z: -12, halfLength: 1.8, halfWidth: 0.8, roof: 1.36, speed: 7 };
export const SPRINKLER = { x: 4.5, y: 0.24, z: -5.9, reach: 2.7, duration: 3.8 };

export function jetHeight(fraction: number): number {
  return (1 - fraction) * (SPRINKLER.y + 5 * fraction);
}

interface Flyer extends Pos {
  yaw: number;
  bank: number;
  visible: boolean;
  threatening: boolean;
}

export interface Outdoors {
  /** Elapsed world time (Mosquito Time) and time since adult control, respectively. */
  time: number;
  age: number;
  /** Ambient air and precipitation; wind and rain are the exposure at the player. */
  air: Pos;
  shower: number;
  wind: Pos;
  rain: number;
  sheltered: boolean;
  warning: string;
  vibration: number;
  source: Pos;
  carX: number;
  jetAngle: number;
  /** Positive during the warning/countdown, negative for the duration of the spray. */
  jetIn: number;
  webX: number | null;
  stuck: number;
  pond: Flyer;
  pool: Flyer;
  bat: Flyer;
  strikeAt: number;
  target: Pos;
}

function flyer(): Flyer {
  return { x: 0, y: 0, z: 0, yaw: 0, bank: 0, visible: false, threatening: false };
}

export function createOutdoors(w: NightWorld): Outdoors {
  const { conditions, colony } = w.res;
  return {
    time: 0, age: 0, air: { ...conditions.wind }, wind: { x: 0, y: 0, z: 0 },
    shower: conditions.rain ? 0.8 : 0, rain: 0, sheltered: false, warning: "", vibration: 0,
    source: { x: 0, y: 0, z: 0 }, carX: -32, jetAngle: 0, jetIn: 4,
    webX: colony.night === 1 ? null : conditions.seed % 2 ? 5 : -5, stuck: 0,
    pond: flyer(), pool: flyer(), bat: flyer(), strikeAt: -10, target: { x: 0, y: 0, z: 0 },
  };
}

/** Also used to stop falling drops on top of the same leaves. */
export function leafCover(x: number, y: number, z: number): boolean {
  for (const { center, size } of LEAVES) {
    if (y <= center.y + size.y * 0.5 && Math.abs(center.x - x) <= size.x * 0.5 &&
      Math.abs(center.z - z) <= size.z * 0.5) return true;
  }
  return false;
}

function warn(o: Outdoors, strength: number, warning: string, x: number, y: number, z: number): void {
  if (strength <= o.vibration) return;
  o.vibration = strength;
  o.warning = warning;
  o.source.x = x;
  o.source.y = y;
  o.source.z = z;
}

function lose(w: NightWorld, p: PlayerRef, cause: string): void {
  p.mosquito.alive = false;
  w.res.night.hazard = cause;
  w.res.night.outcome = "lostOutside";
}

function distanceSq(a: Pos, b: Pos): number {
  return (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2;
}

/** Dragonflies skim the margins, never the emergence/laying point. Far patrols
 * can resume from clock phase alone; no per-frame steering outside the yard. */
function patrol(w: NightWorld, p: PlayerRef, insect: Flyer, x: number, z: number, radius: number, phase: number): void {
  const o = w.res.outdoors;
  insect.visible = (p.pos.x - x) ** 2 + (p.pos.z - z) ** 2 < 14 ** 2;
  insect.threatening = false;
  if (!insect.visible) return;
  const a = phase + 0.28 * sin(phase * 3);
  insect.x = x + radius * cos(a);
  insect.z = z + radius * sin(a);
  insect.y = 0.77 + 0.22 * sin(2 * a);
  insect.yaw = -a;
  insect.bank = -0.28 + 0.14 * sin(phase * 5);
  // Allow time to learn the flight controls, including a bad first takeoff.
  if (o.age < 5 || o.sheltered || p.pos.y > 1.46) return;
  const d = distanceSq(insect, p.pos);
  if (d >= 1.35 ** 2) return;
  insect.threatening = true;
  warn(o, 0.92 - 0.32 * d, "Dragonfly · climb above the water", insect.x, insect.y, insect.z);
  if (o.age >= 7 && d < 0.19 ** 2) {
    lose(w, p, x < 0 ? "A dragonfly caught you over the pond." : "A dragonfly caught you over the pool.");
  }
}

/** Lock onto a point, not the player: a dodge during the tell always works.
 * After a pass the bat peels back up to its circuit, with time to get clear. */
function hunt(w: NightWorld, p: PlayerRef, phase: number): void {
  const o = w.res.outdoors;
  const b = o.bat;
  const x = 12 * sin(phase), y = 4.7 + 0.82 * sin(phase * 3), z = -10 + 4.5 * sin(phase * 2);
  b.visible = (p.pos.x - x) ** 2 + (p.pos.z - z) ** 2 < 20 ** 2;
  b.threatening = false;
  if (!b.visible) return;
  const oldX = b.x, oldZ = b.z;
  b.x = x; b.y = y; b.z = z;
  if (o.time > o.strikeAt + 3 && p.pos.y > 3.2 && !o.sheltered && distanceSq(p.pos, b) < 3.4 ** 2) {
    Object.assign(o.target, p.pos);
    o.strikeAt = o.time + 1.1;
  }
  const until = o.strikeAt - o.time;
  if (until > -1.6) {
    const blend = 0.5 + 0.5 * cos(PI * until / (until > 0 ? 1.1 : 1.6));
    b.x += (o.target.x - x) * blend;
    b.y += (o.target.y - y) * blend;
    b.z += (o.target.z - z) * blend;
    if (until > -0.2 && p.pos.y > 2.9 && !o.sheltered) {
      b.threatening = true;
      warn(o, Math.min(1, 0.98 - 0.42 * until), "Bat diving · drop or veer away", b.x, b.y, b.z);
      if (until <= 0.18 && distanceSq(b, p.pos) < 0.32 ** 2) lose(w, p, "A bat snatched you out of the sky.");
    }
  }
  if (oldX !== b.x || oldZ !== b.z) b.yaw = Math.atan2(b.x - oldX, b.z - oldZ);
  b.bank = 0.42 * sin(2 * phase);
}

function traffic(w: NightWorld, p: PlayerRef): void {
  const o = w.res.outdoors;
  const ahead = p.pos.x - o.carX;
  const across = Math.abs(p.pos.z - ROAD.z);
  if (ahead < -ROAD.halfLength || ahead > 14 || across > 1.75 || p.pos.y > 1.95) return;
  warn(o, 1 - Math.max(0, ahead - ROAD.halfLength) * 0.05, "Car approaching · climb or leave the road",
    o.carX, ROAD.roof, ROAD.z);
  if (ahead <= ROAD.halfLength && across <= ROAD.halfWidth) {
    // Low hood and trunk, taller glasshouse between them.
    const height = Math.abs(ahead + 0.14) < 0.93 ? ROAD.roof : 0.8;
    if (p.pos.y < height) lose(w, p, "A passing car caught you crossing the street.");
  }
}

function web(w: NightWorld, p: PlayerRef, dt: number): void {
  const o = w.res.outdoors;
  if (o.webX === null) return;
  const x = Math.abs(p.pos.x - o.webX);
  const r2 = ((p.pos.y - WEB.y) / WEB.ry) ** 2 + ((p.pos.z - WEB.z) / WEB.rz) ** 2;
  if (x < 0.13 && r2 < 1) {
    o.stuck += dt;
    // Silk checks forward momentum, but leaves enough lift to tear free.
    const drag = Math.exp(-6 * dt);
    p.vel.x *= drag;
    p.vel.z *= drag;
    warn(o, 1, "Caught in silk · boost clear!", o.webX, WEB.y, WEB.z);
    if (o.stuck >= WEB.catchTime) lose(w, p, "A spider found you tangled in its web.");
  } else {
    o.stuck = 0;
    if (x < 1.8 && r2 < 1.65) warn(o, 0.8 - 0.28 * x, "Spider web · fly over the gate", o.webX, WEB.y, WEB.z);
  }
}

function sprinkler(o: Outdoors, p: PlayerRef, dt: number): number {
  if (o.jetIn > 1 || p.pos.y > 1.95) return 0;
  const x = p.pos.x - SPRINKLER.x, z = p.pos.z - SPRINKLER.z;
  const f = Math.sqrt(x * x + z * z) / SPRINKLER.reach;
  if (f > 1.15 || x > 0.4) return 0;
  if (o.jetIn > 0) {
    warn(o, 0.48, "Sprinkler priming · climb", SPRINKLER.x, SPRINKLER.y, SPRINKLER.z);
    return 0;
  }
  const dx = -cos(o.jetAngle), dz = sin(o.jetAngle);
  const side = Math.abs(x * dz - z * dx);
  const high = Math.abs(p.pos.y - jetHeight(f));
  if (x * dx + z * dz < -0.15 || side > 0.95 || high > 0.7) return 0;
  if (f > 1 || side > 0.15 + 0.27 * f || high > 0.25) {
    warn(o, 0.54, "Sprinkler sweeping · climb", SPRINKLER.x, SPRINKLER.y, SPRINKLER.z);
    return 0;
  }
  warn(o, 0.9, "Drenched · leave the spray!", SPRINKLER.x, SPRINKLER.y, SPRINKLER.z);
  if (p.mosquito.landedOn === null) {
    p.vel.x += dx * 6 * dt;
    p.vel.z += dz * 6 * dt;
    p.vel.y += (0.5 - f) * 9 * dt;
  }
  return 12;
}

export function tickOutdoors(w: NightWorld, dt: number): void {
  const { conditions: c, outdoors: o, night } = w.res;
  const p = playerState(w);
  if (!p) return;
  o.age += dt;
  const t = o.time += dt * night.worldScale;
  const offset = (c.seed % 997) / 997;
  const phase = TAU * offset;
  const gust = c.gusts ? 1 + 0.48 * sin(t * 1.65 + phase) : 1;
  o.air.x = c.wind.x * gust;
  o.air.z = c.wind.z * gust;
  o.shower = c.rain ? 0.76 + 0.24 * sin(t * 2 + phase) : 0;
  o.warning = "";
  o.vibration = 0;
  const inside = indoors(p.pos);
  o.sheltered = inside || leafCover(p.pos.x, p.pos.y, p.pos.z);
  const exposure = inside ? 0 : o.sheltered ? 0.14 : 1;
  o.wind.x = o.air.x * exposure;
  o.wind.z = o.air.z * exposure;
  o.wind.y = 0;
  o.rain = o.sheltered ? 0 : o.shower;

  // Turn around well past the playable block so a crossing never starts beside the eye.
  o.carX = (t * ROAD.speed + offset * 64) % 64 - 32;
  o.jetIn = 12 - ((t + offset * 6) % (12 + SPRINKLER.duration));
  o.jetAngle = 0.94 * sin(-o.jetIn * 2.6);
  patrol(w, p, o.pond, -9, -6.5, 1.25, PI + t * 1.12);
  patrol(w, p, o.pool, 10, -7, 1.57, phase + t * 0.95);
  hunt(w, p, phase + t * 0.38);
  if (inside) return;
  traffic(w, p);
  web(w, p, dt);
  if (!p.mosquito.alive) return;
  const spray = sprinkler(o, p, dt);
  if (o.rain && p.mosquito.landedOn === null) {
    // Rain batters wings in pulses. Even in the heaviest burst lift can win.
    p.vel.y -= o.rain * (0.72 + 0.52 * sin(11 * t + phase)) * dt;
  }
  const drain = spray + (o.stuck ? 6 : 0) + o.rain * 1.2;
  if (drain) {
    p.mosquito.energy = Math.max(0, p.mosquito.energy - dt * drain);
    if (!p.mosquito.energy) lose(w, p, spray ? "The sprinkler soaked your wings." :
      o.stuck ? "You ran out of energy fighting the web." : "Flying in the rain exhausted you.");
  }
}
