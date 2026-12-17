import { killMosquito } from "../domain/colony.js";
import { hasMutation, recordDeath, remember, type Ancestor } from "../domain/dynasty.js";
import { createHostState, SWAT_DELAY, tickHost, type HostKind, type HostState } from "../domain/suspicion.js";
import { indoors } from "../domain/territory.js";
import type { OffspringCard } from "../domain/types.js";
import { BEDROOM, EGG_SPOTS } from "./bedroom.js";
import { LEAVES } from "./block.js";
import { aimedPerch, type Collider } from "./collision.js";
import type { Fan, Host, Pos } from "./components.js";
import { blocked, isSprayed, moveInWorld, NET } from "./conditions.js";
import { findFirst, hostOfKind, mosquitoOf, playerId, posOf, type NightWorld } from "./night.js";
import type { Roamer } from "./roamers.js";

type Resident = Extract<HostKind, "human" | "cat">;

// Circumnavigate the block in either direction. Stop first at the nearest
// nursery, not necessarily the one where this adult was born.
const circuit = [EGG_SPOTS.pond, EGG_SPOTS.birdbath, EGG_SPOTS.pool, EGG_SPOTS.tire, EGG_SPOTS.barrel];
const perches = circuit.map(({ anchor }) => {
  const { center, size } = LEAVES.reduce((a, b) => distance(a.center, anchor) < distance(b.center, anchor) ? a : b);
  return { x: center.x, y: center.y + size.y / 2 + 0.06, z: center.z };
});

function home(pos: Pos): number | null {
  return indoors(pos) ? 10 * Math.round(pos.x / 10) : null;
}

export interface Member {
  card: OffspringCard;
  ancestor: Ancestor;
  pos: Pos;
  vel: Pos;
  state: "flying" | "feeding" | "courting" | "swatted" | "resting";
  host: HostKind | null;
  phase: number;
  freeAt: number;
  home: number | null;
  direction: number;
  stop: number;
  departAt: number;
  elapsed: number;
}

/** One approach lane per Host. The blood pool is real, but the Host aims
 * each Swat at one mosquito; this warning never arms a Swat on the player. */
interface Visit {
  id: number;
  host: Host;
  home: number | null;
  roamer?: Roamer;
  path: Pos[];
  step: number;
  leaving: boolean;
  visitor: Member | null;
  next: number;
  alert: HostState;
  trapped: boolean;
}

export interface Swarm {
  members: Member[];
  age: number;
  player: number;
  fan: Fan;
  hosts: Record<Resident, Visit>;
  visits: Visit[];
  pair: { male: Member; female: Member; until: number } | null;
  nextCourt: number;
  casualty: boolean;
}

function visit(w: NightWorld, kind: Resident): Visit {
  const id = hostOfKind(w, kind);
  const human = kind === "human";
  const origin = posOf(w, id);
  const approach = human
    ? { x: w.res.conditions.blanket || w.res.conditions.net ? BEDROOM.bed.breath.x : origin.x, y: NET.gap.y, z: origin.z }
    : { x: origin.x, y: 0.86, z: origin.z };
  const perch = aimedPerch(w.get<Collider>(id, "collider")!, approach, { x: 0, y: -1, z: 0 })!;
  const path = [approach, perch.eye];
  if (human && w.res.conditions.net) path.unshift({ ...NET.gap, x: NET.gap.x - 0.22 });
  return {
    id, host: w.get<Host>(id, "host")!, home: 0, path, step: 0, leaving: false, visitor: null,
    next: human ? 0 : 1.5, alert: createHostState(kind), trapped: false,
  };
}

function roamerVisit(roamer: Roamer): Visit {
  // The crown and the dog's back stay centered as the Host turns.
  const { id, pos, host, collider } = roamer;
  const approach = { x: pos.x, y: 2.3, z: pos.z };
  const perch = aimedPerch(collider, approach, { x: 0, y: -2, z: 0 })!;
  return {
    id, host, roamer, home: home(pos), path: [approach, perch.eye], step: 0, leaving: false,
    visitor: null, next: 3, alert: createHostState(host.kind), trapped: false,
  };
}

export function createSwarm(w: NightWorld): Swarm {
  const { colony, conditions } = w.res;
  const members = colony.roster.map((card, i): Member => {
    const phase = i * 2.4;
    const origin = card.rest ?? EGG_SPOTS[card.habitat].anchor;
    const pos = { x: origin.x, y: origin.y + (card.rest ? 0 : 0.12), z: origin.z };
    // A newly installed net or blanket can enclose last Night's perch.
    const room = home(pos);
    if (room === 0 && blocked(conditions, pos, BEDROOM.femaleCenter.anchor)) {
      Object.assign(pos, { x: 0.6, y: 1.55 + 0.3 * Math.sin(phase), z: Math.cos(phase) });
    }
    const vel = { x: 0, y: 0, z: 0 };
    moveInWorld(conditions, pos, vel, 0);
    let stop = 0;
    if (room === null) {
      for (let j = 1; j < circuit.length; j++) {
        if (distance(pos, circuit[j]!.anchor) < distance(pos, circuit[stop]!.anchor)) stop = j;
      }
    }
    return {
      card, ancestor: remember(colony, card), pos, vel, phase, host: null,
      state: card.rest ? "resting" : "flying", freeAt: (card.rest ? 1 : 0) + (i % 7) * 0.25,
      home: room, direction: i % 2 ? -1 : 1, stop, departAt: 8 + i % 4, elapsed: 0,
    };
  });
  const hosts = { human: visit(w, "human"), cat: visit(w, "cat") };
  const visits = [hosts.human, hosts.cat];
  if (members.length) for (const r of w.res.roamers) visits.push(roamerVisit(r));
  return {
    members, age: 0, player: playerId(w), fan: w.get<Fan>(findFirst(w, "fan"), "fan")!,
    hosts, visits, pair: null, nextCourt: 0.6, casualty: false,
  };
}

export function swarmSwat(w: NightWorld, kind: Resident): number | null {
  return w.res.swarm.hosts[kind].alert.swatIn;
}

function distance(a: Pos, b: Pos): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

function fly(w: NightWorld, m: Member, dt: number, speed: number, x: number, y: number, z: number): void {
  const { conditions, swarm } = w.res;
  const { pos, vel, card } = m;
  if (conditions.repellent && isSprayed(pos) && !hasMutation(card, "resistance")) speed *= 0.55;
  if (card.trait === "swift") speed *= 1.2;
  const dx = x - pos.x, dy = y - pos.y, dz = z - pos.z;
  const length = Math.hypot(dx, dy, dz);
  const time = Math.max(dt, length / speed);
  vel.x = dx / time;
  vel.y = dy / time;
  vel.z = dz / time;
  const { fan } = swarm;
  if (m.home === null) {
    // Correct for drift on final approach to a perch.
    const drift = Math.min(1, length) * (hasMutation(card, "wings") ? 0.1 : card.trait === "tough" ? 0.24 : 0.35);
    vel.x += w.res.outdoors.air.x * drift;
    vel.z += w.res.outdoors.air.z * drift;
  } else if (conditions.fan && pos.y > BEDROOM.fan.anchor.y - 1.4 && pos.y < BEDROOM.fan.anchor.y &&
      pos.x ** 2 + pos.z ** 2 < fan.radius ** 2 && !hasMutation(card, "wings")) {
    const wind = fan.strength * (card.trait === "tough" ? 0.25 : 0.4);
    vel.x += Math.cos(fan.angle) * wind;
    vel.y -= wind * 0.4;
    vel.z += Math.sin(fan.angle) * wind;
  }
  moveInWorld(conditions, pos, vel, dt);
}

function free(s: Swarm, m: Member): boolean {
  return m.state === "flying" && !m.host && m.freeAt <= s.age && m !== s.pair?.female && m !== s.pair?.male;
}

function court(w: NightWorld, dt: number): void {
  const s = w.res.swarm;
  if (!s.pair && s.age >= s.nextCourt) {
    const near = (m: Member) => free(s, m) && (m.home === 0 || (m.home === null && distance(m.pos, EGG_SPOTS.pond.anchor) < 4));
    const male = s.members.find(m => m.card.sex === "male" && near(m));
    const female = male && s.members.find(m => m.card.sex === "female" && m.home === male.home && near(m));
    if (male && female) {
      male.elapsed = female.elapsed = 0;
      s.pair = { male, female, until: s.age + 8 };
    } else s.nextCourt = s.age + 1;
  }
  if (!s.pair) return;
  const { male, female, until } = s.pair;
  if (s.age >= until) {
    male.state = female.state = "flying";
    s.pair = null;
    s.nextCourt = s.age + 9;
    return;
  }
  // A moving double helix. No invented mate, no credit toward player Courtships.
  const center = male.home === null ? EGG_SPOTS.pond.anchor : BEDROOM.femaleCenter.anchor;
  const x = center.x - 0.7 + 0.6 * Math.sin(s.age), y = 1.8 + 0.2 * Math.sin(s.age * 1.6);
  const z = center.z - 0.65 + 0.8 * Math.cos(s.age);
  const dx = 0.15 * Math.cos(s.age * 6), dz = 0.15 * Math.sin(s.age * 6);
  fly(w, male, dt, 2.2, x + dx, y, z + dz);
  fly(w, female, dt, 2.2, x - dx, y, z - dz);
  if (distance(male.pos, female.pos) < 0.4) male.state = female.state = "courting";
}

function canLose(w: NightWorld, card: OffspringCard): boolean {
  const { character, colony, swarm } = w.res;
  if (swarm.casualty || colony.night < 4 || colony.population < 5 || hasMutation(card, "reflex")) return false;
  return !hasMutation(card, "wings") || hasMutation(character, "wings") ||
    colony.roster.some(other => other !== card && hasMutation(other, "wings"));
}

function release(v: Visit, m: Member, age: number): void {
  v.visitor = null;
  v.next = age + 8;
  m.host = null;
  m.freeAt = age + (m.state === "swatted" ? 0.65 : 2);
}

function depart(v: Visit, m: Member, age: number): void {
  // Don't keep steering into an obstructed entrance on an aborted approach.
  if (!v.step) return release(v, m, age);
  m.state = "flying";
  v.leaving = true;
  v.step--;
}

function feed(w: NightWorld, v: Visit, dt: number): void {
  const { colony, swarm, night } = w.res;
  const { host, path, alert } = v;
  const worldDt = dt * night.worldScale;
  // A quick takeoff can clear the entire lane before a committed Swat lands.
  if (alert.swatIn !== null && (v.leaving || !v.visitor)) {
    tickHost(alert, host.kind, { feeding: false, inReach: false, dt: worldDt, stealthMod: 1 });
  }
  if (!v.visitor && swarm.age < v.next) return;
  if (v.roamer) {
    for (const goal of path) {
      goal.x = v.roamer.pos.x;
      goal.z = v.roamer.pos.z;
    }
  }
  const target = path[path.length - 1]!;
  // The player gets first refusal and at least four fifths of every pool.
  const available = host.pool.remaining - 0.8 * host.pool.max;
  const player = posOf(w, swarm.player);
  const busy = host.state.swatIn !== null || mosquitoOf(w, swarm.player).landedOn === v.id ||
    (v.roamer ? distance(player, v.roamer.pos) < 1.8 : distance(player, target) < 0.7);
  if (!v.visitor) {
    if (busy || available <= 0 || alert.swatIn !== null) return;
    // Rotate feeding duty rather than risking the oldest adult on every run.
    for (const candidate of swarm.members) {
      if (candidate.home === v.home && candidate.card.sex === "female" && free(swarm, candidate) &&
          (!v.roamer || distance(candidate.pos, target) < 4.4) &&
          (!v.visitor || candidate.freeAt < v.visitor.freeAt)) v.visitor = candidate;
    }
    if (!v.visitor) {
      v.next = swarm.age + 0.5;
      return;
    }
    v.visitor.host = host.kind;
    v.visitor.elapsed = 0;
    v.leaving = v.trapped = false;
    v.step = 0;
    v.next = swarm.age + 7; // Give up an unreachable route.
  }
  const m = v.visitor;
  if (busy && (!v.leaving || alert.swatIn !== null)) v.alert = createHostState(host.kind);
  if (!v.leaving && (busy || (m.state !== "feeding" && swarm.age >= v.next))) {
    return depart(v, m, swarm.age);
  }
  if (m.state === "feeding") {
    if (v.roamer) Object.assign(m.pos, target);
    const warned = alert.swatIn !== null;
    const stealth = (m.card.trait === "ghost" ? 0.6 : 1) * (hasMutation(m.card, "wings") ? 1.25 : 1) *
      (host.kind === "cat" && hasMutation(m.card, "fur") ? 0.7 : 1);
    tickHost(alert, host.kind, { feeding: true, inReach: true, dt: worldDt, stealthMod: stealth });
    if (!warned) {
      const { blood } = host.pool.drink({ dt: Math.min(worldDt, available / 0.04), rate: 0.04 });
      m.ancestor.blood += blood;
      colony.dynasty.blood += blood;
      if (alert.swatIn !== null || alert.swatLanded) v.trapped = canLose(w, m.card) && w.res.rng() < 0.04;
      else if (available <= blood) depart(v, m, swarm.age);
    }
    if (alert.swatLanded && v.trapped && canLose(w, m.card)) {
      colony.roster.splice(colony.roster.indexOf(m.card), 1);
      killMosquito(colony);
      recordDeath(colony, m.card, `Swatted by the ${host.kind}`);
      swarm.casualty = true;
      m.state = "swatted";
      release(v, m, swarm.age);
    } else if (alert.swatLanded || (!v.trapped && alert.swatIn !== null && alert.swatIn < SWAT_DELAY * 0.6)) {
      depart(v, m, swarm.age);
    }
    return;
  }
  const goal = path[v.step]!;
  fly(w, m, dt, v.leaving ? 2.8 : v.roamer ? 2.2 : 1.65, goal.x, goal.y, goal.z);
  if (distance(m.pos, goal) > 0.025) return;
  if (v.leaving) {
    if (--v.step < 0) release(v, m, swarm.age);
  } else if (goal === target) {
    m.state = "feeding";
    m.vel.x = m.vel.y = m.vel.z = 0;
  } else v.step++;
}

function forage(w: NightWorld, m: Member, dt: number): void {
  const age = w.res.swarm.age;
  const a = m.phase + age * 0.64;
  if (m.home !== null) {
    fly(w, m, dt, 1.45, m.home + 2.1 * Math.cos(a), 1.86 + 0.3 * Math.sin(2.1 * a), 1.55 * Math.sin(a * 1.3));
    return;
  }
  if (age >= m.departAt) {
    m.stop = (m.stop + m.direction + circuit.length) % circuit.length;
    m.departAt = Infinity;
  }
  const { anchor } = circuit[m.stop]!;
  if (m.departAt === Infinity) {
    // Cross above fences and the traffic lane before dropping down to water.
    fly(w, m, dt, 1.76, anchor.x, 1.92 + 0.18 * Math.sin(a), anchor.z);
    if (Math.hypot(m.pos.x - anchor.x, m.pos.z - anchor.z) < 1.1) m.departAt = age + 8;
  } else if (m.departAt - age < 3.5) {
    const p = perches[m.stop]!;
    fly(w, m, dt, 1.6, p.x, p.y, p.z);
    if (distance(m.pos, p) < 0.025) {
      m.state = "resting";
      m.freeAt = m.departAt;
      m.vel.x = m.vel.y = m.vel.z = 0;
    }
  } else {
    fly(w, m, dt, 1.45, anchor.x + 1.2 * Math.cos(a), 1.47 + 0.28 * Math.sin(2.1 * a), anchor.z + Math.sin(a));
  }
}

export function tickSwarm(w: NightWorld, dt: number): void {
  const { swarm, night, conditions } = w.res;
  const { members } = swarm;
  if (!members.length || dt <= 0 || night.outcome !== "alive" || night.dawn <= 0) return;
  swarm.age += dt;
  const eye = posOf(w, swarm.player);
  court(w, dt);
  for (const v of swarm.visits) feed(w, v, dt);
  for (let i = members.length - 1; i >= 0; i--) {
    const m = members[i]!;
    if (m.host || m === swarm.pair?.male || m === swarm.pair?.female) continue;
    if (m.state === "swatted") {
      if (swarm.age >= m.freeAt) members.splice(i, 1);
      else {
        m.vel.y -= 5 * dt;
        moveInWorld(conditions, m.pos, m.vel, dt);
      }
      continue;
    }
    if (m.state === "resting" && m.freeAt > swarm.age) continue;
    m.state = "flying";
    // Distant travellers still sweep the full path, just less frequently.
    m.elapsed += dt;
    if (m.elapsed < 0.16 && distance(eye, m.pos) > 10) continue;
    forage(w, m, m.elapsed);
    m.elapsed = 0;
  }
}
