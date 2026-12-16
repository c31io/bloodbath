import { SKILL_CATALOG, type SkillId } from "../domain/skills.js";
import type { OffspringCard } from "../domain/types.js";
import { DEADLINE, DOMINION } from "../domain/dynasty.js";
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
    <h1>BLOODBATH</h1>
    <p class="sub">${colony.dynasty.endless ? "Endless Survival" : "A mosquito dynasty"}</p>
    ${stats(colony)}${routes(colony)}${briefing(colony)}
  `, "menu");
  const begin = colony.brood ? "Choose an Offspring" : colony.roster[0]?.rest ? "Return to the Bedroom" : "Begin as an egg";
  panel.append(button(begin, actions.onBegin, "primary"), journal(colony));
  const options = document.createElement("div");
  options.className = "menu-actions";
  options.append(button("Skills", actions.onSkills), button("How to play", actions.onHow));
  panel.append(options);
  if (colony.endlessUnlocked && !colony.dynasty.endless) {
    panel.append(button("Start Endless Survival · new bloodline", actions.onEndless));
  }
  panel.append(button("Forget this bloodline", actions.onReset, "danger"));
}

export function showHow(onClose: () => void): void {
  const panel = showPanel(`
    <h2>How to play</h2>
    <p><b>Win the Bedroom.</b> Reach ${DOMINION} Population for Dominion, or escape on Night ${DEADLINE} for Freedom. Check Chapters for your progress. In Endless Survival, keep the bloodline alive as long as you can.</p>
    <p><b>Egg & larva.</b> Click when the shell thins. Swim with <b>A / D</b>, dive with <b>S</b> for glowing food and rise with <b>W</b> for air. Avoid red predators. Eating helps you heal and molt.</p>
    <p><b>Pupa.</b> Float for air, dive when the surface stirs, then rise to emerge. Press <b>Space</b> when your wings are ready. Rapid Development leaves a smaller adult with 15% less Energy.</p>
    <p><b>Flight.</b> Steer with the mouse. <b>W</b> flies forward, <b>A / D</b> strafe, <b>S</b> brakes. <b>Space</b> rises or takes off; <b>C</b> descends. Hold <b>Shift</b> to boost.</p>
    <p><b>Feeding Run · ♀</b> Follow CO₂ to a Host. Heat also outlines decoys. Click to land, hold the mouse button to feed. Watch Suspicion. Press <b>Space</b> at the first sign of a Swat and fly clear.</p>
    <p><b>Brood.</b> Each extra 0.5 ml adds a choice, up to six. Deep reserves allows eight but slows takeoff above 2.5 ml. Follow ripples and click to lay before dawn. The water limits rarity and shapes the next larva’s life. Choose one Offspring to grow the colony.</p>
    <p><b>Courtship · ♂</b> Click to sip Nectar, find the glowing female and mirror her flight. Success earns Skill Points and costs his life.</p>
    <p><b>Rest.</b> Click to perch on furniture away from Hosts to lower Suspicion. After the first 12 seconds of the Night, press <b>R</b> while perched to end it without a Brood. You can’t skip an incoming Swat or the final Night.</p>
    <p><b>Countermeasures.</b> Stay low to avoid the fan or fly high through its current to develop stronger wings. Pass through the gold-edged gap over the headboard to reach the exposed face. Fly above or around green mist.</p>
    <p><b>Freedom.</b> Reach five Population, keep three Egg Spots occupied, survive a Night with repellent and keep a winged mosquito alive. Click by the right window pane on two different Nights from Night 24 to rally, then click there to escape on Night ${DEADLINE}.</p>
    <p><b>Tools.</b> Press <b>\`</b> for developer instruments.</p>
  `, "instructions");
  panel.append(button("Back", onClose));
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
  const spare = first.habitat === "vase" && brood.length >= 2;
  const panel = showPanel(`
    <h2>The Brood</h2>
    <p class="stats">Choose one Offspring for Night ${nightNumber + 1} · +1 Population</p>
    <p>${mother ? `Mother: <b>${text(mother.name)}</b> · ` : ""}${spot.name} · ${spot.description}</p>
    <p>♀ Feed and lay eggs · ♂ Court for Skill Points at the cost of one life</p>
    ${spare ? `<p class="bulletin">A spare egg will stay hidden in the vase.</p>` : ""}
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
    case "survived":
      title = "Dawn breaks";
      body = `${name} leaves a Brood in the ${HABITATS[result.brood[0]!.habitat].name.toLowerCase()}.`;
      break;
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
    case "escaped":
      title = "Beyond the window";
      body = `${name} led the swarm outside.`;
      break;
  }
  const panel = showPanel(`<h2>${title}</h2><p>${body}</p>${stats(colony)}${briefing(colony)}`);
  panel.append(button("Continue", onContinue, "primary"), journal(colony));
}

export function showEnding(colony: Colony, onRestart: () => void, onEndless: () => void): void {
  const { ending, reserve, endless, news } = colony.dynasty;
  const won = ending === "freedom" || ending === "dominion";
  const deadline = !endless && colony.night >= DEADLINE && colony.population > 0;
  const story = {
    freedom: ["Freedom", "The swarm clears the window before fumigation. In a pool of rainwater beyond the Bedroom, your colony lays its first eggs under open sky."],
    dominion: ["Dominion", `At ${DOMINION} strong, the swarm has driven the Hosts from their bed. They leave the Bedroom behind. It belongs to your dynasty now.`],
    lastEgg: ["The Last Egg", `The swarm is gone. Deep in the forgotten vase, ${reserve ? text(reserve.name) : "a single egg"} survives to carry the bloodline on.`],
    collapse: ["Dynasty Collapse", deadline ? "The window closes. Fumigation claims the Bedroom before the colony can escape." : "The last of the bloodline has fallen. No egg waits in the vase."],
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
