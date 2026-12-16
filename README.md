# Bloodbath

Start as an egg in a drinking glass. Grow underwater, emerge at dusk and fly through the Bedroom using Vision, Heat and CO2. Each new Offspring hatches where its mother laid her eggs.

**Play:** https://c31io.github.io/bloodbath/

## How it plays

**Before first flight:** click when the shell thins. As a larva, swim with `A` / `D`, dive with `S` and rise with `W`. Collect glowing food to grow through four instars and recover from injuries. Return to the surface to breathe. Avoid red predators and dive beneath disturbances. As a pupa you stop feeding and float back up when you release `S`. After emergence, press `Space` for your first flight. Days pass in seconds; the Night starts only when you take off.

The drinking glass has scarce food, the plant saucer has a competing larva, the cat’s water bowl is often disturbed, the drain has strong currents and the forgotten vase is sheltered and rich in food. The **Rapid Development** Skill halves growth time and the food needed to mature.

- **Vision is bloom and fog.** The bedroom reads as silhouettes under lamplight and moonlight.
- **Heat is near-field.** Bodies glow warm up close; lamps and a radiator lie to you.
- **CO₂ is far-field.** A breathing human exhales plumes that drift downwind of the fan — follow them to the sleeper.
- **Mosquito Time** — the world slows to 40% while you fly full speed (dial in the instruments panel).

Feed on the human (4 ml of blood) or the cat (1.2 ml). Lay eggs before dawn to draw a Brood. If no eggs were laid, there is no Brood. Returning adults wake on a perch instead of hatching again.

Follow flowing CO2 to a Host. Heat outlines warm surfaces, including decoys. Watch the dust for the fan’s wind. You slow near surfaces unless boosting. A ring shows where clicking will land you. A closer Nectar plant or Egg Spot takes priority over a Host; both take priority over furniture.

During a Feeding Run, hold to feed in short bursts. Staying close raises Suspicion even after you stop feeding. When the Host moves to Swat, press `Space` and fly clear. Perch farther away to let Suspicion drop. Every 0.5 ml adds another Offspring choice up to six. Look for ripples at an Egg Spot; the prompt shows the rarity ceiling before you commit.

Choose a male Offspring for Courtship. Sip Nectar and mirror a female’s flight to earn Skill Points at the cost of one Population.

At Population zero, Dynasty Collapse begins a new generation with a fresh egg. Skills and Skill Points persist.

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
| Left mouse | Land on a surface / sip Nectar / lay at an Egg Spot (hold on a Host to feed) |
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
