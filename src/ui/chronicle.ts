import { FOUNDER_CARD, type Colony } from "../domain/colony.js";
import {
  DEADLINE, LEGACY_POPULATION, MUTATIONS, THRESHOLDS, legacyReady, milestones, objective, responses,
  type Ancestor, type Mutation,
} from "../domain/dynasty.js";
import { TRAITS, type HabitatId, type OffspringCard } from "../domain/types.js";
import { season, settled, TERRITORIES, territoryOf } from "../domain/territory.js";
import { EGG_SPOTS } from "../game/bedroom.js";
import { HABITATS } from "../game/life.js";

// Names, death notices and news may come from a saved bloodline.
export function text(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

export function stats(colony: Colony): string {
  const night = colony.dynasty.endless ? `${colony.night} · Endless` : `${colony.night} / ${DEADLINE}`;
  const generation = colony.dynasty.family.reduce((n, member) => Math.max(n, member.generation), 1);
  const population = colony.dynasty.ending === "collapse" ? 0 : colony.population;
  return `<p class="stats">Night ${night} · Generation ${generation} · Population ${population} · ${colony.sp} Skill Points</p>`;
}

export function routes(colony: Colony): string {
  if (colony.dynasty.endless) return `<p class="routes">There’s no winter in Endless Survival. Keep the bloodline alive for as many Nights as you can.</p>`;
  const origin = !colony.dynasty.family.length ? "A single egg stirs beneath the lily pads. " : "";
  return `<p class="routes">${origin}Before winter, raise a colony of <b>${LEGACY_POPULATION}</b> and lay eggs in <b>three outdoor territories</b>, including one across the street.</p>`;
}

export function briefing(colony: Colony): string {
  const { chapter, goal, progress, complete } = objective(colony);
  const { news, endless } = colony.dynasty;
  const last = !endless && colony.night === DEADLINE;
  const victory = !endless && colony.brood && legacyReady({ ...colony, population: colony.population + 1 });
  const next = !!colony.brood && !last && !victory;
  const dusk = next ? { ...colony, night: colony.night + 1 } : colony;
  const sky = season(dusk);
  const wind = sky.gusts ? "Gusts" : "Light breeze";
  const weather = `${wind}${sky.rain ? " · Rain & a fresh puddle" : sky.gathering ? " · Backyard gathering" : " · Garden walker"}`;
  const forecast = victory ? "Choose an Offspring to secure your Legacy."
    : last ? "Winter arrives at dawn" : `${next ? "Next dusk" : "Tonight"} · ${weather}`;
  return `<div class="briefing">
    <b>${text(chapter)}</b><span>${complete ? "Complete · " : ""}${text(progress)}</span>
    <p>${text(goal)}</p>
    <small>${forecast}</small>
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
  </div><p class="champion">${d.explored.length} territories discovered · ${settled(colony)} established outdoors<br><b>Longest-lived</b> · ${champion}</p>`;
}

function chapters(colony: Colony): string {
  const { endless, ending } = colony.dynasty;
  const active = objective(colony).chapter;
  const timeline = endless ? "" : `<ol class="timeline">${milestones(colony).map(m => `
    <li${!ending && active === m.chapter ? ' aria-current="step"' : ""}>
      <span>${text(m.range)}</span><div><b>${text(m.chapter)}</b><br>${text(m.goal)}</div>
      <strong>${m.complete ? "Complete<br>" : ""}${text(m.progress)}</strong>
    </li>`).join("")}</ol>
    <p>Chapters can overlap. Complete all seven by the end of Night ${DEADLINE} for <b>Legacy</b> and Endless Survival. Choosing from the final Brood still counts.</p>
    <p>Gusts first arrive on Night 2 and rain on Night 3. Spend time outdoors, then lay eggs or live until dawn to earn Adaptation. You can rest under a leaf.</p>
    <p>For Dispersal, take a meal back across the street. Lay in the orchard’s barrel or the tire at the construction site. Both count toward Expansion, too.</p>`;
  return `<h2>Chapters</h2>${stats(colony)}${routes(colony)}${timeline}`;
}

function habitats(colony: Colony): string {
  const { occupied, explored, reserve, news } = colony.dynasty;
  const places = explored.map(id => TERRITORIES[id]).join(" · ");
  const permanent: HabitatId[] = ["pond", "birdbath", "pool", "barrel", "tire"];
  const entries = permanent.map(id => {
    const territory = territoryOf(id);
    const site = HABITATS[id];
    const status = occupied[id] ? `Laid Night ${occupied[id]}` : explored.includes(territory) ? "Visited" : "Unexplored";
    const area = site.name === TERRITORIES[territory] ? "" : ` · ${TERRITORIES[territory]}`;
    return `<li><div><b>${site.name}</b>${area}<small>${site.description} · ${EGG_SPOTS[id].quality} potential</small></div><strong>${status}</strong></li>`;
  });
  const other = (Object.keys(occupied) as HabitatId[]).filter(id => !permanent.includes(id))
    .map(id => `${HABITATS[id].name} · Night ${occupied[id]}`);
  return `<h2>Neighborhood</h2>${stats(colony)}
    <section>
      <h3>Night ${colony.night} · Outside & in</h3>
      <ul>${responses(colony).map(change => `<li>${text(change)}</li>`).join("")}</ul>
      <h3>Habitats · ${settled(colony)} established outdoors</h3>
      <p><b>Discovered</b> · ${places || "The first flight awaits"}</p>
      <ul class="genes">${entries.join("")}</ul>
      <p>The street puddle takes eggs only on rainy Nights. It lasts long enough for the next hatch. Puddles and indoor water can grow your Population, but don’t count toward Expansion.</p>
      ${other.length ? `<p><b>Other Egg Spots</b> · ${other.join(" / ")}</p>` : ""}
      <p><b>The Last Egg</b> · ${reserve ? `${text(reserve.name)} is sheltered at ${HABITATS[reserve.habitat].name}.` : "Lay a Brood with at least two choices in the garden pond or forgotten vase to shelter a spare egg."}</p>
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

const pages = { Chapters: chapters, Habitats: habitats, Family: family, Inheritance: inheritance };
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
