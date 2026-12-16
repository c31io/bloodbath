import { SKILL_CATALOG, type SkillId } from "../domain/skills.js";
import { TRAITS, type OffspringCard, type Rarity } from "../domain/types.js";
import type { Colony } from "../domain/colony.js";
import type { NightResult } from "../game/flow.js";
import { HABITATS } from "../game/life.js";

const RARITY_LABEL: Record<Rarity, string> = {
  plain: "plain",
  striped: "striped",
  ember: "ember",
  royal: "royal",
};

export interface MenuActions {
  onBegin: () => void;
  onSkills: () => void;
  onHow: () => void;
  onReset: () => void;
}

function overlay(): HTMLDivElement {
  const el = document.querySelector<HTMLDivElement>("#overlay")!;
  el.innerHTML = "";
  el.style.display = "flex";
  return el;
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
  const el = overlay();
  const panel = document.createElement("div");
  panel.className = "panel";
  panel.innerHTML = `
    <h1>BLOODBATH</h1>
    <p class="sub">a mosquito simulator</p>
    <p class="stats">Night ${colony.night} · Generation ${colony.generation} · Population ${colony.population} · ${colony.sp} Skill Points</p>
  `;
  const begin = colony.brood ? "Choose an Offspring" : colony.roster[0]?.rest ? "Return to the Bedroom" : "Begin as an egg";
  panel.appendChild(button(begin, actions.onBegin, "primary"));
  panel.appendChild(button("Skills", actions.onSkills));
  panel.appendChild(button("How to play", actions.onHow));
  panel.appendChild(button("Forget this bloodline", actions.onReset, "danger"));
  el.appendChild(panel);
}

export function showHow(onClose: () => void): void {
  const el = overlay();
  const panel = document.createElement("div");
  panel.className = "panel";
  panel.innerHTML = `
    <h2>How to play</h2>
    <p><b>Egg:</b> click when the shell thins. As a larva, swim with <b>A / D</b>, dive with <b>S</b> to collect glowing food and rise with <b>W</b> for air. Avoid red predators. Eating helps you heal and molt.</p>
    <p><b>Pupa:</b> you float and no longer feed. Dive when the surface stirs, then rise to emerge. Press <b>Space</b> when your wings are ready.</p>
    <p><b>The Night:</b> steer with the mouse, fly with <b>W</b>, strafe with <b>A / D</b>, brake with <b>S</b>. <b>Space</b> rises or takes off; <b>C</b> descends. You slow near surfaces unless you hold <b>Shift</b> to boost.</p>
    <p>Follow <b>CO2</b> trails to a Host. <b>Heat</b> outlines warm surfaces, including decoys. Watch the dust to avoid the fan. Click to use the marked surface.</p>
    <p><b>Feeding Run:</b> land on a Host and hold to feed. Staying close raises Suspicion. When the Host moves to Swat, press <b>Space</b> and fly away. Perch at a distance to let Suspicion fall.</p>
    <p>Each extra 0.5 ml adds an Offspring choice, up to six. Follow ripples to an Egg Spot and click to lay. Its quality limits rarity; its water is where the next Offspring grows. No eggs by dawn means no Brood. Surviving adults return to their perch.</p>
    <p><b>Courtship:</b> sip Nectar, find the glowing female and mirror her flight. Success pays Skill Points and costs one Population.</p>
    <p><b>\`</b> opens the developer instruments.</p>
  `;
  panel.appendChild(button("Back", onClose));
  el.appendChild(panel);
}

export function showSkills(colony: Colony, onBuy: (id: SkillId) => void, onClose: () => void): void {
  const el = overlay();
  const panel = document.createElement("div");
  panel.className = "panel";
  panel.innerHTML = `<h2>Species Skills</h2><p class="stats">${colony.sp} Skill Points · survive Dynasty Collapse</p>`;
  for (const def of Object.values(SKILL_CATALOG)) {
    const row = document.createElement("div");
    row.className = "skill-row";
    const owned = colony.skills.has(def.id);
    row.innerHTML = `<div><b>${def.name}</b><span class="desc">${def.description}</span></div>`;
    const afford = colony.sp >= def.cost && !owned;
    row.appendChild(button(owned ? "known" : `${def.cost} Skill Points`, () => onBuy(def.id), afford ? "primary" : "ghost"));
    if (owned) row.querySelector("button")!.disabled = true;
    panel.appendChild(row);
  }
  panel.appendChild(button("Back", onClose));
  el.appendChild(panel);
}

export function showBrood(brood: OffspringCard[], nightNumber: number, onPick: (card: OffspringCard) => void): void {
  const el = overlay();
  const panel = document.createElement("div");
  panel.className = "panel";
  const spot = HABITATS[brood[0]!.habitat];
  panel.innerHTML = `<h2>The Brood</h2><p class="stats">Choose one Offspring for Night ${nightNumber + 1} · +1 Population</p>
    <p>Hatch in the ${spot.name.toLowerCase()}<br>${spot.description}</p>
    ${nightNumber === 1 ? "<p>♀ Feeding Run · grow the Population<br>♂ Courtship · earn Skill Points at the cost of one Population</p>" : ""}`;
  const row = document.createElement("div");
  row.className = "cards";
  brood.forEach((card, i) => {
    const cardEl = document.createElement("button");
    cardEl.className = `card ${card.rarity}`;
    cardEl.style.animationDelay = `${i * 0.12}s`;
    cardEl.innerHTML = `
      <span class="sex">${card.sex === "female" ? "♀" : "♂"}</span>
      <span class="cname">${card.name}</span>
      <span class="rarity">${RARITY_LABEL[card.rarity]}</span>
      <span class="trait">${card.trait ? TRAITS[card.trait].name : "—"}${
        card.trait ? `<small>${TRAITS[card.trait].description}</small>` : ""
      }</span>
    `;
    cardEl.addEventListener("click", () => onPick(card));
    row.appendChild(cardEl);
  });
  panel.appendChild(row);
  el.appendChild(panel);
}

export function showNightEnd(result: NightResult, colony: Colony, characterName: string, onContinue: () => void): void {
  const el = overlay();
  const panel = document.createElement("div");
  panel.className = "panel";
  let title = "";
  let body = "";
  switch (result.kind) {
    case "survived":
      title = "Dawn breaks";
      body = `${characterName} sees the morning.`;
      break;
    case "swatted":
      title = "Swatted.";
      body = result.collapsed ? "The dynasty falls. The species endures." : "The colony carries on.";
      break;
    case "starved":
      title = "Spent.";
      body = result.collapsed ? "The dynasty falls. The species endures." : "The colony carries on.";
      break;
    case "mated":
      title = "A dance, then dust";
      body = `${characterName} pays the colony ${result.sp} Skill Points with his life.`;
      break;
    case "lostInWater":
      title = "Lost beneath the surface";
      body = result.collapsed ? "Dynasty Collapse. A new egg awaits in the drinking glass." : "The colony carries on. Return to the surface for air and dive when the water stirs.";
      break;
    case "rested":
      title = "Dawn breaks";
      body = `${characterName} returns to rest. No Brood this Night.`;
      break;
  }
  panel.innerHTML = `
    <h2>${title}</h2>
    <p class="stats">Night ${colony.night} · Generation ${colony.generation} · Population ${colony.population} · ${colony.sp} Skill Points</p>
    <p>${body}</p>
  `;
  panel.appendChild(button("Continue", onContinue, "primary"));
  el.appendChild(panel);
}
