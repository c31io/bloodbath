import { canRest, DAWN_SECONDS, playerState, type NightState, type NightWorld } from "../game/night.js";
import { DEADLINE, DOMINION, MUTATIONS, objective, THRESHOLDS } from "../domain/dynasty.js";
import { TRAITS } from "../domain/types.js";
import type { Colony } from "../domain/colony.js";
import type { HostState } from "../domain/suspicion.js";
import type { EggSpotC, Host } from "../game/components.js";
import { HABITATS } from "../game/life.js";
import { BLOOD_PER_CARD, broodSize } from "../domain/brood.js";

export interface HudRefs {
  root: HTMLDivElement;
  meta: HTMLDivElement;
  time: HTMLDivElement;
  chapter: HTMLDivElement;
  goal: HTMLDivElement;
  fan: HTMLDivElement;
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
    <div id="hud-action"></div>
    <div id="hud-lock">click to fly</div>
  `;
  return {
    root,
    meta: root.querySelector("#hud-meta")!,
    time: root.querySelector("#hud-time")!,
    chapter: root.querySelector("#hud-chapter")!,
    goal: root.querySelector("#hud-goal")!,
    fan: root.querySelector("#hud-fan")!,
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
  nightOver: boolean;
}

const STAGE_LABEL: Record<HostState["stage"], string> = {
  asleep: "asleep",
  stirring: "stirring",
  awake: "awake",
  hunting: "HUNTING",
};

export class Hud {
  private night?: NightState;
  private population = 0;
  private rallies = 0;
  private remaining = 0;
  private exposure = 0;
  private maxChoices = 0;

  constructor(private refs: HudRefs) {}

  showMeta(visible: boolean): void {
    this.refs.root.dataset.playing = visible ? "true" : "false";
  }

  setLockHint(visible: boolean): void {
    this.refs.lockHint.style.display = visible ? "block" : "none";
    this.refs.action.hidden = visible;
  }

  setSuspicionVisible(visible: boolean): void {
    this.refs.suspicionRow.style.opacity = visible ? "1" : "0";
  }

  hint(text: string): void {
    this.refs.hint.textContent = text;
  }

  private updateMission({ colony, world, characterName, characterSex }: HudState): void {
    const { night, character, conditions } = world.res;
    const { dynasty, population } = colony;
    const newNight = this.night !== night;
    if (newNight) {
      this.night = night;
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
      this.refs.fan.textContent = !conditions.fan ? "" : exposure < THRESHOLDS.wings * 10
        ? `Fan flight · ${exposure / 10} / ${THRESHOLDS.wings} s`
        : `${MUTATIONS.wings.name} available to the Brood`;
    }
    if (newNight || training || population !== this.population || dynasty.rallies !== this.rallies) {
      this.population = population;
      this.rallies = dynasty.rallies;
      const mission = objective(colony);
      this.refs.meta.textContent = dynasty.endless
        ? `Night ${colony.night} · Population ${population}`
        : `Night ${colony.night}/${DEADLINE} · Population ${population}/${DOMINION}`;
      this.refs.chapter.textContent = `${mission.chapter} · ${mission.complete ? "Complete" : mission.progress}`;
      this.refs.goal.textContent = mission.goal;
    }
    const remaining = Math.max(0, Math.ceil(night.dawn));
    if (newNight || remaining !== this.remaining) {
      this.remaining = remaining;
      const deadline = conditions.windowOpen ? "fumigation" : "dawn";
      this.refs.time.textContent = `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, "0")} to ${deadline} · ${colony.sp} Skill Points`;
      this.refs.time.classList.toggle("urgent", remaining <= 15);
    }
  }

  update(state: HudState): void {
    const { world, colony } = state;
    const p = playerState(world);
    if (!p) return;
    const m = p.mosquito;
    const night = world.res.night;

    this.updateMission(state);
    this.refs.dawnFill.style.width = `${Math.max(0, Math.min(100, (night.dawn / DAWN_SECONDS) * 100))}%`;
    this.refs.energyFill.style.width = `${(m.energy / m.maxEnergy) * 100}%`;
    this.refs.bloodRow.style.display = m.sex === "female" && !world.res.conditions.windowOpen ? "block" : "none";
    const choices = m.sex === "female" ? broodSize(night.blood, night.capacity) : 0;
    if (m.sex === "female") {
      const remaining = choices * BLOOD_PER_CARD - night.blood;
      this.refs.bloodFill.style.width = `${Math.min(100, night.blood / night.capacity * 100)}%`;
      this.refs.brood.textContent = !choices ? "Feed to begin a Brood" : choices === this.maxChoices
        ? `Full Brood · ${night.blood.toFixed(2)} / ${night.capacity} ml`
        : `${choices} Offspring · ${(Math.ceil(remaining * 100) / 100).toFixed(2)} ml to next`;
    }

    let worst = 0;
    let label = "";
    let danger = false;
    for (const id of world.query("host")) {
      const host = world.get<Host>(id, "host")!;
      const s = host.state.suspicion;
      if (host.state.swatIn !== null) danger = true;
      if (s > worst || (s === worst && host.kind === "human")) {
        worst = host.state.suspicion;
        label = `${host.kind} ${STAGE_LABEL[host.state.stage]}`;
      }
    }
    this.setSuspicionVisible(worst > 5);
    this.refs.suspicionFill.style.width = `${Math.min(100, worst)}%`;
    this.refs.suspicionLabel.textContent = label;
    this.refs.suspicionRow.classList.toggle("urgent", danger);
    const { action } = night;
    let prompt = "";
    if (night.exitProgress > 0) {
      prompt = `Leaving the Bedroom · ${Math.floor(night.exitProgress * 100)}%`;
    } else if (danger) {
      prompt = m.landedOn !== null ? "Space · Escape the Swat!" : "Swat incoming · Fly clear!";
    } else if (night.spraying) {
      prompt = "Repellent · Rise above the mist!";
    } else if (m.landedOn !== null) {
      const host = world.get<Host>(m.landedOn, "host");
      prompt = canRest(world) ? "Space · Take off  /  R · Rest until tomorrow (no Brood)" : "Space · Take off";
      if (host && m.sex === "female") {
        const feed = night.blood >= night.capacity ? "Full · Find water" : !host.pool.remaining ? "Host depleted" : m.feeding ? "Feeding" : "Hold to feed";
        prompt = `${feed}  /  ${prompt}`;
      }
    } else if (action) {
      switch (action.kind) {
        case "host": prompt = "Click to land"; break;
        case "perch": prompt = "Click to perch"; break;
        case "nectar": prompt = "Click to sip Nectar"; break;
        case "rally": prompt = `Click to rally the swarm · ${colony.dynasty.rallies}/2`; break;
        case "escape": prompt = "Click to fly through the window · Freedom"; break;
        case "eggs": {
          const { quality, habitat } = world.get<EggSpotC>(action.id, "eggSpot")!;
          const spot = HABITATS[habitat];
          const consequence = habitat === "vase" && choices >= 2
            ? "Shelter a spare egg" : colony.dynasty.occupied[habitat] ? "Occupied" : "New Egg Spot";
          prompt = `Click to lay eggs · ${spot.name} · ${quality} potential\n${spot.description} · ${consequence}`;
          break;
        }
      }
    }
    this.refs.action.textContent = prompt;
    this.refs.action.classList.toggle("urgent", danger || night.spraying);

    this.refs.courtshipRow.style.display = night.courtship.active ? "block" : "none";
    this.refs.courtshipFill.style.width = `${night.courtship.resonance}%`;
  }
}

