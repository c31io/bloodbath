import { DAWN_SECONDS, playerState, type NightWorld } from "../game/night.js";
import type { Colony } from "../domain/colony.js";
import type { HostState } from "../domain/suspicion.js";
import type { EggSpotC, Host } from "../game/components.js";
import { HABITATS } from "../game/life.js";
import { BLOOD_PER_CARD, BROOD_MAX, broodSize } from "../domain/brood.js";

export interface HudRefs {
  root: HTMLDivElement;
  meta: HTMLDivElement;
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
    <div id="hud-meta"></div>
    <div id="hud-dawn"><div id="hud-dawn-fill"></div></div>
    <div id="hud-vitals">
      <div class="vital-label">Energy</div>
      <div class="bar"><div id="hud-energy"></div></div>
      <div id="hud-blood-row">
        <div class="vital-label" id="hud-brood"></div>
        <div class="bar blood" style="--steps:${BROOD_MAX - 1}"><div id="hud-blood"></div></div>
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

  update(state: HudState): void {
    const { world, colony } = state;
    const p = playerState(world);
    if (!p) return;
    const m = p.mosquito;
    const night = world.res.night;

    this.refs.meta.textContent = `Night ${colony.night} · Population ${colony.population} · ${colony.sp} Skill Points`;
    this.refs.dawnFill.style.width = `${Math.max(0, Math.min(100, (night.dawn / DAWN_SECONDS) * 100))}%`;
    this.refs.energyFill.style.width = `${(m.energy / m.maxEnergy) * 100}%`;
    this.refs.bloodRow.style.display = m.sex === "female" ? "block" : "none";
    if (m.sex === "female") {
      const choices = broodSize(night.blood);
      const remaining = choices * BLOOD_PER_CARD - night.blood;
      this.refs.bloodFill.style.width = `${Math.min(100, night.blood / ((BROOD_MAX - 1) * BLOOD_PER_CARD) * 100)}%`;
      this.refs.brood.textContent = !choices ? "Feed to begin a Brood" : choices === BROOD_MAX
        ? `${choices} Offspring · Full Brood`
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
    if (danger) {
      prompt = m.landedOn !== null ? "Space · Escape the Swat!" : "Swat incoming · Fly clear!";
    } else if (m.landedOn !== null) {
      const host = world.get<Host>(m.landedOn, "host");
      prompt = "Space · Take off";
      if (host && m.sex === "female") {
        const feed = !host.pool.remaining ? "Host depleted" : m.feeding ? "Feeding" : "Hold to feed";
        prompt = `${feed}  /  ${prompt}`;
      }
    } else if (action) {
      switch (action.kind) {
        case "host": prompt = "Click to land"; break;
        case "perch": prompt = "Click to perch"; break;
        case "nectar": prompt = "Click to sip Nectar"; break;
        case "eggs": {
          const { quality, habitat } = world.get<EggSpotC>(action.id, "eggSpot")!;
          const spot = HABITATS[habitat];
          prompt = `Click to lay eggs · ${spot.name} · ${quality} potential\n${spot.description}`;
          break;
        }
      }
    }
    this.refs.action.textContent = prompt;
    this.refs.action.classList.toggle("urgent", danger);

    this.refs.courtshipRow.style.display = night.courtship.active ? "block" : "none";
    this.refs.courtshipFill.style.width = `${night.courtship.resonance}%`;

    this.refs.name.textContent = `${state.characterName} ${state.characterSex === "female" ? "♀" : "♂"}`;
  }
}

