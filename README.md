# Bloodbath

Start as an egg in a garden pond. Grow underwater, emerge at dusk and fly across one continuous neighborhood. Follow a walker, slip through an open window or find a gathering in the backyard. Each Offspring hatches where its mother laid her eggs.

**Play:** https://c31io.github.io/bloodbath/

## How it plays

**Before first flight:** click when the shell thins. As a larva, swim with `A` / `D`, dive with `S` and rise with `W`. Collect glowing food to grow through four instars and recover from injuries. Return to the surface to breathe. Avoid red predators and dive beneath disturbances. As a pupa you stop feeding and float back up when you release `S`. After emergence, press `Space` for your first flight. Days pass in seconds; the Night starts only when you take off.

The **Rapid Development** Skill halves growth time and the food needed to mature, but you emerge smaller with 15% less Energy.

## The first expedition

Follow the CO2 rising from the garden walker near the pond. Brake with `S`, click to land and hold to feed. A moving Host carries you along. Staying close raises Suspicion even after you release the button. When a Swat starts, press `Space` and fly clear. Carrying more blood slows your flight, but every 0.5 ml adds an Offspring choice, up to six.

Fly back toward the blue humidity droplets. Descend to the ripples and click to lay eggs before dawn. The Egg Spot limits the Brood’s rarity. A puddle appears in rain and stays wet just long enough for the next Offspring to emerge. Perching under a leaf protects you from rain and wind. Resting without laying returns the adult to the colony without a Brood.

Choose a male Offspring for Courtship. Sip Nectar, follow the wingbeats over the garden pond and mirror the female’s flight to earn Skill Points at the cost of one Population.

## Reading the neighborhood

- **Vision, Heat and CO2:** silhouettes reveal the terrain, Heat outlines nearby warm surfaces and CO2 drifts downwind from Hosts. A lamp can glow without leaving a trail.
- **Wind and humidity:** use the current on long crossings. Fly low beneath leaves for shelter and follow moisture toward water.
- **Vibration and wingbeats:** watch for approaching danger and listen for the colony. Dragonflies skim the water, bats dive from above, and webs can block fence openings. Climb above passing cars and watch the sprinkler’s sweep.
- **Emergencies:** a red pulse at the edges signals immediate danger, low air or Energy, or the last 15 seconds to lay eggs. Follow the warning. With reduced motion enabled, the edges stay steady.
- **Mosquito Time:** the world moves at 40% speed while you fly at full speed.

The Bedroom is optional. Enter through the open pane above the sill. A blanket, a fan, repellent and a mosquito net can complicate return visits. The cottage and porch have doors even when their windows close. A dog patrols the porch and guests gather on some Nights.

## A season before winter

Win **Legacy** as soon as the colony meets these goals. They can overlap, and you never need to visit the Bedroom. Winter arrives after Night 30, including its final Brood choice.

| Chapter | Goal |
|---|---|
| Emergence | Grow from egg to first flight. |
| First Blood | Feed and lay eggs. |
| Exploration | Discover three territories. |
| Expansion | Occupy permanent Egg Spots in three outdoor territories: garden pond, backyard birdbath, swimming pool, orchard barrel or construction tire. |
| Adaptation | Go outside and survive a Night of gusts or rain. |
| Dispersal | Cross the street and lay in the barrel or tire. |
| Legacy | Sustain at least five Population with the other goals complete. |

A Brood with two or more choices in the garden pond or forgotten vase shelters a spare egg. **The Last Egg** can carry the family into a new season. Otherwise the loss of the colony leads to **Dynasty Collapse**. Skills and Skill Points persist. Legacy unlocks Endless Survival, without a winter deadline.

Watch other mosquitoes feed, court and draw Swats. Family history records losses, blood and inherited traits. Flight in gusts or the fan can produce Storm wings, which resist wind but raise Suspicion faster. Dodge committed Swats for stronger takeoffs, feed on the cat or dog for better grip, emerge from the drain for greater larval endurance or survive repellent exposure for resistance. Courtship improves inheritance. Carrying 2 ml can produce Deep reserves: carry up to 3.5 ml for eight choices, with slower takeoff above 2.5 ml.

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
| Left mouse | Land / sip Nectar / lay eggs (hold on a Host to feed) |
| `R` | Rest until dawn on a safe leaf or furniture after 12 seconds of adult flight |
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
