import { drainEnergy, FEED_ENERGY_REGEN, sipNectar } from "../domain/resources.js";
import { tickHost } from "../domain/suspicion.js";
import { HERO_BODY, PLUME_COUNT, type EggSpotC, type FemalePath, type Fan, type Host, type Mosquito, type Plant, type Plume, type Pos } from "./components.js";
import { ROOM } from "./bedroom.js";
import { develop } from "./life.js";
import { aimedPerch, move, nearestPerch, sweep, type Collider } from "./collision.js";
import {
  playerState,
  type NightAction,
  type PlayerRef,
  type NightState,
  type NightWorld,
} from "./night.js";

/** Tuning constants for one Night. */
export const PASSIVE_DRAIN_FEMALE = 0.35;
export const PASSIVE_DRAIN_MALE = 0.5;
export const FLIGHT_DRAIN = 2.0;
export const COURTSHIP_DRAIN = 4.0;
export const DRINK_RATE = 0.35; // ml per second
export const LAND_RANGE = 0.6;
export const SIP_RANGE = 0.7;
export const SPOT_RANGE = 0.9;
export const SWAT_RADIUS = 0.42;
export const COURTSHIP_START_RANGE = 1.2;
export const COURTSHIP_TOLERANCE = 0.4;
export const COURTSHIP_RESONANCE_RATE = 14;
export const COURTSHIP_LOSE_RATE = 40;

const UP = { x: 0, y: 1, z: 0 };

function furniture(w: NightWorld, pos: Pos, range: number): NightAction | null {
  let choice: NightAction | null = null;
  for (const id of w.query("collider")) {
    if (w.has(id, "host")) continue;
    const perch = nearestPerch(w.get<Collider>(id, "collider")!, pos, range);
    if (!perch) continue;
    range = perch.distance;
    choice = { kind: "perch", id, ...perch };
  }
  return choice;
}

/** Resolve one choice for both the preview and click. Hosts compete with
 * Nectar and Egg Spots by distance; furniture is a fallback. */
function chooseAction(w: NightWorld, p: PlayerRef): NightAction | null {
  const { pos, mosquito } = p;
  if (mosquito.landedOn !== null) return null;
  let action: NightAction | null = null;
  let distance = Infinity;
  for (const id of w.query("host")) {
    const perch = nearestPerch(w.get<Collider>(id, "collider")!, pos, Math.min(distance, LAND_RANGE));
    if (!perch) continue;
    distance = perch.distance;
    action = { kind: "host", id, ...perch };
  }
  for (const id of w.query("plant")) {
    const point = w.get<Pos>(id, "pos")!;
    const d = Math.hypot(pos.x - point.x, pos.y - point.y, pos.z - point.z);
    if (d >= SIP_RANGE || d >= distance) continue;
    distance = d;
    action = { kind: "nectar", id, point, normal: UP };
  }
  if (mosquito.sex === "female" && w.res.night.blood > 0 && !w.res.night.eggSpot) {
    for (const id of w.query("eggSpot")) {
      if (w.get<EggSpotC>(id, "eggSpot")!.used) continue;
      const point = w.get<Pos>(id, "pos")!;
      const d = Math.hypot(pos.x - point.x, pos.y - point.y, pos.z - point.z);
      if (d >= SPOT_RANGE || d >= distance) continue;
      distance = d;
      action = { kind: "eggs", id, point, normal: UP };
    }
  }
  action ??= furniture(w, pos, LAND_RANGE);
  if (action?.kind === "perch" || action?.kind === "host") {
    const { yaw, pitch } = mosquito;
    const horizontal = Math.cos(pitch) * LAND_RANGE;
    const aimed = aimedPerch(w.get<Collider>(action.id, "collider")!, pos, {
      x: -Math.sin(yaw) * horizontal, y: Math.sin(pitch) * LAND_RANGE, z: -Math.cos(yaw) * horizontal,
    });
    if (aimed) Object.assign(action, aimed);
  }
  return action;
}

function interact(w: NightWorld, p: PlayerRef, action: NightAction): void {
  const { mosquito, pos, vel } = p;
  const { night } = w.res;
  const { id } = action;
  if (action.kind === "nectar") {
    mosquito.energy = Math.min(mosquito.maxEnergy, mosquito.energy + sipNectar(w.get<Plant>(id, "plant")!));
    night.sips++;
  } else if (action.kind === "eggs") {
    const spot = w.get<EggSpotC>(id, "eggSpot")!;
    spot.used = true;
    night.eggSpot = spot.habitat;
    night.action = null;
  } else {
    const anchor = w.get<Pos>(id, "pos")!;
    mosquito.perch.x = action.eye.x - anchor.x;
    mosquito.perch.y = action.eye.y - anchor.y;
    mosquito.perch.z = action.eye.z - anchor.z;
    Object.assign(mosquito.perchNormal, action.normal);
    mosquito.landedOn = id;
    mosquito.escapeTime = 0;
    Object.assign(pos, action.eye);
    if (action.kind === "perch") night.rest = { ...pos, yaw: mosquito.yaw, pitch: mosquito.pitch };
    vel.x = vel.y = vel.z = 0;
    night.action = null;
  }
}

/** Camera-space offset of the body tip (nose and wings) for a view
 *  orientation: the point the sim keeps out of the room shell so nose-first
 *  flight rests the body ON the wall with the eye holding back. Matches the
 *  fp hero mount in view.ts (YXZ yaw-pitch, roll is cosmetic only). */
export function bodyOffset(yaw: number, pitch: number): Pos {
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  const sy = Math.sin(yaw), cy = Math.cos(yaw);
  const oy = -HERO_BODY.down, oz = -(HERO_BODY.fwd + HERO_BODY.reach);
  const y1 = oy * cp - oz * sp;
  const z1 = oy * sp + oz * cp;
  return { x: sy * z1, y: y1, z: cy * z1 };
}

function easeApproach(pos: Pos, vel: Pos, mosquito: Mosquito): void {
  const speed = Math.hypot(vel.x, vel.y, vel.z);
  if (speed < 0.25) return;
  const scale = 0.45 / speed;
  const hit = sweep(pos, { x: vel.x * scale, y: vel.y * scale, z: vel.z * scale });
  if (hit) {
    const n = hit.normal;
    const excess = -(vel.x * n.x + vel.y * n.y + vel.z * n.z) - (0.25 + hit.time);
    if (excess > 0) {
      vel.x += n.x * excess;
      vel.y += n.y * excess;
      vel.z += n.z * excess;
    }
  }
  const tip = bodyOffset(mosquito.yaw, mosquito.pitch);
  const x = pos.x + (vel.x > 0 ? Math.max(0, tip.x) : Math.min(0, tip.x));
  const z = pos.z + (vel.z > 0 ? Math.max(0, tip.z) : Math.min(0, tip.z));
  vel.x = approachLimit(vel.x, vel.x > 0 ? ROOM.maxX - x : x - ROOM.minX);
  vel.z = approachLimit(vel.z, vel.z > 0 ? ROOM.maxZ - z : z - ROOM.minZ);
  vel.y = approachLimit(vel.y, vel.y > 0 ? ROOM.height - pos.y - Math.max(0, tip.y) : pos.y);
}

function approachLimit(speed: number, gap: number): number {
  return Math.sign(speed) * Math.min(Math.abs(speed), 0.25 + Math.max(0, gap - HERO_BODY.margin) * 2.5);
}

function frozen(night: NightState): boolean {
  return night.dawn <= 0 || night.outcome !== "alive";
}


/** Drain Energy; starvation kills at zero. */
function drainOrStarve(mosquito: Mosquito, night: NightState, dt: number, rate: number): void {
  mosquito.energy = drainEnergy(mosquito.energy, { dt, rate });
  if (mosquito.energy <= 0) {
    mosquito.alive = false;
    night.outcome = "starved";
  }
}

/** Reacquire the surface in this Night's ECS, independent of entity ordering. */
function settle(w: NightWorld, p: PlayerRef): void {
  move(p.pos, p.vel, 0);
  const choice = furniture(w, p.pos, Infinity);
  if (choice) interact(w, p, choice);
}

/** Register the headless-safe logic systems, in tick order. */
export function registerLogicSystems(world: NightWorld): void {
  if (world.res.night.rest) settle(world, playerState(world)!);
  const adult = (name: string, update: (w: NightWorld, dt: number) => void) =>
    world.system(name, (w, dt) => { if (!w.res.life) update(w, dt); });

  // The Bedroom's fixed fan drives flight, dust and CO2 from one wind field.
  const fanId = world.query("fan")[0]!;
  const fan = world.get<Fan>(fanId, "fan")!;
  const fp = world.get<Pos>(fanId, "pos")!;
  const blast = { x: 0, y: 0, z: 0 };
  const depth = 1.4;
  const inBlast = (x: number, y: number, z: number) =>
    y < fp.y && y > fp.y - depth && (x - fp.x) ** 2 + (z - fp.z) ** 2 < fan.radius ** 2;
  const drift = { x: 0.06, y: 0, z: 0.02 };
  const carry = 0.24;

  adult("fan", (w, dt) => {
    const { night } = w.res;
    if (frozen(night)) return;
    fan.angle = (fan.angle + fan.angularSpeed * dt * night.worldScale) % (Math.PI * 2);
    const force = fan.strength * 5;
    blast.x = Math.cos(fan.angle) * force;
    blast.y = -0.4 * force;
    blast.z = Math.sin(fan.angle) * force;
    const { dust } = fan;
    for (let i = 0; i < dust.length; i += 3) {
      dust[i]! += blast.x * carry * dt;
      dust[i + 1]! += blast.y * carry * dt;
      dust[i + 2]! += blast.z * carry * dt;
      if (inBlast(dust[i]!, dust[i + 1]!, dust[i + 2]!)) continue;
      const angle = Math.random() * 2 * Math.PI;
      const radius = Math.sqrt(Math.random()) * fan.radius;
      dust[i] = fp.x + Math.cos(angle) * radius;
      dust[i + 1] = fp.y - Math.random() * depth;
      dust[i + 2] = fp.z + Math.sin(angle) * radius;
    }
  });


  // CO2 trails advect with the air: buoyancy plus the shared wind field.
  adult("plumes", (w, dt) => {
    const night = w.res.night;
    if (frozen(night)) return;
    for (const id of w.query("plume")) {
      const plume = w.get<Plume>(id, "plume")!;
      const src = w.get<Pos>(id, "pos")!;
      for (let i = 0; i < PLUME_COUNT; i++) {
        plume.life[i]! -= dt;
        if (plume.life[i]! <= 0) {
          plume.positions[i * 3] = src.x + (Math.random() - 0.5) * 0.06;
          plume.positions[i * 3 + 1] = src.y + 0.05;
          plume.positions[i * 3 + 2] = src.z + (Math.random() - 0.5) * 0.06;
          plume.vel[i * 3] = (Math.random() - 0.5) * 0.05;
          plume.vel[i * 3 + 1] = 0.17 + Math.random() * 0.06;
          plume.vel[i * 3 + 2] = (Math.random() - 0.5) * 0.05;
          plume.life[i] = 4.5 + Math.random();
        }
        const j = i * 3;
        const { positions, vel } = plume;
        const blown = inBlast(positions[j]!, positions[j + 1]!, positions[j + 2]!);
        positions[j]! += (vel[j]! + (blown ? blast.x * carry : drift.x)) * dt;
        positions[j + 1]! += (vel[j + 1]! + (blown ? blast.y * carry : 0)) * dt;
        positions[j + 2]! += (vel[j + 2]! + (blown ? blast.z * carry : drift.z)) * dt;
      }
    }
  });
  adult("femalePath", (w, dt) => {
    const { night } = w.res;
    if (frozen(night)) return;
    for (const id of w.query("femalePath")) {
      const path = w.get<FemalePath>(id, "femalePath")!;
      path.t += dt * 1.2 * night.worldScale;
      const pos = w.get<Pos>(id, "pos")!;
      pos.x = 1.2 * Math.sin(path.t);
      pos.y = 1.7 + 0.25 * Math.sin(2 * path.t);
      pos.z = 1.2 * Math.cos(path.t);
    }
  });

  adult("flight", (w, dt) => {
    const { input, night } = w.res;
    const p = playerState(w);
    if (!p) return;
    const { mosquito, pos } = p;
    const vel = p.vel;
    mosquito.escapeTime = Math.max(0, mosquito.escapeTime - dt);
    // Click at the displayed position, before thrust can move the player
    // over a boundary into another interaction. Resolve embedded starts too.
    if (input.interactPressed && mosquito.landedOn === null && !frozen(night)) {
      move(pos, vel, 0);
      const choice = chooseAction(w, p);
      if (choice) interact(w, p, choice);
      if (night.eggSpot) return;
    }
    if (mosquito.landedOn !== null) {
      const anchor = w.get<Pos>(mosquito.landedOn, "pos")!;
      pos.x = anchor.x + mosquito.perch.x;
      pos.y = anchor.y + mosquito.perch.y;
      pos.z = anchor.z + mosquito.perch.z;
      // Keep the eye a near-plane-clearing distance inside the Bedroom shell.
      pos.x = Math.max(ROOM.minX + 0.06, Math.min(ROOM.maxX - 0.06, pos.x));
      pos.y = Math.max(0.04, Math.min(ROOM.height - 0.06, pos.y));
      pos.z = Math.max(ROOM.minZ + 0.06, Math.min(ROOM.maxZ - 0.06, pos.z));
      vel.x = 0;
      vel.y = 0;
      vel.z = 0;
      const pool = w.get<Host>(mosquito.landedOn, "host")?.pool;
      mosquito.feeding = mosquito.sex === "female" && input.interactHeld && (pool?.remaining ?? 0) > 0;
      if (input.spacePressed) {
        mosquito.landedOn = null;
        mosquito.feeding = false;
        // Launch away from the actual touch point, including walls and undersides.
        const normal = mosquito.perchNormal;
        const push = pool ? 2.1 : 1.2;
        vel.x = normal.x * push;
        vel.y = normal.y * push;
        vel.z = normal.z * push;
        if (pool) mosquito.escapeTime = 0.45;
      }
      drainOrStarve(mosquito, night, dt, mosquito.sex === "male" ? PASSIVE_DRAIN_MALE : PASSIVE_DRAIN_FEMALE);
      return;
    }

    // free flight: bank toward the cursor, thrust forward
    mosquito.yaw -= input.mouseDX * 0.0023;
    mosquito.pitch = Math.max(-1.2, Math.min(1.2, mosquito.pitch - input.mouseDY * 0.0023));
    mosquito.roll = Math.max(-0.6, Math.min(0.6, -input.mouseDX * 0.0009));

    const side = Number(input.right) - Number(input.left);
    const forward = Number(input.forward);
    const powered = !input.brake && (forward !== 0 || side !== 0);
    const thrust = powered ? (input.boost ? 6 : 3.5) * dt * mosquito.speedMod / Math.hypot(forward, side) : 0;
    const cy = Math.cos(mosquito.yaw), sy = Math.sin(mosquito.yaw);
    const cp = Math.cos(mosquito.pitch);
    vel.x += (side * cy - forward * sy * cp) * thrust;
    vel.z += (-side * sy - forward * cy * cp) * thrust;
    vel.y += Math.sin(mosquito.pitch) * forward * thrust;
    if (!input.brake) vel.y += (Number(input.up) - Number(input.down)) * 1.5 * dt;

    const blown = inBlast(pos.x, pos.y, pos.z);
    const wind = blown ? blast : drift;
    const windStep = input.brake ? 0 : blown ? mosquito.windMod * dt : dt;
    const drag = Math.max(0, 1 - (input.brake ? 18 : 3) * dt);
    vel.x = (vel.x + wind.x * windStep) * drag;
    vel.y = (vel.y + wind.y * windStep) * drag;
    vel.z = (vel.z + wind.z * windStep) * drag;

    // Limit only motion into a nearby surface. Gliding along it, leaving
    // it and boosting through a clear opening retain full control.
    if (!input.boost && !input.brake) easeApproach(pos, vel, mosquito);
    move(pos, vel, dt);

    const drainRate =
      (mosquito.sex === "male" ? PASSIVE_DRAIN_MALE : PASSIVE_DRAIN_FEMALE) +
      (powered ? FLIGHT_DRAIN : 0);
    drainOrStarve(mosquito, night, dt, drainRate);
  });

  adult("collision", (w) => {
    const p = playerState(w);
    if (!p || p.mosquito.landedOn !== null) return;
    const { pos, vel, mosquito } = p;
    // the hero body rides ahead of the eye: nose-first flight rests the body
    // ON the wall with the camera holding back. Walls + ceiling only — floor
    // skimming and narrow furniture gaps stay flyable; skipped when the push
    // would shove the eye into furniture the resolver just cleared.
    const o = bodyOffset(mosquito.yaw, mosquito.pitch);
    const bx = pos.x + o.x, bz = pos.z + o.z;
    const m = HERO_BODY.margin;
    if (bx < ROOM.minX + m || bx > ROOM.maxX - m || bz < ROOM.minZ + m || bz > ROOM.maxZ - m || pos.y + o.y > ROOM.height - m) {
      const nx = bx < ROOM.minX + m ? ROOM.minX + m - bx : bx > ROOM.maxX - m ? ROOM.maxX - m - bx : 0;
      const nz = bz < ROOM.minZ + m ? ROOM.minZ + m - bz : bz > ROOM.maxZ - m ? ROOM.maxZ - m - bz : 0;
      const ny = pos.y + o.y > ROOM.height - m ? ROOM.height - m - (pos.y + o.y) : 0;
      if (!sweep(pos, { x: nx, y: ny, z: nz })) {
        pos.x += nx;
        pos.y += ny;
        pos.z += nz;
        if (nx !== 0) vel.x *= -0.2;
        if (ny !== 0) vel.y *= -0.2;
        if (nz !== 0) vel.z *= -0.2;
      }
    }
  });

  adult("preview", (w) => {
    const p = playerState(w);
    const { night } = w.res;
    night.action = p && !frozen(night) && !night.eggSpot ? chooseAction(w, p) : null;
  });

  adult("courtship", (w, dt) => {
    const { night } = w.res;
    if (frozen(night)) return;
    const p = playerState(w);
    if (!p || p.mosquito.sex !== "male") return;
    const female = w.query("femalePath")[0];
    if (female === undefined) return;
    const fpos = w.get<Pos>(female, "pos")!;
    const dist = Math.hypot(fpos.x - p.pos.x, fpos.y - p.pos.y, fpos.z - p.pos.z);
    const court = night.courtship;
    if (!court.active && dist < COURTSHIP_START_RANGE) court.active = true;
    if (!court.active) return;

    court.timeTotal += dt;
    court.within = dist < COURTSHIP_TOLERANCE;
    if (court.within) {
      court.resonance = Math.min(100, court.resonance + COURTSHIP_RESONANCE_RATE * p.mosquito.sharpMod * dt);
      court.timeWithin += dt;
    } else {
      court.resonance = Math.max(0, court.resonance - COURTSHIP_LOSE_RATE * dt);
    }
    drainOrStarve(p.mosquito, night, dt, COURTSHIP_DRAIN);
    if (!p.mosquito.alive) return;
    if (court.resonance >= 100) {
      p.mosquito.alive = false;
      night.outcome = "mated"; // it fucks to its own demise
    }
  });

  adult("hosts", (w, dt) => {
    const { night } = w.res;
    if (frozen(night)) return;
    const p = playerState(w);
    for (const id of w.query("host")) {
      const host = w.get<Host>(id, "host")!;
      const landed = p?.mosquito.landedOn === id;
      const onThis = landed && p.mosquito.feeding;
      const inReach = !!p && (landed || (p.mosquito.escapeTime === 0 &&
        nearestPerch(w.get<Collider>(id, "collider")!, p.pos, SWAT_RADIUS) !== null));
      tickHost(host.state, host.kind, {
        feeding: onThis,
        inReach,
        dt: dt * night.worldScale,
        stealthMod: p ? p.mosquito.stealthMod : 1,
      });
      if (onThis) {
        const result = host.pool.drink({ dt, rate: DRINK_RATE * p.mosquito.feedRateMod });
        night.blood += result.blood;
        p.mosquito.energy = Math.min(p.mosquito.maxEnergy, p.mosquito.energy + FEED_ENERGY_REGEN * dt);
      }
      if (host.state.swatLanded && p) {
        p.mosquito.alive = false;
        night.outcome = "swatted";
      }
    }
  });

  adult("nightTimer", (w, dt) => {
    const { night } = w.res;
    if (night.dawn > 0 && night.outcome === "alive") night.dawn -= dt;
  });

  world.system("development", (w, dt) => {
    const { life, input, rng, night } = w.res;
    if (!life || frozen(night)) return;
    const launch = develop(life, input, dt, rng);
    if (life.health === 0) {
      playerState(w)!.mosquito.alive = false;
      night.outcome = "lostInWater";
    } else if (launch) {
      w.res.life = null;
      playerState(w)!.vel.y = 1.7;
    }
  });

  world.system("edgeReset", (w) => {
    const { input } = w.res;
    input.interactPressed = false;
    input.spacePressed = false;
    input.mouseDX = 0;
    input.mouseDY = 0;
  });
}

