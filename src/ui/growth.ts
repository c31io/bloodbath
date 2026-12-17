import { TERRITORIES, territoryOf } from "../domain/territory.js";
import { HABITATS, type Life } from "../game/life.js";

function instruction(life: Life, predatorNear: boolean): string {
  switch (life.phase) {
    case "egg": return life.progress < 1 ? "The shell is thinning…" : "Click to break the shell";
    case "emergence":
      if (life.progress < 0.3) return "Breaking the surface…";
      if (life.progress < 0.65) return "Unfolding legs and wings…";
      return life.progress < 1 ? "The first wingbeats…" : "Space · Take your first flight";
  }
  if (life.warning < 2.4) return life.y < 2 ? "Dive! Hold S to escape the surface wave" : "Stay below the wave";
  if (life.air < 0.33) return "Low air · Hold W to reach the surface";
  if (predatorNear) return "Swim away from the red predator!";
  if (life.phase === "pupa") return life.progress === 1 ? "Rise to the surface to emerge" : "Float to breathe · Dive with S when the water stirs";
  if (life.molt > 0) return `Molted · Instar ${life.instar} of 4`;
  if (life.eaten >= life.needed) return "Well fed · Stay safe until you transform";
  if (life.habitat === "pool") return "Collect glowing food · Dive past halfway to ride the current back";
  if (life.hurt > 0) return "Collect glowing food to recover";
  return "Swim through glowing food · Return to the surface for air";
}

/** Only the aquatic phases use these gauges. The adult Night hasn't started yet. */
export class Growth {
  private title: HTMLElement;
  private habitat: HTMLElement;
  private progress: HTMLElement;
  private food: HTMLElement;
  private vitals: HTMLElement;
  private air: HTMLElement;
  private health: HTMLElement;
  private hint: HTMLElement;
  private controls: HTMLElement;

  constructor(private root: HTMLElement) {
    root.innerHTML = `
      <div id="growth-progress"></div>
      <header><div><b id="growth-title"></b><span id="growth-place"></span></div>
        <div id="growth-vitals"><b id="growth-food"></b>
          <label>Air <span><i id="growth-air"></i></span></label>
          <label>Health <span><i id="growth-health"></i></span></label>
        </div>
      </header>
      <footer><b id="growth-hint"></b><span id="growth-keys"></span></footer>`;
    this.title = root.querySelector("#growth-title")!;
    this.habitat = root.querySelector("#growth-place")!;
    this.progress = root.querySelector("#growth-progress")!;
    this.food = root.querySelector("#growth-food")!;
    this.vitals = root.querySelector("#growth-vitals")!;
    this.air = root.querySelector("#growth-air")!;
    this.health = root.querySelector("#growth-health")!;
    this.hint = root.querySelector("#growth-hint")!;
    this.controls = root.querySelector("#growth-keys")!;
  }

  hide(): void { this.root.hidden = true; }

  update(life: Life, locked: boolean): void {
    const { phase, progress, habitat } = life;
    const day = phase === "egg" ? 1 : phase === "larva" ? 2 + Math.min(3, Math.floor(progress * 4)) : phase === "pupa" ? 6 + Math.floor(progress * 1.99) : 8;
    const label = phase === "larva" ? `Larva · Instar ${life.instar}/4` : phase;
    this.root.hidden = false;
    this.title.textContent = `Day ${day} · ${label}`;
    this.habitat.textContent = HABITATS[habitat].name + (life.accelerated ? " · Rapid Development" : "");
    this.progress.style.transform = `scaleX(${progress})`;
    this.vitals.hidden = phase === "egg" || phase === "emergence";
    this.food.textContent = phase === "larva" ? `Food ${Math.min(life.eaten, life.needed)} / ${life.needed}` : "";
    this.air.style.transform = `scaleX(${life.air})`;
    this.health.style.transform = `scaleX(${life.health})`;
    const predatorNear = !!life.predator && Math.hypot(life.predator.x - life.x, life.predator.y - life.y) < 3;
    this.hint.textContent = locked ? instruction(life, predatorNear) : "Click to continue";
    const exposed = life.warning < 2.4 && life.y < 2;
    this.root.classList.toggle("emergency", locked && !this.vitals.hidden &&
      (life.air < 0.33 || exposed || predatorNear || life.hurt > 0));
    this.controls.textContent = phase === "egg" ? HABITATS[habitat].description :
      phase === "emergence" ? `Dusk · ${TERRITORIES[territoryOf(habitat)]}` : "A / D swim  ·  W rise  ·  S dive";
  }
}
