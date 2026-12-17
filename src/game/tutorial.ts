import { indoors, territoryAt } from "../domain/territory.js";
import { BLOOD_PER_CARD } from "../domain/brood.js";
import { BEDROOM, ROOM } from "./bedroom.js";
import { HOMES } from "./block.js";
import type { EggSpotC, Host, Pos } from "./components.js";
import { NET } from "./conditions.js";
import { HABITATS } from "./life.js";
import { DAWN_SECONDS, playerState, posOf, type NightInput, type NightWorld, type PlayerRef } from "./night.js";
import type { Roamer } from "./roamers.js";

function distance2(a: Pos, b: Pos): number {
  return (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2;
}

/** Relative to the insect, not the block. Give a vertical cue even while turning. */
function bearing(p: PlayerRef, target: Pos): string {
  const dx = target.x - p.pos.x, dz = target.z - p.pos.z, dy = target.y - p.pos.y;
  const horizontal = dx * dx + dz * dz;
  if (horizontal < 0.09) return Math.abs(dy) < 0.25 ? "within reach" : dy > 0 ? "directly above" : "directly below";
  const turn = Math.atan2(-dx, -dz) - p.mosquito.yaw;
  const side = Math.sin(turn), forward = Math.cos(turn);
  const yaw = forward > 0.98 ? "ahead"
    : forward < -0.95 ? "behind you"
    : forward < -0.35 ? side > 0 ? "back left" : "back right"
    : side > 0 ? "on your left" : "on your right";
  // Avoid sending a player down into traffic while distant water is in sight.
  if (dy * dy < Math.max(0.2, horizontal * 0.08)) return yaw;
  return yaw + (dy < 0 ? " and lower" : " and higher");
}

// The right pane as seen from inside. Both neighboring houses also have open doors.
const exits = HOMES.map(home => ({
  pane: { x: home.x + 0.4, y: 1.78, z: home.z + ROOM.minZ },
  door: { x: home.x - 2, y: 1.1, z: home.z + ROOM.minZ },
}));

function wayOut(w: NightWorld, p: PlayerRef): string {
  const territory = territoryAt(p.pos);
  const index = territory === "bedroom" ? 0 : territory === "cottage" ? 1 : 2;
  const { pane, door } = exits[index]!;
  if (index && (!w.res.conditions.windows[index] || distance2(p.pos, door) < distance2(p.pos, pane))) {
    return `Open door ${bearing(p, door)} · fly out to the garden.`;
  }
  return `Open pane ${bearing(p, pane)} · fly through above the sill.`;
}

/** One per Night. Sources persist, but their positions, wind and the best
 * signal change during flight. Never lead a player into a wall for a meal. */
export class Tutorial {
  private steering = 0;
  private flew = false;
  private hosts?: number[];
  private plants?: number[];
  private waters?: number[];
  private mate?: number;

  observe(input: NightInput): void {
    this.steering += Math.abs(input.mouseDX) + Math.abs(input.mouseDY);
    // Space may still be held from emergence. Teach steering until horizontal flight.
    this.flew ||= input.forward || input.left || input.right;
  }

  private hunt(w: NightWorld, p: PlayerRef, inside: boolean): string {
    const { conditions } = w.res;
    const territory = territoryAt(p.pos);
    let source: Pos | undefined;
    let target = -1, best = Infinity;
    for (const id of this.hosts ??= w.query("host")) {
      const host = w.get<Host>(id, "host")!;
      if (!host.pool.remaining) continue;
      let at = w.get<Roamer>(id, "roamer")?.breath ?? posOf(w, id);
      if (indoors(at) !== inside || (inside && territoryAt(at) !== territory)) continue;
      if (inside && territory === "bedroom") {
        at = host.kind === "cat" ? BEDROOM.cat.breath : BEDROOM.bed.breath;
      }
      // A plume coming toward us is easier to pick out at a distance.
      const wind = conditions.wind;
      const d = distance2(p.pos, at);
      const downwind = (p.pos.x - at.x) * wind.x + (p.pos.z - at.z) * wind.z > 0;
      const score = !inside && d > 4 && downwind ? d * 0.7 : d;
      if (score < best) {
        best = score;
        source = at;
        target = id;
      }
    }
    if (!source) return inside ? wayOut(w, p) : "Look for warm bodies through an open window.";
    if (inside && territory === "bedroom" && source === BEDROOM.bed.breath) {
      if (conditions.net && p.pos.x < NET.gap.x) return `CO2 through the gold gap ${bearing(p, NET.gap)} · enter above the headboard.`;
      if (conditions.blanket) return `CO2 from the exposed face ${bearing(p, source)} · avoid the blanket.`;
    }
    const turn = bearing(p, source);
    if (best > 36) return `Faint CO2 ${turn} · follow the drifting trail back to its source.`;
    const label = w.get<Roamer>(target, "roamer")?.label ?? w.get<Host>(target, "host")!.kind;
    return best < 2.25
      ? `Warm ${label} ${turn} · brake with S, then click in reach.`
      : `Mint CO2 trail · ${label} ${turn}.`;
  }

  private lay(w: NightWorld, p: PlayerRef, inside: boolean): string {
    const { colony, night } = w.res;
    const d = colony.dynasty;
    const urgent = night.dawn < 22 || p.mosquito.energy < 22;
    if (inside && (territoryAt(p.pos) !== "bedroom" || (!urgent && d.feedingRuns && !d.endless))) {
      return wayOut(w, p);
    }
    let best = Infinity, target = -1;
    for (const id of this.waters ??= w.query("eggSpot")) {
      const { habitat, used } = w.get<EggSpotC>(id, "eggSpot")!;
      if (used) continue;
      const at = posOf(w, id);
      if (indoors(at) !== inside) continue;
      let score = distance2(p.pos, at);
      // When time is short, return to the nearest water, even if settled.
      if (!urgent && !d.endless) {
        if (d.occupied[habitat] || habitat === "puddle") score += 400;
        if (!d.dispersed && d.feedingRuns >= 2 && (habitat === "barrel" || habitat === "tire")) score *= 0.15;
      }
      if (score < best) {
        best = score;
        target = id;
      }
    }
    if (target < 0) return inside ? wayOut(w, p) : "Watch for blue dew over still water.";
    const at = posOf(w, target);
    const { habitat } = w.get<EggSpotC>(target, "eggSpot")!;
    const name = HABITATS[habitat].name;
    const turn = bearing(p, at);
    if (distance2(p.pos, at) < 4) return `${name} ${turn} · ease down with C toward the ripples.`;
    return `Humidity ${turn} · follow blue dew to the ripples at the ${name.toLowerCase()}.`;
  }

  hint(world: NightWorld): string {
    const { colony, night } = world.res;
    const p = playerState(world);
    if (!p || night.eggSpot || night.spraying) return "";
    const { mosquito: m } = p;
    const landed = m.landedOn;
    const host = landed === null ? undefined : world.get<Host>(landed, "host");
    if (host) {
      if (host.state.swatIn !== null) return "Fly clear of the Host before the Swat lands.";
      if (host.state.stage === "awake") return "Take off now. Perch at a distance to lower Suspicion.";
      if (night.sex === "male") return "Take off to find a mate by the pond.";
      if (night.blood >= BLOOD_PER_CARD) return "Two or more choices secured · leave now or risk another sip.";
      return "Feed in short bursts. Watch Suspicion rise.";
    }
    if (landed !== null) return "A quiet perch lets nearby Hosts settle.";
    if (m.escapeTime > 0) return "Fly clear of the Host.";
    if (night.action?.kind === "eggs") return "Clicking the ripples ends this Night. Fly on to choose another Egg Spot.";
    if (night.action?.kind === "host" && !night.blood && night.sex === "female") {
      return "Click to land, then hold the mouse button to feed.";
    }
    const inside = indoors(p.pos);
    const first = colony.night === 1 && !colony.dynasty.feedingRuns;
    if (first && !night.blood && night.dawn > DAWN_SECONDS - 12) {
      if (this.steering < 80 && !this.flew) return `Mouse to steer · W to fly · ${this.hunt(world, p, inside)}`;
      if (!this.flew) return "W to fly · A / D to strafe · S to brake · Space / C to rise or descend";
    }
    if (m.energy < 22 && !night.courtship.active && !night.blood) {
      let nectar: Pos | undefined, best = Infinity;
      for (const id of this.plants ??= world.query("plant")) {
        const at = posOf(world, id);
        if (indoors(at) !== inside || (inside && territoryAt(at) !== territoryAt(p.pos))) continue;
        const d = distance2(p.pos, at);
        if (d < best) {
          nectar = at;
          best = d;
        }
      }
      if (nectar) return `Low Energy · sip Nectar ${bearing(p, nectar)}.`;
    }
    if (night.sex === "male") {
      if (inside) return wayOut(world, p);
      this.mate ??= world.query("femalePath")[0]!;
      const female = posOf(world, this.mate);
      return night.courtship.within ? "In tune · stay close and match her turns."
        : `Wingbeats ${bearing(p, female)} · follow violet rings to mirror her flight.`;
    }
    return night.blood ? this.lay(world, p, inside) : this.hunt(world, p, inside);
  }
}
