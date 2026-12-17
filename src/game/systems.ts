import { drainEnergy, FEED_ENERGY_REGEN, sipNectar } from "../domain/resources.js";
import { BLOOD_CAPACITY } from "../domain/brood.js";
import { tickHost } from "../domain/suspicion.js";
import { adapt, hasMutation, report } from "../domain/dynasty.js";
import { indoors, TERRITORIES, territoryAt } from "../domain/territory.js";
import { blocked, isSprayed, leafHulls, moveInWorld, type Conditions } from "./conditions.js";
import { BOUNDS } from "./block.js";
import { tickOutdoors } from "./outdoors.js";
import { tickRoamers } from "./roamers.js";
import { tickSwarm } from "./swarm.js";
import { HERO_BODY, PLUME_COUNT, type EggSpotC, type FemalePath, type Fan, type Host, type Mosquito, type Plant, type Plume, type Pos } from "./components.js";
import { EGG_SPOTS, ROOM } from "./bedroom.js";
import { develop } from "./life.js";
import { aimedPerch, nearestPerch, sweep, type Collider } from "./collision.js";
import {
  canRest,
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

function reachable(c: Conditions, pos: Pos, perch: { point: Pos; eye: Pos }): boolean {
  return !blocked(c, pos, perch.eye) && !blocked(c, pos, perch.point);
}

function furniture(w: NightWorld, pos: Pos, range: number): NightAction | null {
  let choice: NightAction | null = null;
  for (const id of w.query("collider")) {
    if (w.has(id, "host")) continue;
    const perch = nearestPerch(w.get<Collider>(id, "collider")!, pos, range, w.res.conditions.solids);
    if (!perch || !reachable(w.res.conditions, pos, perch)) continue;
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
  const { night, conditions } = w.res;
  let action: NightAction | null = null;
  let distance = Infinity;
  for (const id of w.query("host")) {
    const fur = hasMutation(w.res.character, "fur") && w.get<Host>(id, "host")!.kind !== "human";
    const perch = nearestPerch(w.get<Collider>(id, "collider")!, pos, Math.min(distance, fur ? 0.8 : LAND_RANGE), conditions.solids);
    if (!perch || !reachable(conditions, pos, perch)) continue;
    distance = perch.distance;
    action = { kind: "host", id, ...perch };
  }
  for (const id of w.query("plant")) {
    const point = w.get<Pos>(id, "pos")!;
    const d = Math.hypot(pos.x - point.x, pos.y - point.y, pos.z - point.z);
    if (d >= SIP_RANGE || d >= distance || blocked(conditions, pos, point)) continue;
    // The underside is a shelter, not a way to sip through the leaf.
    if (sweep(pos, { x: point.x - pos.x, y: point.y - pos.y, z: point.z - pos.z }, undefined, leafHulls)) continue;
    distance = d;
    action = { kind: "nectar", id, point, normal: UP };
  }
  if (mosquito.sex === "female" && night.blood > 0 && !night.eggSpot) {
    for (const id of w.query("eggSpot")) {
      const spot = w.get<EggSpotC>(id, "eggSpot")!;
      if (spot.used) continue;
      const center = w.get<Pos>(id, "pos")!;
      // Small vessels use their center. Only reach toward the shoreline
      // when the water is wider than the normal interaction range.
      const { diameter } = EGG_SPOTS[spot.habitat];
      const radius = diameter > SPOT_RANGE ? diameter * 0.45 : 0;
      const dx = pos.x - center.x, dz = pos.z - center.z;
      const horizontal = Math.hypot(dx, dz);
      if (horizontal > radius + SPOT_RANGE) continue;
      const k = horizontal > radius ? radius / horizontal : 1;
      const point = radius ? { x: center.x + dx * k, y: center.y, z: center.z + dz * k } : center;
      const d = Math.hypot(pos.x - point.x, pos.y - point.y, pos.z - point.z);
      if (d >= SPOT_RANGE || d >= distance || blocked(conditions, pos, point)) continue;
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
    }, conditions.solids);
    if (aimed && reachable(conditions, pos, aimed)) Object.assign(action, aimed);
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

function easeApproach(pos: Pos, vel: Pos, mosquito: Mosquito, conditions: Conditions): void {
  const speed = Math.hypot(vel.x, vel.y, vel.z);
  if (speed < 0.25) return;
  const scale = 0.45 / speed;
  const hit = sweep(pos, { x: vel.x * scale, y: vel.y * scale, z: vel.z * scale }, undefined, conditions.solids);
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
  vel.x = approachLimit(vel.x, vel.x > 0 ? BOUNDS.maxX - x : x - BOUNDS.minX);
  vel.z = approachLimit(vel.z, vel.z > 0 ? BOUNDS.maxZ - z : z - BOUNDS.minZ);
  vel.y = approachLimit(vel.y, vel.y > 0 ? BOUNDS.height - pos.y - Math.max(0, tip.y) : pos.y);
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
  moveInWorld(w.res.conditions, p.pos, p.vel, 0);
  const choice = furniture(w, p.pos, Infinity);
  if (choice) interact(w, p, choice);
}

/** Register the headless-safe logic systems, in tick order. */
export function registerLogicSystems(world: NightWorld): void {
  if (world.res.night.rest) settle(world, playerState(world)!);
  const adult = (name: string, update: (w: NightWorld, dt: number) => void) =>
    world.system(name, (w, dt) => {
      if (!w.res.life && !w.res.night.eggSpot && !frozen(w.res.night)) update(w, dt);
    });
  adult("neighbors", tickRoamers);
  adult("outdoors", tickOutdoors);
  adult("exploration", (w, dt) => {
    const { colony, night } = w.res;
    const { pos, mosquito } = playerState(w)!;
    const territory = territoryAt(pos);
    night.territory = territory;
    const outside = !indoors(pos);
    if (outside) night.outsideSeconds += dt;
    if (!colony.dynasty.explored.includes(territory)) {
      colony.dynasty.explored.push(territory);
      report(colony, `Discovered ${TERRITORIES[territory]}.`);
    }
    if (mosquito.landedOn === null && w.res.conditions.gusts && !w.res.outdoors.sheltered &&
        outside && !w.res.input.brake) adapt(colony, "wings", dt);
  });
  const { character, conditions } = world.res;
  const reflex = hasMutation(character, "reflex");
  const fur = hasMutation(character, "fur");
  const sprayDrain = 8 * (hasMutation(character, "resistance") ? 0.25 : 1) *
    (world.res.colony.skills.has("drugResistance") ? 0.5 : 1);

  // The Bedroom's fixed fan drives flight, dust and CO2 from one wind field.
  const fanId = world.query("fan")[0]!;
  const fan = world.get<Fan>(fanId, "fan")!;
  const fp = world.get<Pos>(fanId, "pos")!;
  const blast = { x: 0, y: 0, z: 0 };
  const depth = 1.4;
  const inBlast = (x: number, y: number, z: number) =>
    fan.strength > 0 && y < fp.y && y > fp.y - depth && (x - fp.x) ** 2 + (z - fp.z) ** 2 < fan.radius ** 2;
  const drift = { x: 0.06, y: 0, z: 0.02 };
  const carry = 0.24;

  adult("fan", (w, dt) => {
    const { night } = w.res;
    if (!conditions.fan) return;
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


  // Simulate distant trails at a lower cadence, retaining elapsed time. A
  // moving Host leaves a trail rather than carrying all its CO2 with it.
  const sources = world.query("plume").map(id => ({
    plume: world.get<Plume>(id, "plume")!, src: world.get<Pos>(id, "pos")!, elapsed: 0,
  }));
  adult("plumes", (w, elapsed) => {
    const eye = playerState(w)!.pos;
    for (const source of sources) {
      const { plume, src } = source;
      source.elapsed += elapsed;
      if (source.elapsed < 0.3 && (src.x - eye.x) ** 2 + (src.z - eye.z) ** 2 > 225) continue;
      const dt = source.elapsed;
      source.elapsed = 0;
      const outside = !indoors(src);
      const air = outside ? w.res.outdoors.air : drift;
      for (let i = 0; i < PLUME_COUNT; i++) {
        plume.life[i]! -= dt;
        if (plume.life[i]! <= 0) {
          plume.positions[i * 3] = src.x + (Math.random() - 0.5) * 0.06;
          plume.positions[i * 3 + 1] = src.y + 0.05;
          plume.positions[i * 3 + 2] = src.z + (Math.random() - 0.5) * 0.06;
          plume.vel[i * 3] = (Math.random() - 0.5) * 0.05;
          plume.vel[i * 3 + 1] = 0.17 + Math.random() * 0.06;
          plume.vel[i * 3 + 2] = (Math.random() - 0.5) * 0.05;
          plume.life[i] = (outside ? 8 : 4.5) + Math.random();
        }
        const j = i * 3;
        const { positions, vel } = plume;
        const blown = inBlast(positions[j]!, positions[j + 1]!, positions[j + 2]!);
        positions[j]! += (vel[j]! + (blown ? blast.x * carry : air.x)) * dt;
        positions[j + 1]! += (vel[j + 1]! + (blown ? blast.y * carry : 0)) * dt;
        positions[j + 2]! += (vel[j + 2]! + (blown ? blast.z * carry : air.z)) * dt;
      }
    }
  });
  adult("femalePath", (w, dt) => {
    const { night } = w.res;
    for (const id of w.query("femalePath")) {
      const path = w.get<FemalePath>(id, "femalePath")!;
      path.t += dt * 1.2 * night.worldScale;
      const pos = w.get<Pos>(id, "pos")!;
      pos.x = EGG_SPOTS.pond.anchor.x + 0.95 * Math.sin(path.t);
      pos.y = 1.7 + 0.25 * Math.sin(2 * path.t);
      pos.z = EGG_SPOTS.pond.anchor.z + 0.95 * Math.cos(path.t);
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
    if (input.interactPressed && mosquito.landedOn === null) {
      moveInWorld(conditions, pos, vel, 0);
      const choice = chooseAction(w, p);
      if (choice) interact(w, p, choice);
      if (night.eggSpot) return;
    }
    if (mosquito.landedOn !== null) {
      const anchor = w.get<Pos>(mosquito.landedOn, "pos")!;
      pos.x = anchor.x + mosquito.perch.x;
      pos.y = anchor.y + mosquito.perch.y;
      pos.z = anchor.z + mosquito.perch.z;
      // Stay attached to moving Hosts in world space, not Bedroom coordinates.
      const bounds = indoors(anchor) && Math.abs(anchor.x) < ROOM.maxX ? ROOM : BOUNDS;
      pos.x = Math.max(bounds.minX + 0.06, Math.min(bounds.maxX - 0.06, pos.x));
      pos.y = Math.max(0.04, Math.min(bounds.height - 0.06, pos.y));
      pos.z = Math.max(bounds.minZ + 0.06, Math.min(bounds.maxZ - 0.06, pos.z));
      vel.x = 0;
      vel.y = 0;
      vel.z = 0;
      const pool = w.get<Host>(mosquito.landedOn, "host")?.pool;
      mosquito.feeding = mosquito.sex === "female" && night.blood < night.capacity &&
        input.interactHeld && (pool?.remaining ?? 0) > 0;
      if (input.restPressed && canRest(w)) {
        night.dawn = 0;
        return;
      }
      if (input.spacePressed) {
        mosquito.landedOn = null;
        mosquito.feeding = false;
        // Launch away from the actual touch point, including walls and undersides.
        const normal = mosquito.perchNormal;
        const heavy = night.blood > BLOOD_CAPACITY;
        const push = (pool ? 2.1 : 1.2) * (reflex ? 1.35 : 1) * (heavy ? 0.65 : 1);
        vel.x = normal.x * push;
        vel.y = normal.y * push;
        vel.z = normal.z * push;
        if (pool) mosquito.escapeTime = reflex ? 0.8 : 0.45;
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
    const outside = !indoors(pos);
    const lift = 1 / (1 + night.blood * 0.16);
    const thrust = powered ? (input.boost ? 6 : 3.5) * (outside ? 1.8 : 1) * lift * dt *
      mosquito.speedMod / Math.hypot(forward, side) : 0;
    const cy = Math.cos(mosquito.yaw), sy = Math.sin(mosquito.yaw);
    const cp = Math.cos(mosquito.pitch);
    vel.x += (side * cy - forward * sy * cp) * thrust;
    vel.z += (-side * sy - forward * cy * cp) * thrust;
    vel.y += Math.sin(mosquito.pitch) * forward * thrust;
    if (!input.brake) vel.y += (Number(input.up) - Number(input.down)) * (outside ? 3 : 1.5) * lift * dt;

    const blown = inBlast(pos.x, pos.y, pos.z);
    if (blown && !input.brake) adapt(w.res.colony, "wings", dt);
    const wind = blown ? blast : outside ? w.res.outdoors.wind : drift;
    const windStep = input.brake ? 0 : dt * (outside ? 2 * mosquito.windMod : blown ? mosquito.windMod : 1);
    const drag = Math.max(0, 1 - (input.brake ? 18 : 3) * dt);
    vel.x = (vel.x + wind.x * windStep) * drag;
    vel.y = (vel.y + wind.y * windStep) * drag;
    vel.z = (vel.z + wind.z * windStep) * drag;

    // Limit only motion into a nearby surface. Gliding along it, leaving
    // it and boosting through a clear opening retain full control.
    if (!input.boost && !input.brake) easeApproach(pos, vel, mosquito, conditions);
    moveInWorld(conditions, pos, vel, dt);

    const drainRate =
      (mosquito.sex === "male" ? PASSIVE_DRAIN_MALE : PASSIVE_DRAIN_FEMALE) +
      (powered ? FLIGHT_DRAIN * (input.boost ? 1.3 : 1) : 0);
    drainOrStarve(mosquito, night, dt, drainRate);
  });

  adult("collision", (w) => {
    const p = playerState(w);
    if (!p || p.mosquito.landedOn !== null) return;
    const { pos, vel, mosquito } = p;
    // Leave space for the body against the Bedroom walls but let it pass
    // through the open pane. Other geometry retracts the model in the view.
    if (Math.abs(pos.x) > ROOM.maxX || !indoors(pos)) return;
    const o = bodyOffset(mosquito.yaw, mosquito.pitch);
    const bx = pos.x + o.x, bz = pos.z + o.z;
    const m = HERO_BODY.margin;
    if (bx < ROOM.minX + m || bx > ROOM.maxX - m || bz < ROOM.minZ + m || bz > ROOM.maxZ - m || pos.y + o.y > ROOM.height - m) {
      const nx = bx < ROOM.minX + m ? ROOM.minX + m - bx : bx > ROOM.maxX - m ? ROOM.maxX - m - bx : 0;
      const nz = bz < ROOM.minZ + m && sweep(pos, o, undefined, conditions.barriers)
        ? ROOM.minZ + m - bz : bz > ROOM.maxZ - m ? ROOM.maxZ - m - bz : 0;
      const ny = pos.y + o.y > ROOM.height - m ? ROOM.height - m - (pos.y + o.y) : 0;
      if (!sweep(pos, { x: nx, y: ny, z: nz }, undefined, conditions.solids)) {
        pos.x += nx;
        pos.y += ny;
        pos.z += nz;
        if (nx !== 0) vel.x *= -0.2;
        if (ny !== 0) vel.y *= -0.2;
        if (nz !== 0) vel.z *= -0.2;
      }
    }
  });

  adult("repellent", (w, dt) => {
    if (!conditions.repellent) return;
    const { night } = w.res;
    const p = playerState(w)!;
    night.spraying = isSprayed(p.pos);
    if (night.spraying) {
      adapt(w.res.colony, "resistance", dt);
      drainOrStarve(p.mosquito, night, dt, sprayDrain);
    }
  });

  adult("preview", (w) => {
    const p = playerState(w);
    const { night } = w.res;
    night.action = p ? chooseAction(w, p) : null;
  });

  adult("courtship", (w, dt) => {
    const { night } = w.res;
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

  adult("swarm", tickSwarm);

  adult("hosts", (w, dt) => {
    const { night } = w.res;
    const p = playerState(w);
    for (const id of w.query("host")) {
      const host = w.get<Host>(id, "host")!;
      const landed = p?.mosquito.landedOn === id;
      const onThis = landed && p.mosquito.feeding;
      const contact = p && !landed && p.mosquito.escapeTime === 0
        ? nearestPerch(w.get<Collider>(id, "collider")!, p.pos, SWAT_RADIUS, conditions.solids) : null;
      const inReach = landed || !!(p && contact && reachable(conditions, p.pos, contact));
      const committed = host.state.swatIn !== null;
      tickHost(host.state, host.kind, {
        feeding: onThis,
        inReach,
        dt: dt * night.worldScale,
        stealthMod: (p?.mosquito.stealthMod ?? 1) * (fur && host.kind !== "human" ? 0.55 : 1),
      });
      if (committed && host.state.swatIn === null && !host.state.swatLanded) adapt(w.res.colony, "reflex", 1);
      if (onThis) {
        const rate = DRINK_RATE * p.mosquito.feedRateMod;
        const result = host.pool.drink({ dt: Math.min(dt, (night.capacity - night.blood) / rate), rate });
        night.blood = Math.min(night.capacity, night.blood + result.blood);
        if (host.kind !== "human") adapt(w.res.colony, "fur", result.blood);
        else if (!w.has(id, "roamer")) night.fedOnHuman = true;
        p.mosquito.energy = Math.min(p.mosquito.maxEnergy, p.mosquito.energy + FEED_ENERGY_REGEN * result.blood / rate);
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
      w.res.colony.dynasty.emerged = true;
      if (life.habitat === "drain") adapt(w.res.colony, "gills", 1);
      w.res.life = null;
      playerState(w)!.vel.y = 1.7;
    }
  });

  world.system("edgeReset", (w) => {
    const { input } = w.res;
    input.interactPressed = false;
    input.spacePressed = false;
    input.restPressed = false;
    input.mouseDX = 0;
    input.mouseDY = 0;
  });
}

