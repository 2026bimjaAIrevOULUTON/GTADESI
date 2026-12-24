# NCR world

Noida, Delhi and Gurgaon in 500 m tiles: real footprints, roads, water and parks, with very light geometry and the detail in textures. Works offline from a ZIP.

**Look around:** open `world/explore.html` by double-click.

## Use it in the game

```js
import { World } from "../world/loader.js";      // data, collision, roads. No engine code
import { WorldView } from "../world/view.js";    // draws it with your THREE

const world = new World({ base: "world/data/", radius: 1000 });
const view = new WorldView(THREE, world, scene);
await world.init();
// every frame
world.update(player.x, player.z);
view.update(player.x, player.z);
```

Metres, x east, y up, z south, heading h = forward (sin h, 0, cos h). 0,0 is Sector 76, Noida.
`world` has `groundAt`, `collide`, `raycast`, `nearestRoad`, `streetName`, `ready`. `view.setNight(0..1)` lights the windows.
`world.index` has `places`, `stations`, and `sector76` (gates, tower outlines, `parts` with floors per tower, `features` such as the pool and courts, shop points, society outline).

## What is real and what is estimated

- Real, from the map: positions and shapes of buildings, roads, water, parks, gates, metro line and stations.
- Estimated: most building heights and types (under 1% of buildings have one mapped), all facades, trees and most street lamps. Society walls follow the mapped boundary.
- Simplified: flyovers lie flat on the ground, tunnels and underground metro are left out.
- Sector 76: the map has no tower letters or gate numbers. The E tower is confirmed as the south-west end of the south-east block. Gate 3 is supported by its address; the other gate numbers are likely, not confirmed. See `tools/world/sector76.py`, which is the file to correct.
- Sector 76 look (cream towers with white balusters, 10 to 22 floors, red roofs, blue courts, white canopies on Street 76, blue gate boards) follows public photos, videos and listings. Which tower has how many floors, and where the clubhouse, pool, courts and play area stand, are guesses. `SOCIETY_WALL` in `textures.js` is the wall colour.
- Noida's well-known places (`tools/world/landmarks.py`): the mall in Sector 75, the nightlife mall and plaza in Sector 38A, Sector 18, the Sector 62 offices, Sector 45, the memorial park, the cricket stadium. Footprints and positions are from the map; heights, fronts and decoration are guesses. Every name on a board is invented, on purpose: the story is fiction, so no real mall, club or shop is named. `world.index` has `landmarks`, `signs` and `features` for them. Buildings get shopfronts where the map lists several shops; only the count is used.
- Story-only places (`ESTATES` in `tools/world/landmarks.py`): the Orbit farmhouse and the Chaabi villa in the farm belt south of Chhatarpur, the Side B listening bar in Saket, a penthouse tower beside Golf Course Road in Gurugram and Hotel Zamindar in Aerocity. All five are invented and stand on plots where the map has no building and no named land use; none holds a crime scene in the map itself. `world.index.estates` gives each one's gate, door and heading.
- Lanes stay open: after footprints are turned into boxes or simplified outlines, any that reach back over a road is trimmed again (about 4,650 buildings across the map).

The rules for floor height (3.2 m), road widths, land layers and lamp spacing follow BIMja's city builder; the code here is new.

## Rebuild

```
pip install -r tools/world/requirements.txt
python tools/world/fetch.py --cache .world-cache     # about 250 MB, no key needed
python tools/world/build.py --cache .world-cache --out world/data
cd world && npm ci && npm run build && npm test
```
