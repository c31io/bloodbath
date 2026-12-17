import {
  newColony,
  nextCharacter,
  promoteOffspring,
  purchaseSkill,
  restart,
  type Colony,
} from "./domain/colony.js";
import { finishNight, restingAdult, startNight } from "./game/flow.js";
import { AquaticView } from "./game/aquatic.js";
import { Growth } from "./ui/growth.js";
import { nightInput, playerState, type NightWorld } from "./game/night.js";
import { SKILL_CATALOG, type SkillId } from "./domain/skills.js";
import type { OffspringCard } from "./domain/types.js";
import { BuzzAudio } from "./audio/buzz.js";
import { clearSave, loadColony, saveColony } from "./persist.js";
import { attachInput } from "./game/input.js";
import { Tutorial } from "./game/tutorial.js";
import { buildHud, Hud } from "./ui/hud.js";
import { hideOverlay, showBrood, showEnding, showHow, showMenu, showNightEnd, showSkills } from "./ui/overlays.js";
import { Tools } from "./ui/tools.js";
import { GameView } from "./game/view.js";

const canvas = document.querySelector<HTMLCanvasElement>("#scene")!;
const hudRoot = document.querySelector<HTMLDivElement>("#hud")!;

const view = new GameView(canvas);
const water = document.querySelector<HTMLCanvasElement>("#aquatic")!;
const aquatic = new AquaticView(water);
const growth = new Growth(document.querySelector<HTMLDivElement>("#growth")!);
const audio = new BuzzAudio();
const hud = new Hud(buildHud(hudRoot));
let tutorial: Tutorial;

let colony: Colony = loadColony() ?? newColony();
// Keep the same forecast across reloads, even before the first emergence.
saveColony(colony);
let character: OffspringCard | null = null;
let seenSips = 0;
let world: NightWorld | null = null;
let screen: "menu" | "playing" | "between" = "menu";
let inspectNX: number | null = null;
let inspectNY: number | null = null;

const tools = new Tools(view, () => world);

const input = nightInput();

attachInput(canvas, input, {
  onToolsToggle: () => tools.toggle(),
  onInspectClick: (nx, ny) => {
    if (!tools.isInspecting()) return false;
    inspectNX = nx;
    inspectNY = ny;
    return true;
  },
});

const menuActions = {
  onEndless: () => startCampaign(true),
  onBegin: () => colony.brood ? chooseOffspring(colony.brood) : beginNight(nextCharacter(colony)),
  onSkills: () => showSkills(colony, onBuySkill, () => showMenu(colony, menuActions)),
  onHow: () => showHow(() => showMenu(colony, menuActions)),
  onReset: () => {
    clearSave();
    colony = newColony();
    saveColony(colony);
    showMenu(colony, menuActions);
  },
};

function startCampaign(endless: boolean): void {
  colony = restart(colony, endless);
  saveColony(colony);
  screen = "menu";
  showMenu(colony, menuActions);
}

function ending(): void {
  screen = "between";
  showEnding(colony, () => startCampaign(false), menuActions.onEndless);
}

function onBuySkill(id: SkillId): void {
  if (purchaseSkill(colony, SKILL_CATALOG[id])) {
    saveColony(colony);
    showSkills(colony, onBuySkill, () => showMenu(colony, menuActions));
  }
}

function chooseOffspring(brood: OffspringCard[]): void {
  showBrood(brood, colony.night, (offspring) => {
    promoteOffspring(colony, offspring);
    if (colony.dynasty.ending) {
      saveColony(colony);
      if (colony.dynasty.ending === "legacy") audio.chime();
      else audio.swat();
      ending();
    } else {
      saveColony(colony, offspring);
      beginNight(offspring);
    }
  }, colony);
}

function beginNight(who: OffspringCard): void {
  audio.init();
  audio.resume();
  character = who;
  hideOverlay();
  // the live DOM input object is routed straight into the simulation
  world = startNight(colony, who, { rng: Math.random, input });
  tutorial = new Tutorial();
  seenSips = 0;
  view.bindWorld(world);
  screen = "playing";
  void canvas.requestPointerLock();
}

function endNight(): void {
  if (!world || !character) return;
  const result = finishNight(world, colony);
  saveColony(colony);
  screen = "between";
  audio.sync(null);
  const name = character.name;
  if (colony.dynasty.ending) {
    if (colony.dynasty.ending === "legacy") audio.chime();
    else audio.swat();
    ending();
  } else if (result.kind === "survived") {
    audio.chime();
    chooseOffspring(result.brood);
  } else {
    if (result.kind === "swatted" || result.kind === "starved" || result.kind === "lostOutside") audio.swat();
    if (result.kind === "mated") audio.chime();
    showNightEnd(result, colony, name, () => {
      hideOverlay();
      showMenu(colony, menuActions);
      screen = "menu";
    });
  }
  world = null;
  water.hidden = true;
  growth.hide();
  document.exitPointerLock();
}

// ---- main loop ----

let prev = performance.now();

function frame(now: number): void {
  const dt = Math.min(0.05, (now - prev) / 1000);
  prev = now;

  if (screen === "playing" && world) {
    const locked = document.pointerLockElement === canvas;
    if (locked) {
      const developing = !!world.res.life;
      if (!developing) tutorial.observe(input);
      world.update(dt);
      if (developing && !world.res.life) saveColony(colony, restingAdult(world));
      if (world.res.night.sips > seenSips) {
        seenSips = world.res.night.sips;
        audio.sip();
      }
      if (world.res.night.outcome !== "alive" || world.res.night.dawn <= 0 || world.res.night.eggSpot) endNight();
    }
    if (world) {
      const { life } = world.res;
      audio.sync(locked ? world : null);
      water.hidden = !life;
      hud.showMeta(!life);
      if (life) {
        if (life.phase === "emergence") view.sync(world, tools.channels);
        aquatic.draw(life);
        growth.update(life, locked);
        requestAnimationFrame(frame);
        return;
      }
      growth.hide();
      view.sync(world, tools.channels);
      hud.setLockHint(!locked);
      hud.update({
        world,
        colony,
        characterName: character?.name ?? "",
        characterSex: character?.sex ?? "female",
        nightOver: false,
      });
      hud.hint(locked ? tutorial.hint(world) : "");
      if (import.meta.env.DEV) {
        const p = playerState(world)!;
        const m = p.mosquito;
        document.title = `x ${p.pos.x.toFixed(2)} y ${p.pos.y.toFixed(2)} z ${p.pos.z.toFixed(2)} | yaw ${m.yaw.toFixed(2)} pitch ${m.pitch.toFixed(2)} | landed ${m.landedOn !== null} | ${world.res.night.outcome}`;
      }
      tools.update(world, inspectNX, inspectNY);
    }
  } else {
    hud.showMeta(false);
    hud.setLockHint(false);
    hud.setSuspicionVisible(false);
    view.sync(null, tools.channels);
    tools.update(null, null, null);
  }

  inspectNX = null;
  inspectNY = null;
  requestAnimationFrame(frame);
}

if (colony.dynasty.ending) ending();
else showMenu(colony, menuActions);
requestAnimationFrame(frame);
