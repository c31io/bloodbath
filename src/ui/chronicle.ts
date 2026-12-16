import { FOUNDER_CARD, type Colony } from "../domain/colony.js";
import {
  DEADLINE, DOMINION, MUTATIONS, THRESHOLDS, milestones, objective, responses,
  type Ancestor, type Mutation,
} from "../domain/dynasty.js";
import { TRAITS, type HabitatId, type OffspringCard } from "../domain/types.js";
import { HABITATS } from "../game/life.js";

// Names, death notices and news may come from a saved bloodline.
export function text(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

export function stats(colony: Colony): string {
  const night = colony.dynasty.endless ? `${colony.night} · Endless` : `${colony.night} / ${DEADLINE}`;
  const generation = colony.dynasty.family.reduce((n, member) => Math.max(n, member.generation), 1);
  return `<p class="stats">Night ${night} · Generation ${generation} · Population ${colony.population} · ${colony.sp} Skill Points</p>`;
}

export function routes(colony: Colony): string {
  if (colony.dynasty.endless) return `<p>Keep the bloodline alive. In Endless Survival there is no fumigation deadline or Population victory.</p>`;
  return `<div class="routes">
    <p><b>Freedom</b> Prepare the colony, then fly through the window on Night ${DEADLINE}, before fumigation.</p>
    <p><b>Dominion</b> Reach ${DOMINION} Population to drive the Hosts out of the Bedroom.</p>
  </div>`;
}

export function briefing(colony: Colony): string {
  const { chapter, goal, progress, complete } = objective(colony);
  const { news } = colony.dynasty;
  return `<div class="briefing">
    <b>${text(chapter)}</b><span>${complete ? "Complete · " : ""}${text(progress)}</span>
    <p>${text(goal)}</p>
  </div>${news.length ? `<p class="bulletin">${text(news[0]!)}</p>` : ""}`;
}

export function records(colony: Colony): string {
  const d = colony.dynasty;
  let longest: Ancestor | undefined;
  for (const member of d.family) {
    if (!longest || member.nights > longest.nights) longest = member;
  }
  const champion = longest && longest.nights > 0
    ? `${text(longest.name)} · Gen ${longest.generation} · ${longest.nights} ${longest.nights === 1 ? "Night" : "Nights"}`
    : "No Nights survived yet";
  return `<div class="records">
    <span><b>${d.peak}</b>Peak Population</span><span><b>${d.blood.toFixed(2)} ml</b>Blood</span>
    <span><b>${d.feedingRuns}</b>Feeding Runs</span><span><b>${d.courtships}</b>Courtships</span>
  </div><p class="champion"><b>Longest-lived</b> · ${champion}</p>`;
}

function chapters(colony: Colony): string {
  const { endless, ending } = colony.dynasty;
  const active = objective(colony).chapter;
  const timeline = endless ? "" : `<ol class="timeline">${milestones(colony).map(m => `
    <li${!ending && active === m.chapter ? ' aria-current="step"' : ""}>
      <span>${text(m.range)}</span><div><b>${text(m.chapter)}</b><br>${text(m.goal)}</div>
      <strong>${m.complete ? "Complete<br>" : ""}${text(m.progress)}</strong>
    </li>`).join("")}</ol>
    <p>You can catch up after a chapter ends. For Freedom, keep three Egg Spots occupied and a winged mosquito alive to guide the swarm.</p>
    <p>Fly high in the fan above the room’s center for ${THRESHOLDS.wings} seconds in total. Choose the first winged female in your next Brood. Click near the right window pane on two different Nights from Night 24, then click there to escape on Night ${DEADLINE}.</p>`;
  return `<h2>Chapters</h2>${stats(colony)}${routes(colony)}${timeline}`;
}

function bedroom(colony: Colony): string {
  const { occupied, reserve, news } = colony.dynasty;
  const spots = (Object.keys(occupied) as HabitatId[]).map(id => `${HABITATS[id].name} · Night ${occupied[id]}`);
  const changes = responses(colony);
  return `<h2>The Bedroom</h2>${stats(colony)}
    <section>
      <p><b>Occupied</b> · ${spots.join(" / ") || "No Egg Spots yet"}</p>
      <p><b>The Last Egg</b> · ${reserve ? `${text(reserve.name)} is sheltered in the vase.` : "Lay a Brood with at least two choices in the forgotten vase to shelter a spare egg."}</p>
      ${changes.length ? `<ul>${changes.map(change => `<li>${text(change)}</li>`).join("")}</ul>` : ""}
      <p>Repeat human bites bring a blanket. A growing swarm brings the fan, then a net. Repeated use puts the glass at risk. Three Egg Spots or Night 13 bring repellent.</p>
    </section>
    ${news.length ? `<section><h3>Night reports</h3><ul>${news.map(entry => `<li>${text(entry)}</li>`).join("")}</ul></section>` : ""}`;
}

export function traits(member: OffspringCard | Ancestor, mother?: Ancestor): string {
  const { trait, mutations } = member;
  function entry(def: { name: string; description: string }, inherited: boolean): string {
    return `<span class="trait">${def.name}${inherited ? " · inherited" : ""}<small>${def.description}</small></span>`;
  }
  const natural = trait ? entry(TRAITS[trait], trait === mother?.trait) : "";
  const acquired = mutations?.map(id => entry(MUTATIONS[id], !!mother?.mutations.includes(id))).join("") ?? "";
  return natural + acquired || `<span class="trait">No special traits</span>`;
}

function family(colony: Colony): string {
  const line = colony.dynasty.family;
  const indices = new Map(line.map((member, i) => [member.id, i]));
  const entries = line.map((member, i) => {
    const motherIndex = member.motherId ? indices.get(member.motherId) : undefined;
    const mother = motherIndex === undefined ? undefined : line[motherIndex];
    const parent = mother
      ? `Mother: <button class="mother" data-mother="${motherIndex}">${text(mother.name)} · Gen ${mother.generation}</button>`
      : member.id === FOUNDER_CARD.id ? "Foundress" : "Mother not recorded";
    const fate = member.death ? `<em>${text(member.death)} · Night ${member.died}</em>` : "Living";
    return `<li tabindex="-1" id="ancestor-${i}">
      <div><b>${text(member.name)} ${member.sex === "female" ? "♀" : "♂"}</b> · Gen ${member.generation} · ${parent}</div>
      <div>Born Night ${member.born} · ${HABITATS[member.habitat].name} · ${member.nights} ${member.nights === 1 ? "Night" : "Nights"} · ${member.blood.toFixed(2)} ml · ${fate}</div>
      ${traits(member, mother)}
    </li>`;
  });
  return `<h2>Family history</h2>${stats(colony)}${records(colony)}
    <ol class="family">${entries.reverse().join("")}</ol>`;
}

function inheritance(colony: Colony): string {
  const { heritage, family } = colony.dynasty;
  const living = new Set<Mutation>();
  for (const member of family) {
    if (!member.death) for (const id of member.mutations) living.add(id);
  }
  return `<h2>Inheritance</h2>
    <p>What you do shapes future Broods. Check the cards before choosing: inherited traits match the mother. Species Skills stay with you even if the dynasty falls.</p>
    <ul class="genes">${(Object.keys(MUTATIONS) as Mutation[]).map(id => {
      const mutation = MUTATIONS[id];
      const value = heritage[id];
      const target = THRESHOLDS[id];
      const status = living.has(id) ? "Living carrier" : value >= target ? "Threshold met" : "";
      return `<li><div><b>${mutation.name}</b> ${status ? `· ${status}` : ""}<br>${mutation.description}<small>${mutation.source}</small></div>
        <strong>${Math.floor(value * 10) / 10} / ${target}</strong></li>`;
    }).join("")}</ul>
    <h3>Traits</h3><ul class="trait-list">${Object.values(TRAITS).map(t => `<li><b>${t.name}</b> · ${t.description}</li>`).join("")}</ul>`;
}

const pages = { Chapters: chapters, Bedroom: bedroom, Family: family, Inheritance: inheritance };
type Page = keyof typeof pages;

// Keep the underlying Brood and its keyboard focus intact while reading the chronicle.
export function journal(colony: Colony): HTMLElement {
  const nav = document.createElement("nav");
  nav.className = "journal-links";
  nav.setAttribute("aria-label", "Dynasty chronicle");
  for (const page of Object.keys(pages) as Page[]) {
    const link = document.createElement("button");
    link.className = "btn";
    link.textContent = page;
    link.onclick = () => openJournal(colony, page);
    nav.append(link);
  }
  return nav;
}

function openJournal(colony: Colony, page: Page): void {
  const dialog = document.createElement("dialog");
  dialog.className = "panel journal";
  dialog.setAttribute("aria-label", page);
  dialog.innerHTML = `<form method="dialog"><button class="btn">Back</button></form>${pages[page](colony)}`;
  dialog.addEventListener("click", event => {
    if (!(event.target instanceof HTMLButtonElement)) return;
    const index = event.target.dataset.mother;
    if (index !== undefined) dialog.querySelector<HTMLElement>(`#ancestor-${index}`)!.focus();
  });
  dialog.addEventListener("close", () => dialog.remove());
  document.querySelector("#overlay")!.append(dialog);
  dialog.showModal();
}
