# Bloodbath

You are a female mosquito hunting in a dark bedroom at 3 AM. The world has no eyes for you — you navigate by what the night gives off: heat, CO₂, nectar. Feed, lay, survive.

**Play:** https://c31io.github.io/bloodbath/

## How it plays

- **Vision is bloom and fog.** The bedroom reads as silhouettes under lamplight and moonlight.
- **Heat is near-field.** Bodies glow warm up close; lamps and a radiator lie to you.
- **CO₂ is far-field.** A breathing human exhales plumes that drift downwind of the fan — follow them to the sleeper.
- **Mosquito Time** — the world slows to 40% while you fly full speed (dial in the instruments panel).

Feed on the human (4 ml of blood, watch their suspicion — get swatted at high suspicion) or the cat (1.2 ml, wary). Sip nectar to stay alive. At an Egg Spot, convert blood into a Brood draw: the more blood carried, the more cards, and the Spot's quality caps their rarity. Pick one — it becomes the mosquito you play next Night.

Follow flowing CO2 to a Host. Heat outlines warm surfaces, including decoys. Watch the dust for the fan’s wind. You slow near surfaces unless boosting. A ring shows where clicking will land you. A closer Nectar plant or Egg Spot takes priority over a Host; both take priority over furniture.

During a Feeding Run, hold to feed in short bursts. Staying close raises Suspicion even after you stop feeding. When the Host moves to Swat, press `Space` and fly clear. Perch farther away to let Suspicion drop. Every 0.5 ml adds another Offspring choice up to six. Look for ripples at an Egg Spot; the prompt shows the rarity ceiling before you commit.

Play the male instead (from the menu) for a different Night: courtship is a mirror-flight dogfight over a duet that decays if you drift.

Dynasty Collapse ends the run at Population zero — Skills bank, SP persist, generation advances.

## Controls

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
