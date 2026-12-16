import { flightReady, THRESHOLDS } from "../domain/dynasty.js";
import { BEDROOM } from "./bedroom.js";
import type { EggSpotC, Host, Pos } from "./components.js";
import { NET, WINDOW } from "./conditions.js";
import { playerState, posOf, type NightInput, type NightWorld, type PlayerRef } from "./night.js";

/** Point the first Night toward a real trail or Egg Spot without a map. */
function direction(world: NightWorld, p: PlayerRef, component: "plume" | "eggSpot"): string {
  let nearest: Pos | undefined;
  let distance = Infinity;
  for (const id of world.query(component)) {
    if (component === "eggSpot") {
      const { habitat, used } = world.get<EggSpotC>(id, component)!;
      if (used || world.res.colony.dynasty.occupied[habitat]) continue;
    }
    const at = posOf(world, id);
    const d = Math.hypot(at.x - p.pos.x, at.y - p.pos.y, at.z - p.pos.z);
    if (d < distance) {
      nearest = at;
      distance = d;
    }
  }
  return nearest ? bearing(p, nearest) : "";
}

function bearing(p: PlayerRef, nearest: Pos): string {
  const dx = nearest.x - p.pos.x, dz = nearest.z - p.pos.z;
  const turn = Math.atan2(-dx, -dz) - p.mosquito.yaw;
  if (Math.cos(turn) < -0.75) return "behind you";
  if (Math.abs(Math.sin(turn)) > 0.4) return Math.sin(turn) > 0 ? "to your left" : "to your right";
  if (nearest.y < p.pos.y - 0.45) return "ahead and below";
  if (nearest.y > p.pos.y + 0.45) return "ahead and above";
  return "straight ahead";
}

/** One instance per Night. Respond to what the player actually did, even if
 * they found the cat first, left a perch early or avoided a Swat entirely. */
export class Tutorial {
  private steering = 0;
  private flew = false;

  observe(input: NightInput): void {
    this.steering += Math.abs(input.mouseDX) + Math.abs(input.mouseDY);
    this.flew ||= input.forward || input.left || input.right || input.up || input.down;
  }

  hint(world: NightWorld): string {
    const { colony, night, conditions } = world.res;
    const p = playerState(world);
    if (!p || night.eggSpot || night.exitProgress) return "";
    const landed = p.mosquito.landedOn;
    if (night.spraying) return "Repellent drains Energy. Rise above the green cloud.";
    if (colony.night !== 1 || colony.generation !== 1) {
      const d = colony.dynasty;
      if (landed !== null || night.action?.kind === "host" || night.action?.kind === "eggs") return "";
      if (conditions.windowOpen && !flightReady(colony) && (night.rallied || d.rallies >= 2)) {
        return "The colony is not ready. Fumigation comes at dawn.";
      }
      if (conditions.windowOpen || (!d.endless && colony.night >= 24 && !night.rallied && d.rallies < 2)) {
        return `Right window pane ${bearing(p, WINDOW)} · click nearby to ${d.rallies === 2 ? "escape" : "rally"}.`;
      }
      if (night.rallied) return "Rally recorded. Perch on furniture and press R to rest.";
      if (night.blood > 0) {
        const next = direction(world, p, "eggSpot");
        return next ? `Unoccupied Egg Spot ${next} · look for ripples.` : "";
      }
      if (night.sex === "male") return "Sip Nectar, then mirror her flight to complete Courtship.";
      if (conditions.fan && d.heritage.wings < THRESHOLDS.wings) {
        return `Fly under the fan ${bearing(p, BEDROOM.fan.anchor)} without braking.`;
      }
      if (conditions.net && p.pos.x < NET.gap.x) return `Gold gap ${bearing(p, NET.gap)} · enter above the headboard.`;
      if (conditions.blanket) return `Exposed face ${bearing(p, BEDROOM.bed.breath)} · or follow CO2 to the cat.`;
      return "";
    }
    if (night.sex === "male") return "Sip Nectar, then mirror her flight to complete Courtship.";
    const host = landed === null ? undefined : world.get<Host>(landed, "host");
    if (host) {
      if (host.state.swatIn !== null) return "Fly clear of the Host before the Swat lands.";
      if (host.state.stage === "awake") return "Take off now. Perch at a distance to lower Suspicion.";
      if (night.blood >= 0.5) return "You have a choice of Offspring. Take off to find an Egg Spot, or risk another sip.";
      return "Feed in short bursts. Watch Suspicion rise.";
    }
    if (p.mosquito.escapeTime > 0) return "Fly away from the Host. Rest on a distant perch.";
    if (landed !== null) return "Take off to continue your Feeding Run.";
    if (night.blood > 0) {
      if (night.action?.kind === "eggs") return "Laying ends the Night. Egg Spot quality sets your Brood’s rarity ceiling.";
      return `Find the ripples ${direction(world, p, "eggSpot")} to lay eggs.`;
    }
    if (night.action?.kind === "host") return "Land on the warm surface, then hold to feed.";
    if (this.steering < 80) return "Move the mouse to steer. Look for the rising trails.";
    if (!this.flew) return "W to fly · A / D to strafe · S to brake · Space / C to rise or descend";
    return `Follow the CO2 trail ${direction(world, p, "plume")} to a warm Host.`;
  }
}
