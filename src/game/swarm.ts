import { killMosquito } from "../domain/colony.js";
import { hasMutation, recordDeath, remember, type Ancestor } from "../domain/dynasty.js";
import { createHostState, SWAT_DELAY, tickHost, type HostKind, type HostState } from "../domain/suspicion.js";
import type { OffspringCard } from "../domain/types.js";
import { BEDROOM, EGG_SPOTS } from "./bedroom.js";
import { aimedPerch, type Collider } from "./collision.js";
import type { Fan, Host, Pos } from "./components.js";
import { blocked, isSprayed, moveInBedroom, NET, WINDOW } from "./conditions.js";
import { findFirst, hostOfKind, mosquitoOf, playerId, posOf, type NightWorld } from "./night.js";

export interface Member {
  card: OffspringCard;
  ancestor: Ancestor;
  pos: Pos;
  vel: Pos;
  state: "flying" | "feeding" | "courting" | "swatted" | "resting";
  host: HostKind | null;
  phase: number;
  freeAt: number;
}

/** One approach lane per Host. The blood pool is real, but the Host aims
 * each Swat at one mosquito; this warning never arms a Swat on the player. */
interface Visit {
  id: number;
  host: Host;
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
  hosts: Record<HostKind, Visit>;
  pair: { male: Member; female: Member; until: number } | null;
  nextCourt: number;
  casualty: boolean;
}

function visit(w: NightWorld, kind: HostKind): Visit {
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
    id, host: w.get<Host>(id, "host")!, path, step: 0, leaving: false, visitor: null,
    next: human ? 0 : 1.5, alert: createHostState(kind), trapped: false,
  };
}

export function createSwarm(w: NightWorld): Swarm {
  const { colony, conditions } = w.res;
  const members = colony.roster.map((card, i): Member => {
    const phase = i * 2.4;
    const origin = card.rest ?? EGG_SPOTS[card.habitat].anchor;
    const pos = { x: origin.x, y: origin.y + (card.rest ? 0 : 0.12), z: origin.z };
    // A newly installed net or blanket can enclose last Night's perch.
    if (blocked(conditions, pos, BEDROOM.femaleCenter.anchor)) {
      Object.assign(pos, { x: 0.6, y: 1.55 + 0.3 * Math.sin(phase), z: Math.cos(phase) });
    }
    const vel = { x: 0, y: 0, z: 0 };
    moveInBedroom(conditions, pos, vel, 0);
    return {
      card, ancestor: remember(colony, card), pos, vel, phase, host: null,
      state: card.rest ? "resting" : "flying", freeAt: (i % 7) * 0.25,
    };
  });
  return {
    members, age: 0, player: playerId(w), fan: w.get<Fan>(findFirst(w, "fan"), "fan")!,
    hosts: { human: visit(w, "human"), cat: visit(w, "cat") }, pair: null, nextCourt: 0.6, casualty: false,
  };
}

export function swarmSwat(w: NightWorld, kind: HostKind): number | null {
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
  const time = Math.max(dt, Math.hypot(dx, dy, dz) / speed);
  vel.x = dx / time;
  vel.y = dy / time;
  vel.z = dz / time;
  const { fan } = swarm;
  if (conditions.fan && pos.y > BEDROOM.fan.anchor.y - 1.4 && pos.y < BEDROOM.fan.anchor.y &&
      pos.x ** 2 + pos.z ** 2 < fan.radius ** 2 && !hasMutation(card, "wings")) {
    const wind = fan.strength * (card.trait === "tough" ? 0.25 : 0.4);
    vel.x += Math.cos(fan.angle) * wind;
    vel.y -= wind * 0.4;
    vel.z += Math.sin(fan.angle) * wind;
  }
  moveInBedroom(conditions, pos, vel, dt);
}

function free(s: Swarm, m: Member): boolean {
  return m.state === "flying" && !m.host && m.freeAt <= s.age && m !== s.pair?.female && m !== s.pair?.male;
}

function court(w: NightWorld, dt: number): void {
  const s = w.res.swarm;
  if (!s.pair && s.age >= s.nextCourt) {
    const male = s.members.find(m => m.card.sex === "male" && free(s, m));
    const female = male && s.members.find(m => m.card.sex === "female" && free(s, m));
    if (male && female) s.pair = { male, female, until: s.age + 8 };
    else s.nextCourt = s.age + 1;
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
  const x = -0.7 + 0.6 * Math.sin(s.age), y = 1.8 + 0.2 * Math.sin(s.age * 1.6);
  const z = -0.65 + 0.8 * Math.cos(s.age);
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

function feed(w: NightWorld, v: Visit, dt: number, yielding: boolean): void {
  const { colony, swarm, night } = w.res;
  const { host, path, alert } = v;
  const worldDt = dt * night.worldScale;
  // A quick takeoff can clear the entire lane before a committed Swat lands.
  if (alert.swatIn !== null && (v.leaving || !v.visitor)) {
    tickHost(alert, host.kind, { feeding: false, inReach: false, dt: worldDt, stealthMod: 1 });
  }
  if (!v.visitor && (yielding || swarm.age < v.next)) return;
  const target = path[path.length - 1]!;
  // The player gets first refusal and at least four fifths of either pool.
  const available = host.pool.remaining - 0.8 * host.pool.max;
  const busy = yielding || host.state.swatIn !== null || mosquitoOf(w, swarm.player).landedOn === v.id ||
    distance(posOf(w, swarm.player), target) < 0.7;
  if (!v.visitor) {
    if (busy || available <= 0 || alert.swatIn !== null) return;
    // Rotate feeding duty rather than risking the oldest adult on every run.
    for (const candidate of swarm.members) {
      if (candidate.card.sex === "female" && free(swarm, candidate) &&
          (!v.visitor || candidate.freeAt < v.visitor.freeAt)) v.visitor = candidate;
    }
    if (!v.visitor) {
      v.next = swarm.age + 0.5;
      return;
    }
    v.visitor.host = host.kind;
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
  fly(w, m, dt, v.leaving ? 2.8 : 1.65, goal.x, goal.y, goal.z);
  if (distance(m.pos, goal) > 0.025) return;
  if (v.leaving) {
    if (--v.step < 0) release(v, m, swarm.age);
  } else if (goal === target) {
    m.state = "feeding";
    m.vel.x = m.vel.y = m.vel.z = 0;
  } else v.step++;
}

/** Funnel through the open pane, then spread out around the water outside. */
function migrate(m: Member, progress: number, dt: number): void {
  const { pos, vel, phase } = m;
  const crossing = 0.2 + 0.06 * Math.cos(phase);
  const outside = progress > crossing;
  const radius = outside ? 0.4 : 0.15;
  const angle = phase + progress * 4;
  const x = WINDOW.x + radius * Math.cos(angle);
  const y = (outside ? 1.5 : WINDOW.y) + Math.sin(angle * 2) * 0.16;
  const z = outside ? -5.3 + radius * Math.sin(angle) : WINDOW.z;
  const time = Math.max(dt, ((outside ? 0.8 : crossing) - progress) * 3);
  vel.x = (x - pos.x) / time;
  vel.y = (y - pos.y) / time;
  vel.z = (z - pos.z) / time;
  pos.x += vel.x * dt;
  pos.y += vel.y * dt;
  pos.z += vel.z * dt;
}

export function tickSwarm(w: NightWorld, dt: number): void {
  const { swarm, night, conditions } = w.res;
  const { members, hosts } = swarm;
  if (!members.length || dt <= 0 || night.outcome !== "alive" || night.dawn <= 0) return;
  swarm.age += dt;
  const gathering = night.rallied || conditions.windowOpen;
  if (gathering) swarm.pair = null;
  else court(w, dt);
  feed(w, hosts.human, dt, gathering);
  feed(w, hosts.cat, dt, gathering);
  for (let i = members.length - 1; i >= 0; i--) {
    const m = members[i]!;
    if (m.host || m === swarm.pair?.male || m === swarm.pair?.female) continue;
    if (m.state === "swatted") {
      if (swarm.age >= m.freeAt) members.splice(i, 1);
      else {
        m.vel.y -= 5 * dt;
        moveInBedroom(conditions, m.pos, m.vel, dt);
      }
      continue;
    }
    if (m.state === "resting" && m.freeAt > swarm.age && !gathering) continue;
    m.state = "flying";
    const a = m.phase + swarm.age * 0.64;
    if (night.exitProgress > 0) migrate(m, night.exitProgress, dt);
    else if (gathering) {
      fly(w, m, dt, 1.8, WINDOW.x + 0.46 * Math.cos(a), WINDOW.y + 0.28 * Math.sin(2 * a), -2 + 0.27 * Math.sin(a));
    } else {
      fly(w, m, dt, 1.45, 2.1 * Math.cos(a), 1.86 + 0.3 * Math.sin(2.1 * a), 1.55 * Math.sin(a * 1.3));
    }
  }
}
