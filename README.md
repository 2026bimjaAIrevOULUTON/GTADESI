# Raat Shift (working title)

An original open-world city game that runs in a web browser. This is the playable prototype: the real layout of Sector 76, Noida, with the rest of NCR loading in around it as you travel, to walk and drive around offline with a keyboard or a PlayStation controller.

The name, story, characters and look are placeholders. They all live in `src/theme.js`, ready to be replaced.

## Play

1. Download this repository as a ZIP and unzip it. Keep `index.html` and the `world`, `textures`, `props` and `characters` folders together: the map lives in `world/data`, photo textures in `textures`, and character models in `characters`.
2. Double-click `index.html`.

That is all. There is nothing to install and no internet connection is needed. Use a current version of Chrome or Edge for the best controller support. Firefox and Safari also work.

### PlayStation controller

Pair the DualSense or DualShock 4 with your computer the usual way (Bluetooth or USB cable), then press any button on it once the game is open. The game shows "Controller connected" and the controller buzzes. Browsers only reveal a controller after a button press, so nothing happens until you press one.

| | PlayStation controller | Keyboard and mouse |
|---|---|---|
| Move, steer | Left stick | W A S D |
| Look around | Right stick | Mouse |
| Run | Hold ✕ | Shift |
| Jump | □ | Space |
| Open or close a door, use the lift, get in or out of a car | △ | E |
| Accelerate, brake and reverse | R2, L2 | W, S |
| Handbrake | ✕ | Space |
| Horn | ○ | H |
| Radio | R1 | R |
| Talk, then choose a reply | △, then D-pad and ✕ | E, then W S and Enter, or 1 to 4 |
| Look behind | Press right stick | B |
| Switch between first and third person | L1 | V |
| Camera distance | Create | C |
| Skip time ahead | D-pad up | T |
| Change the look | D-pad right | L |
| City from above | D-pad down | M |
| Pause | Options | Esc |

## What is in the prototype

- You start at home: on the balcony of a 7th floor flat in Tower E, with a furnished flat behind you, a corridor, a working lift, a full staircase and a ground floor lobby. The tower stands in a gated society with a garden and parking.
- The real map of Sector 76: the Silicon City society with its blocks, walls, numbered gates, gardens and inner roads, the markets beside and opposite it, the main roads and the metro line. Delhi, Noida and Gurgaon load in 500 m pieces as you move. Building shapes, roads and gates are real; heights, facades and trees are estimated. Shop names are invented.
- Walking, running and jumping in third person.
- Five vehicles to drive: hatchback, sedan, SUV, auto and city bus, with handbrake slides, collisions and controller vibration.
- Traffic that keeps left on the real roads, gives way at junctions, queues and honks, plus people walking the road edges and footpaths, and parked cars to take.
- A full day and night cycle with shadows, lit windows and signs, street lamps, headlights, haze and three picture looks.
- A story mission, "Laal Bahi" (The Red Ledger). Meet Raghu at the chai stall outside Gate 3, find out which flowers Mallika likes, win her over with honest and funny answers, then use her key to take the ledger from Club Jhilmil past its guards. Wrong flowers and cringe lines get you thrown out to try again. Two endings. Switch it off or replay it from the pause menu.
- A dated night, "Jhilmil Ki Christmas". It opens by itself on 25 December and from the menu on any other day. Wear the Santa suit, get the party permit signed, bring down the snow in time with the music, find the one parcel that is not a present, and give a minute of silence as a gift. It leaves two keepsakes in the flat and changes nothing else in the story.
- A delivery run to give you something to do: follow the beam, pick up the parcel, deliver it, get paid.
- A live sky: the sun and moon stand where they really are over Noida today, airliners follow the approach to Delhi airport, satellites cross at night, and haze, fog and rain change the light. Real weather is used when it is available; see "Live world".
- "Upar Se", the city from above: the whole region on one screen with traffic levels, aircraft, the metro, the weather and a chart of the sky.
- Sound made in the browser: engine, tyres, horns, footsteps, city hum and two radio stations of original generated music.
- Settings and progress saved in the browser.

The walk-in tower is block 10 on the plan, at its west end by Gate 3: its exact spot is in `src/world/site.js`. The open map has no gate numbers, so those are inferred and not yet confirmed: they are in `tools/world/sector76.py`.

The people in the mission are clothed stand-ins until the modelled characters arrive.

Not in yet: accounts, online and local co-op, more missions, traffic signals. Those come next.

Map data © OpenStreetMap contributors, Overture Maps Foundation (ODbL 1.0). See `world/ATTRIBUTION.md`.

## Live world

| | Real | Simulated |
|---|---|---|
| Sun, moon, day length | Always, worked out from today's date. No internet needed | |
| Weather and haze | Latest Delhi airport report, 27 km away, when online | A day that suits the season |
| Satellites | Real orbits when online | Invented ones |
| Aircraft | | Always, landing into the wind on Delhi's real approach line |
| Traffic | | Always, from the hour and the day of the week |

Settings has switches for the weather, for real weather on or off, and for a clock that follows real Noida time. With "Real weather from the internet" off, the game makes no internet requests.

Approved story beats use the same road: `story/beats.json` on `main` is copied to `live-data` by the job, and `live.beats` hands it to the game, which reads it through `beatsFor()`. A beat can set the day's weather with `live.suggest('fog')`; a scene's `live.force()` and the player's own setting both win over it. A scene that sets its own hour calls `live.holdClock(true)` and `live.holdClock(false)` when it ends, so the player's real-clock setting does not pull the hour back.

The real data comes from a scheduled job, `.github/workflows/live-feed.yml`. It fetches twice an hour and keeps two small files on the `live-data` branch, which the game reads. The schedule runs only from the `main` branch, and GitHub pauses it after 60 days without a commit; the Actions tab has a button to start it again. The address is `liveFeed` in `src/theme.js`. The player's browser contacts GitHub only, never the data services.

## For developers

```
npm install
npm run build        # bundles src/ into the single index.html
npm run dev          # http://localhost:5173, rebuilds on reload
npm test             # unit tests for the map, roads, tower and collisions
npm run test:browser # plays the built game in headless Chromium
npm run test:mission # plays the story mission to both endings
npm run test:christmas # plays the Christmas night to the end
```

`index.html` is a build product that is committed on purpose, so the ZIP download works by double-click. Edit files in `src/`, then run `npm run build` and commit both.

| Path | What it is |
|---|---|
| `src/theme.js` | Title, names, signs, colours, cast. Restyle the game here. |
| `world/` | The NCR map: tile data, the streaming loader and its light renderer. See `world/README.md`. |
| `src/world/site.js` | Where the home tower stands on the map, and the invented shop boards. |
| `src/world/roads.js` | Lane graph over the map's roads, for traffic and walkers. No graphics code. |
| `src/world/index.js` | The single object gameplay talks to (`groundAt`, `collide`, `raycast`, `placeName`): the real map plus the walk-in tower. |
| `src/world/tower.js`, `towerview.js` | The walk-in tower: floors, stairs, lift, flat and furniture as plain boxes, then the code that draws them. Position and heading are parameters, so it can be placed on a real footprint. |
| `src/world/boards.js`, `textures.js`, `sky.js` | Shop boards, the tower's textures and the sky. Geometry is kept very light and merged; detail comes from textures painted at start-up. |
| `src/missions/laalbahi.story.js` | Every line, choice, flower and price in the mission, as plain data. Edit the dialogue here. |
| `src/missions/` | The mission's steps, guards, conversation runner and the places it adds. |
| `src/entities/cast.js` | The speaking cast. Swap a stand-in for a modelled character in `createCast`. |
| `src/world/places.js` | Stalls on the street and walk-in interiors, which sit below the map. |
| `src/live/` | The live world: sun, moon and orbits (`astro.js`), weather (`weather.js`), traffic levels and aircraft (`city.js`), the feed reader, and the overhead screen. `live.force('rain')` holds one kind of weather for a scene. |
| `tools/live/` | `feed.mjs` fetches the real data. `overview.mjs` rebuilds the overhead screen's region map from `world/data`. |
| `src/entities/` | Vehicle physics and models, the player, traffic and pedestrians. |
| `src/core/` | Input (keyboard, mouse, controller), sound, collisions, final picture effects. |
| `src/ui/hud.js` | On-screen display and menus. |

Conventions: metres, y up, x east, z south. A heading `h` means forward is `(sin h, cos h)`. Traffic keeps left.

## Credits and licences

The game code is original and released under GPL-3.0 (see `LICENSE`). Third-party parts are listed in `THIRD_PARTY.md`. There are no image, model or audio files: every texture, model and sound is generated by the game's own code.
