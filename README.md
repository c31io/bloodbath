# Bloodbath

Start as an egg in a drinking glass. Grow underwater, emerge at dusk and fly through the Bedroom using Vision, Heat and CO2. Each new Offspring hatches where its mother laid her eggs.

**Play:** https://c31io.github.io/bloodbath/

## How it plays

**Before first flight:** click when the shell thins. As a larva, swim with `A` / `D`, dive with `S` and rise with `W`. Collect glowing food to grow through four instars and recover from injuries. Return to the surface to breathe. Avoid red predators and dive beneath disturbances. As a pupa you stop feeding and float back up when you release `S`. After emergence, press `Space` for your first flight. Days pass in seconds; the Night starts only when you take off.

The drinking glass has scarce food, the plant saucer has a competing larva, the cat’s water bowl is often disturbed, the drain has strong currents and the forgotten vase is sheltered and rich in food. The **Rapid Development** Skill halves growth time and the food needed to mature, but you emerge smaller with 15% less Energy.

- **Vision is bloom and fog.** The bedroom reads as silhouettes under lamplight and moonlight.
- **Heat is near-field.** Bodies glow warm up close; lamps and a radiator lie to you.
- **CO₂ is far-field.** A breathing human exhales plumes that drift downwind of the fan — follow them to the sleeper.
- **Mosquito Time** — the world slows to 40% while you fly full speed (dial in the instruments panel).

Feed on the human (4 ml of blood) or the cat (1.2 ml). Lay eggs before dawn to draw a Brood. If no eggs were laid, there is no Brood. Returning adults wake on a perch instead of hatching again.

Follow flowing CO2 to a Host. Heat outlines warm surfaces, including decoys. Watch the dust for the fan’s wind. You slow near surfaces unless boosting. A ring shows where clicking will land you. A closer Nectar plant or Egg Spot takes priority over a Host; both take priority over furniture.

During a Feeding Run, hold to feed in short bursts. Staying close raises Suspicion even after you stop feeding. When the Host moves to Swat, press `Space` and fly clear. Perch farther away to let Suspicion drop. Every 0.5 ml adds another Offspring choice up to six. Look for ripples at an Egg Spot; the prompt shows the rarity ceiling before you commit.

Choose a male Offspring for Courtship. Sip Nectar and mirror a female’s flight to earn Skill Points at the cost of one Population.

## The dynasty

Fumigation comes at dawn on **Night 30**. Win **Freedom** by leading the colony through the open window to the lily pond. The seven chapters are a guide, not elimination dates. You can prepare early or catch up before the last Night.

| Nights | Goal |
|---|---|
| 1–3 · The Foundress | Feed and lay the first Brood. |
| 4–7 · The Bloodline | Reach five Population. |
| 8–12 · Infestation | Keep three Egg Spots occupied. The glass gets emptied after repeated use or around Night 13. |
| 13–17 · The Reckoning | Survive a Night with repellent. Fly above the green cloud. |
| 18–23 · Adaptation | Fly in the fan for two cumulative seconds without braking. Choose an Offspring with Storm wings and keep a carrier alive. |
| 24–29 · The Exodus | Click near the right window pane on two different Nights to rally the colony. |
| 30 · Freedom | With preparations complete, click by the open pane before dawn. You can still hold the second rally here. |

Or win **Dominion** by reaching 18 Population before fumigation. Either win unlocks endless survival. A Brood of two or more in the forgotten vase hides a spare egg. If the colony is lost, **The Last Egg** can continue the family; otherwise **Dynasty Collapse** starts a new dynasty. Skills and Skill Points persist.

Feeding twice on the human brings a blanket. Seek the exposed face. The fan starts at three Population; at eight, enter the mosquito net through the gold gap above the headboard. Watch for other mosquitoes feeding, courting and drawing Swats. The family history records their losses as well as yours.

Your behavior affects the next Brood. Dodge committed Swats for stronger takeoffs, feed on the cat for better grip, or emerge from the drain to improve larval endurance. Exposure to repellent can breed resistance. Courtship improves inheritance. Storm wings resist wind but raise Suspicion faster. Carrying 2 ml can produce Deep reserves: carry 3.5 ml for up to eight choices, with slower takeoff above 2.5 ml.

## Adult controls

| Input | Action |
|---|---|
| Mouse | Steer (click the canvas to lock pointer) |
| `W` | Fly forward |
| `A` / `D` | Strafe left / right |
| `S` | Brake and hover |
| `Shift` | Boost |
| `Space` | Ascend / take off |
| `C` | Descend |
| Left mouse | Land / sip Nectar / lay eggs / rally or escape (hold on a Host to feed) |
| `R` | Rest until dawn on furniture after 12 seconds of adult play, except during a Swat or on Night 30 |
| `` ` `` | Dev instruments (sense channels, collision wireframe, time dial, inspector) |

Press `Esc` to release the pointer, then enable **collision wireframe** in Dev instruments to see the inflated flight boundaries. Uncheck **vision + world** to isolate the wireframe.

## Development

```sh
npm install
npm run dev      # vite dev server
npm test         # vitest
npm run build    # typecheck + production build
npm run colliders # rebuild Bedroom collision after changing GLBs or their rotations (requires Bun)
```

Every model in `BEDROOM` gets low-poly collision fitted to its posed geometry. Commit the regenerated `src/game/hulls.json` with asset changes. Moving or resizing a model needs no rebuild. Flight allows 2.5 cm of clearance; landing holds 6 cm from the surface.

Stack: TypeScript, [Three.js](https://threejs.org/), a small custom ECS (see [docs/adr/0001-threejs-typescript-custom-ecs.md](docs/adr/0001-threejs-typescript-custom-ecs.md)), zero backend. Domain glossary in [CONTEXT.md](CONTEXT.md).

3D models: [Quaternius](https://quaternius.com) (CC0), via [Poly Pizza](https://poly.pizza/u/Quaternius).
