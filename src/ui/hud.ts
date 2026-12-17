import { canRest, DAWN_SECONDS, playerState, posOf, type NightState, type NightWorld, type PlayerRef } from "../game/night.js";
import { DEADLINE, LEGACY_POPULATION, MUTATIONS, objective, THRESHOLDS } from "../domain/dynasty.js";
import { indoors, TERRITORIES, territoryOf } from "../domain/territory.js";
import { TRAITS } from "../domain/types.js";
import type { Colony } from "../domain/colony.js";
import type { HostState } from "../domain/suspicion.js";
import type { EggSpotC, Host } from "../game/components.js";
import { HABITATS } from "../game/life.js";
import type { Roamer } from "../game/roamers.js";
import { BLOOD_PER_CARD, broodSize } from "../domain/brood.js";

export interface HudRefs {
  root: HTMLDivElement;
  meta: HTMLDivElement;
  time: HTMLDivElement;
  chapter: HTMLDivElement;
  goal: HTMLDivElement;
  fan: HTMLDivElement;
  place: HTMLDivElement;
  weather: HTMLDivElement;
  route: HTMLDivElement;
  warning: HTMLDivElement;
  dawnFill: HTMLDivElement;
  energyFill: HTMLDivElement;
  bloodRow: HTMLDivElement;
  bloodFill: HTMLDivElement;
  suspicionRow: HTMLDivElement;
  suspicionFill: HTMLDivElement;
  suspicionLabel: HTMLDivElement;
  courtshipRow: HTMLDivElement;
  courtshipFill: HTMLDivElement;
  name: HTMLDivElement;
  hint: HTMLDivElement;
  action: HTMLDivElement;
  brood: HTMLDivElement;
  lockHint: HTMLDivElement;
}

export function buildHud(root: HTMLDivElement): HudRefs {
  root.innerHTML = `
    <div class="hud-status">
      <div id="hud-meta"></div><div id="hud-time"></div><div id="hud-fan"></div>
    </div>
    <div class="hud-mission">
      <div id="hud-chapter"></div><div id="hud-goal"></div>
    </div>
    <div id="hud-dawn"><div id="hud-dawn-fill"></div></div>
    <div id="hud-vitals">
      <div class="vital-label">Energy</div>
      <div class="bar"><div id="hud-energy"></div></div>
      <div id="hud-blood-row">
        <div class="vital-label" id="hud-brood"></div>
        <div class="bar blood"><div id="hud-blood"></div></div>
      </div>
    </div>
    <div id="hud-suspicion"><span id="hud-suspicion-label"></span><div class="bar"><div id="hud-suspicion-fill"></div></div></div>
    <div id="hud-courtship"><span>mirror her flight</span><div class="bar"><div id="hud-courtship"></div></div></div>
    <div id="hud-name"></div>
    <div id="hud-hint"></div>
    <div class="hud-local">
      <div id="hud-place"></div><div id="hud-weather"></div><div id="hud-route"></div>
    </div>
    <div class="hud-prompts"><div id="hud-warning"></div><div id="hud-action"></div></div>
    <div id="hud-lock">Paused · click to fly</div>
  `;
  return {
    root,
    meta: root.querySelector("#hud-meta")!,
    time: root.querySelector("#hud-time")!,
    chapter: root.querySelector("#hud-chapter")!,
    goal: root.querySelector("#hud-goal")!,
    fan: root.querySelector("#hud-fan")!,
    place: root.querySelector("#hud-place")!,
    weather: root.querySelector("#hud-weather")!,
    route: root.querySelector("#hud-route")!,
    warning: root.querySelector("#hud-warning")!,
    dawnFill: root.querySelector("#hud-dawn-fill")!,
    energyFill: root.querySelector("#hud-energy")!,
    bloodRow: root.querySelector("#hud-blood-row")!,
    bloodFill: root.querySelector("#hud-blood")!,
    suspicionFill: root.querySelector("#hud-suspicion-fill")!,
    suspicionRow: root.querySelector("#hud-suspicion")!,
    suspicionLabel: root.querySelector("#hud-suspicion-label")!,
    courtshipRow: root.querySelector("#hud-courtship")!,
    courtshipFill: root.querySelector("#hud-courtship")!,
    name: root.querySelector("#hud-name")!,
    hint: root.querySelector("#hud-hint")!,
    action: root.querySelector("#hud-action")!,
    brood: root.querySelector("#hud-brood")!,
    lockHint: root.querySelector("#hud-lock")!
  };
}

export interface HudState {
  world: NightWorld;
  colony: Colony;
  characterName: string;
  characterSex: string;
  locked: boolean;
}

const STAGE_LABEL: Record<HostState["stage"], string> = {
  asleep: "calm",
  stirring: "wary",
  awake: "alert",
  hunting: "Swat",
};

function show(el: HTMLElement, value: string): void {
  if (el.textContent !== value) el.textContent = value;
}

function routeAdvice(world: NightWorld, p: PlayerRef, inside: boolean): string {
  const { conditions, outdoors, night, colony } = world.res;
  if (inside) {
    if (night.territory !== "bedroom") return "The front door is always open.";
    if (night.blood) return "Indoor water won’t expand your territory.";
    if (conditions.net) return "The gold gap leads to the sleeper.";
    if (conditions.fan) return "Fly low to keep clear of the fan.";
    return "Warm objects can fool you. Check for breath.";
  }
  if (p.pos.y > 3.2) return "Bats patrol the open sky. C to drop.";
  if (night.territory === "street") return "Cross above the cars, below the bats.";
  if (outdoors.sheltered) return p.mosquito.landedOn === null ? "Click to perch when in reach." : "The leaves break the wind.";
  if (outdoors.rain > 0) return "Shelter beneath leaves to save Energy.";
  if (night.territory === "cottage" || night.territory === "porch") {
    const i = night.territory === "cottage" ? 1 : 2;
    return conditions.windows[i] ? "Open pane · glide through the gap." : "Window shut · use the front door.";
  }
  if (night.territory === "bedroom") return "The Bedroom window is open.";
  if (night.territory === "pond" || night.territory === "pool") {
    if (p.pos.y < 1.4 && !night.blood) return "Space to rise above the dragonflies.";
    if (night.sex === "male") return "Match her turns to build resonance.";
    if (!colony.dynasty.reserve && night.blood > 0 && night.territory === "pond") return "Two choices here shelter a spare egg.";
  }
  if (night.territory === "backyard") {
    if (conditions.gathering && !night.blood) return "Guests are gathering by the birdbath.";
    if (night.blood && !colony.dynasty.dispersed) return "Beyond the road: barrel and tire.";
    return "Watch the gates for silk and spray.";
  }
  if (night.territory === "orchard") return "The barrel holds food and rivals.";
  if (night.territory === "works") return "Still water collects inside the tire.";
  return conditions.gusts ? "Hold S to brake against gusts." : "Shift to boost · S to brake.";
}

export class Hud {
  private night?: NightState;
  private hosts: number[] = [];
  private discovered = 0;
  private remaining = 0;
  private exposure = 0;
  private maxChoices = 0;

  constructor(private refs: HudRefs) {}

  showMeta(visible: boolean): void {
    this.refs.root.dataset.playing = visible ? "true" : "false";
  }

  setSuspicionVisible(visible: boolean): void {
    this.refs.suspicionRow.style.opacity = visible ? "1" : "0";
  }

  hint(text: string): void {
    show(this.refs.hint, text);
  }

  private updateLocal(world: NightWorld, p: PlayerRef): void {
    const { outdoors, conditions, night } = world.res;
    const inside = indoors(p.pos);
    const { wind, rain, sheltered, warning } = outdoors;
    let air = "Indoors";
    if (!inside) {
      const relative = Math.atan2(-wind.x, -wind.z) - p.mosquito.yaw;
      const push = Math.cos(relative);
      const drift = push > 0.68 ? "Tailwind" : push < -0.68 ? "Headwind"
        : Math.sin(relative) > 0 ? "Drifting left" : "Drifting right";
      air = sheltered ? "Under cover" : `${conditions.gusts ? "Gusts" : "Breeze"} · ${drift}`;
      if (rain > 0) air = `Rain · ${air}`;
    }
    show(this.refs.place, TERRITORIES[night.territory]);
    show(this.refs.weather, air);
    show(this.refs.route, routeAdvice(world, p, inside));
    show(this.refs.warning, warning);
  }

  private updateMission({ colony, world, characterName, characterSex }: HudState): void {
    const { night, character } = world.res;
    const { dynasty, population } = colony;
    const newNight = this.night !== night;
    if (newNight) {
      this.night = night;
      this.hosts = world.query("host");
      const trait = character.trait ? ` · ${TRAITS[character.trait].name}` : "";
      const mutations = character.mutations?.map(id => ` · ${MUTATIONS[id].name}`).join("") ?? "";
      this.refs.name.textContent = `${characterName} ${characterSex === "female" ? "♀" : "♂"}${trait}${mutations}`;
      this.maxChoices = broodSize(night.capacity, night.capacity);
      this.refs.bloodRow.style.setProperty("--steps", String(night.capacity / BLOOD_PER_CARD));
    }
    const exposure = Math.floor(dynasty.heritage.wings * 10);
    const training = exposure !== this.exposure;
    if (newNight || training) {
      this.exposure = exposure;
      this.refs.fan.textContent = !exposure ? "" : exposure < THRESHOLDS.wings * 10
        ? `Wind flight · ${exposure / 10} / ${THRESHOLDS.wings} s`
        : newNight ? "" : `${MUTATIONS.wings.name} available to the Brood`;
    }
    if (newNight || this.discovered !== dynasty.explored.length) {
      this.discovered = dynasty.explored.length;
      const mission = objective(colony);
      this.refs.meta.textContent = dynasty.endless
        ? `Night ${colony.night} · Population ${population}`
        : `Night ${colony.night}/${DEADLINE} · Population ${population}/${LEGACY_POPULATION}`;
      this.refs.chapter.textContent = `${mission.chapter} · ${mission.complete ? "Complete" : mission.progress}`;
      this.refs.goal.textContent = mission.goal;
    }
    const remaining = Math.max(0, Math.ceil(night.dawn));
    if (newNight || remaining !== this.remaining) {
      this.remaining = remaining;
      const deadline = !dynasty.endless && colony.night === DEADLINE ? "winter" : "dawn";
      this.refs.time.textContent = `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, "0")} to ${deadline} · ${colony.sp} Skill Points`;
      this.refs.time.classList.toggle("urgent", remaining <= 15);
    }
  }

  update(state: HudState): void {
    const { world, colony, locked } = state;
    this.refs.lockHint.style.display = locked ? "none" : "block";
    this.refs.action.hidden = !locked;
    const p = playerState(world);
    if (!p) return;
    const m = p.mosquito;
    const night = world.res.night;

    this.updateMission(state);
    this.updateLocal(world, p);
    this.refs.dawnFill.style.width = `${Math.max(0, Math.min(100, (night.dawn / DAWN_SECONDS) * 100))}%`;
    this.refs.energyFill.style.width = `${(m.energy / m.maxEnergy) * 100}%`;
    const depleted = m.energy < 22;
    this.refs.energyFill.classList.toggle("depleted", depleted);
    this.refs.bloodRow.style.display = m.sex === "female" ? "block" : "none";
    const choices = m.sex === "female" ? broodSize(night.blood, night.capacity) : 0;
    if (m.sex === "female") {
      const remaining = choices * BLOOD_PER_CARD - night.blood;
      this.refs.bloodFill.style.width = `${Math.min(100, night.blood / night.capacity * 100)}%`;
      show(this.refs.brood, !choices ? "Feed to begin a Brood" : choices === this.maxChoices
        ? `Full Brood · ${night.blood.toFixed(2)} / ${night.capacity} ml`
        : `${choices} Offspring · ${(Math.ceil(remaining * 100) / 100).toFixed(2)} ml to next`);
    }

    let worst = 0;
    let label = "";
    let danger = false;
    for (const id of this.hosts) {
      const host = world.get<Host>(id, "host")!;
      const s = host.state.suspicion;
      if (host.state.swatIn !== null) danger = true;
      if (s <= worst) continue;
      // A Host stays wary after a Swat. Its old suspicion floor should not
      // mask the next meal halfway across the neighborhood.
      const at = posOf(world, id);
      if (host.state.swatIn === null && m.landedOn !== id &&
        (at.x - p.pos.x) ** 2 + (at.y - p.pos.y) ** 2 + (at.z - p.pos.z) ** 2 > 6.25) continue;
      worst = s;
      label = `Suspicion · ${STAGE_LABEL[host.state.stage]}`;
    }
    this.setSuspicionVisible(worst > 5);
    this.refs.suspicionFill.style.width = `${Math.min(100, worst)}%`;
    show(this.refs.suspicionLabel, label);
    this.refs.suspicionRow.classList.toggle("urgent", danger);
    const { action } = night;
    let prompt = "";
    if (danger) {
      prompt = m.landedOn !== null ? "Space · Escape the Swat!" : "Swat incoming · Fly clear!";
    } else if (night.spraying) {
      prompt = "Repellent · Rise above the mist!";
    } else if (m.landedOn !== null) {
      const host = world.get<Host>(m.landedOn, "host");
      prompt = "Space · Take off";
      if (canRest(world)) prompt += "  /  R · Rest until dawn (no Brood)";
      else if (!host) prompt += world.res.outdoors.warning ? "  /  Unsafe to rest"
        : `  /  Rest in ${Math.ceil(night.dawn - DAWN_SECONDS + 12)} s`;
      if (host && m.sex === "female") {
        const feed = night.blood >= night.capacity ? "Full · Find water" : !host.pool.remaining ? "Host depleted" : m.feeding ? "Feeding" : "Hold to feed";
        prompt = `${feed}  /  ${prompt}`;
      }
    } else if (action) {
      switch (action.kind) {
        case "host": {
          const label = world.get<Roamer>(action.id, "roamer")?.label ?? world.get<Host>(action.id, "host")!.kind;
          prompt = `Click to land · ${label}`;
          break;
        }
        case "perch": prompt = "Click to perch"; break;
        case "nectar": prompt = "Click to sip Nectar"; break;
        case "eggs": {
          const { quality, habitat } = world.get<EggSpotC>(action.id, "eggSpot")!;
          const spot = HABITATS[habitat];
          const consequence = (habitat === "vase" || habitat === "pond") && choices >= 2 && !colony.dynasty.reserve
            ? "Shelter a spare egg" : habitat === "puddle" ? "Temporary"
            : colony.dynasty.occupied[habitat] ? "Occupied"
            : territoryOf(habitat) === "bedroom" ? "Indoor Egg Spot" : "New territory";
          prompt = `Click to lay eggs · ${spot.name} · ${quality} potential\n${spot.description} · ${consequence}`;
          break;
        }
      }
    }
    show(this.refs.action, prompt);
    const immediate = danger || night.spraying;
    this.refs.action.classList.toggle("urgent", immediate);
    const late = night.blood > 0 && night.dawn <= 15;
    this.refs.root.classList.toggle("emergency", locked && (immediate || !!world.res.outdoors.warning || depleted || late));

    this.refs.courtshipRow.style.display = night.courtship.active ? "block" : "none";
    this.refs.courtshipFill.style.width = `${night.courtship.resonance}%`;
  }
}

