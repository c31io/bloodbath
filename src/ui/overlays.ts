import { SKILL_CATALOG, type SkillId } from "../domain/skills.js";
import type { OffspringCard } from "../domain/types.js";
import { DEADLINE, LEGACY_POPULATION } from "../domain/dynasty.js";
import { TERRITORIES, territoryAt, territoryOf } from "../domain/territory.js";
import type { Colony } from "../domain/colony.js";
import type { NightResult } from "../game/flow.js";
import { HABITATS } from "../game/life.js";
import { briefing, journal, records, routes, stats, text, traits } from "./chronicle.js";

export interface MenuActions {
  onBegin: () => void;
  onEndless: () => void;
  onSkills: () => void;
  onHow: () => void;
  onReset: () => void;
}

function showPanel(content: string, kind = ""): HTMLDivElement {
  const el = document.querySelector<HTMLDivElement>("#overlay")!;
  const panel = document.createElement("div");
  panel.className = `panel ${kind}`;
  panel.innerHTML = content;
  el.replaceChildren(panel);
  el.style.display = "flex";
  return panel;
}

export function hideOverlay(): void {
  const el = document.querySelector<HTMLDivElement>("#overlay")!;
  el.innerHTML = "";
  el.style.display = "none";
}

function button(label: string, onClick: () => void, cls = ""): HTMLButtonElement {
  const b = document.createElement("button");
  b.textContent = label;
  b.className = `btn ${cls}`;
  b.addEventListener("click", onClick);
  return b;
}

export function showMenu(colony: Colony, actions: MenuActions): void {
  const panel = showPanel(`
    <p class="sub">${colony.dynasty.endless ? "Endless Survival" : "A mosquito dynasty"}</p>
    <h1>BLOODBATH</h1>
    ${routes(colony)}${stats(colony)}${briefing(colony)}
  `, "menu");
  const returning = colony.roster[0]?.rest;
  const begin = colony.brood ? "Choose an Offspring" : returning ? `Return · ${TERRITORIES[territoryAt(returning)]}` : "Begin as an egg";
  const options = document.createElement("div");
  options.className = "menu-actions";
  options.append(button("How to play", actions.onHow), button("Skills", actions.onSkills));
  panel.append(button(begin, actions.onBegin, "primary"), options, journal(colony));
  if (colony.endlessUnlocked && !colony.dynasty.endless) {
    panel.append(button("Start Endless Survival · new bloodline", actions.onEndless));
  }
  if (colony.dynasty.family.length || colony.skills.size || colony.sp || colony.endlessUnlocked || colony.generation > 1) {
    const forget = button("Forget this bloodline", () => {
      const confirm = button("Erase all progress & skills", actions.onReset, "danger");
      forget.replaceWith(confirm);
      confirm.focus();
    }, "danger");
    panel.append(forget);
  }
}

export function showHow(onClose: () => void): void {
  const panel = showPanel(`
    <h2>How to play</h2>
    <p>One egg waits beneath the lily pads. Raise a colony of <b>${LEGACY_POPULATION}</b> and complete all seven Chapters by Night <b>${DEADLINE}</b> for Legacy. You never have to enter a house.</p>
    <h3>From egg to open air</h3>
    <p><b>Hatch.</b> Click when the shell thins. Swim with <kbd>A / D</kbd>, dive with <kbd>S</kbd> for glowing food and rise with <kbd>W</kbd> for air. Dodge red predators. As a pupa, dive when the surface stirs. Return for air, then press <kbd>Space</kbd> when your wings are ready.</p>
    <p><b>Fly.</b> Steer with the mouse. <kbd>W</kbd> flies forward, <kbd>A / D</kbd> strafe and <kbd>S</kbd> brakes. <kbd>Space</kbd> rises or takes off; <kbd>C</kbd> descends. Hold <kbd>Shift</kbd> to boost. Press <kbd>Esc</kbd> to pause, click to resume.</p>
    <p><b>First meal · ♀</b> Rise out of reach of the dragonflies. Follow a walker along the garden fence. Click near warm skin to land. Hold to feed, then release to slow Suspicion. Hit <kbd>Space</kbd> and fly clear before the Swat lands.</p>
    <p><b>Lay.</b> Follow blue dew to the pond or backyard birdbath. Click near the ripples before dawn to end the Night. Even a small sip gives one Offspring; each additional 0.5 ml earns another choice. Choose one to play and grow your Population.</p>
    <h3>Read the neighborhood</h3>
    <dl class="senses">
      <dt>CO₂</dt><dd>Trace drifting mint wisps against the breeze to find a Host.</dd>
      <dt>Heat</dt><dd>Look for warm orange outlines nearby. A lamp glows but doesn’t breathe.</dd>
      <dt>Humidity</dt><dd>Blue beads rise from water. A rain puddle is temporary; a barrel can sustain a colony.</dd>
      <dt>Wind</dt><dd>Watch the drift of airborne motes. Ride a tailwind or brake against a gust.</dd>
      <dt>Vibration</dt><dd>Amber ripples point toward danger. Change height or veer away.</dd>
      <dt>Emergencies</dt><dd>Red edges mean act now. Follow the warning, check air or Energy, or lay eggs before dawn. Reduced motion keeps the edges steady.</dd>
      <dt>Wingbeat</dt><dd>Violet rings lead males to a mate near the pond. Mirror her until she glows mint. Courtship earns Skill Points but costs his life.</dd>
    </dl>
    <h3>Return before dawn</h3>
    <p><b>Outside.</b> Keep near head height to clear webs, cars and sprinkler spray. Bats hunt higher up. Rain saps Energy and pushes you down. Shelter under leaves, or click at flowers for Nectar.</p>
    <p><b>Inside.</b> Fly through the open pane of the Bedroom or a neighbor’s front door. Stay below the fan, above green repellent and pass through the gold gap in the bed net. Follow the sleeper’s breath to the exposed face.</p>
    <p><b>Rest.</b> Click to perch on a leaf or furniture. Once 12 seconds have passed, press <kbd>R</kbd> to end the Night alive without a Brood. Wait for danger warnings and Swats to clear first.</p>
    <p><b>Legacy.</b> Visit three territories, survive a stormy Night outdoors and lay at permanent Egg Spots in three outdoor territories. Include the orchard barrel or discarded tire across the street. A Brood of two or more in the pond or forgotten vase shelters a spare egg.</p>
    <p><b>Tools.</b> Press <kbd>\`</kbd> for developer instruments.</p>
  `, "instructions");
  panel.prepend(button("Back", onClose));
}

export function showSkills(colony: Colony, onBuy: (id: SkillId) => void, onClose: () => void): void {
  const panel = showPanel(`<h2>Species Skills</h2><p class="stats">${colony.sp} Skill Points · Skills and points survive Dynasty Collapse</p>`);
  for (const def of Object.values(SKILL_CATALOG)) {
    const row = document.createElement("div");
    row.className = "skill-row";
    const owned = colony.skills.has(def.id);
    row.innerHTML = `<div><b>${def.name}</b><span class="desc">${def.description}</span></div>`;
    const afford = colony.sp >= def.cost && !owned;
    row.appendChild(button(owned ? "known" : `${def.cost} Skill Points`, () => onBuy(def.id), afford ? "primary" : "ghost"));
    row.querySelector("button")!.disabled = !afford;
    panel.appendChild(row);
  }
  panel.appendChild(button("Back", onClose));
}

export function showBrood(brood: OffspringCard[], nightNumber: number, onPick: (card: OffspringCard) => void, colony: Colony): void {
  const first = brood[0]!;
  const mother = colony.dynasty.family.find(member => member.id === first.motherId);
  const spot = HABITATS[first.habitat];
  const spare = !colony.dynasty.reserve && (first.habitat === "pond" || first.habitat === "vase") && brood.length >= 2;
  const final = !colony.dynasty.endless && nightNumber === DEADLINE;
  const panel = showPanel(`
    <h2>The Brood</h2>
    <p class="stats">${final ? "Final Brood · Choose one Offspring before winter" : `Night ${nightNumber} · Choose one Offspring`} · +1 Population</p>
    <p>${mother ? `Mother: <b>${text(mother.name)}</b> · ` : ""}${spot.name} · ${spot.description}</p>
    <p>♀ Feed and lay eggs · ♂ Court for Skill Points at the cost of one life</p>
    ${spare ? `<p class="bulletin">A spare egg will stay hidden ${first.habitat === "pond" ? "among the pond reeds" : "in the vase"}.</p>` : ""}
    ${briefing(colony)}
  `, "brood");
  panel.append(journal(colony));
  const row = document.createElement("div");
  row.className = "cards";
  brood.forEach((card, i) => {
    const cardEl = document.createElement("button");
    cardEl.className = `card ${card.rarity}`;
    cardEl.style.animationDelay = `${i * 0.12}s`;
    cardEl.innerHTML = `
      <span class="cname">${text(card.name)} ${card.sex === "female" ? "♀" : "♂"}</span>
      <span class="rarity">${card.rarity}</span>
      ${traits(card, mother)}
    `;
    cardEl.addEventListener("click", () => onPick(card));
    row.appendChild(cardEl);
  });
  panel.appendChild(row);
}

export function showNightEnd(result: NightResult, colony: Colony, characterName: string, onContinue: () => void): void {
  const name = text(characterName);
  let title: string;
  let body: string;
  switch (result.kind) {
    case "survived": {
      const habitat = result.brood[0]!.habitat;
      title = `Dawn · ${TERRITORIES[territoryOf(habitat)]}`;
      body = `${name} leaves a Brood in the ${HABITATS[habitat].name.toLowerCase()}.`;
      break;
    }
    case "swatted":
      title = "Swatted.";
      body = `${name} fell to a Host. Take off with Space as soon as the Host moves to strike.`;
      break;
    case "starved":
      title = "Spent.";
      body = `${name} ran out of Energy. Look for Nectar and avoid long boosts.`;
      break;
    case "mated":
      title = "A dance, then dust";
      body = `${name} earned ${result.sp} Skill Points for the species at the cost of his life.`;
      break;
    case "lostInWater":
      title = "Lost beneath the surface";
      body = `${name} never took flight. Rise for air and dive when the water stirs.`;
      break;
    case "rested":
      title = "Back at the perch";
      body = `${name} lives to fly again. No Brood this Night.`;
      break;
    case "lostOutside":
      title = "Lost in the open";
      body = `${name} · ${text(result.cause)} Watch for amber vibrations. Fly above the traffic and below the bats.`;
      break;
  }
  const panel = showPanel(`<h2>${title}</h2><p>${body}</p>${stats(colony)}${briefing(colony)}`);
  panel.append(button("Continue", onContinue, "primary"), journal(colony));
}

export function showEnding(colony: Colony, onRestart: () => void, onEndless: () => void): void {
  const { ending, reserve, endless, news } = colony.dynasty;
  const won = ending === "legacy";
  const winter = !endless && colony.night >= DEADLINE;
  const far = colony.dynasty.occupied.barrel ? "the orchard’s rain barrel" : "a tire left at the construction site";
  const refuge = reserve?.habitat === "pond" ? "in the reeds at the garden pond" : "inside the forgotten vase";
  const story = {
    legacy: ["Legacy", `Across the street, a clutch of eggs clings to the waterline of ${far}. When winter silences the gardens, your bloodline will wait there. The first warm rain of spring will wake a whole neighborhood.`],
    lastEgg: ["The Last Egg", `${winter ? "Frost stills the gardens." : "The last adult has fallen."} Sheltered ${refuge}, ${reserve ? text(reserve.name) : "one egg"} survives to carry the family into a new season.`],
    collapse: ["Dynasty Collapse", winter ? "Ice closes over the standing water. The colony never took hold across the neighborhood, and no sheltered egg will hatch in spring." : "The last wingbeat fades. Next season, leave a spare egg by laying a Brood of two or more in the garden pond or forgotten vase."],
  } as const;
  const [title, body] = story[ending!];
  const panel = showPanel(`
    <p class="sub">${won ? "Victory" : ending === "lastEgg" ? "One survivor" : "Bloodline lost"}</p>
    <h2>${title}</h2><p>${body}</p>
    ${stats(colony)}${records(colony)}
    ${news.length ? `<p class="bulletin">${text(news[0]!)}</p>` : ""}
    <p>${won ? "<b>Endless Survival unlocked.</b> " : ""}Your Species Skills and Skill Points endure.</p>
  `, `ending ${ending}`);
  panel.append(journal(colony));
  panel.append(button(ending === "lastEgg" ? "Hatch the Last Egg" : "Start a new dynasty", onRestart, "primary"));
  if (colony.endlessUnlocked) panel.append(button("Start Endless Survival", onEndless));
}
