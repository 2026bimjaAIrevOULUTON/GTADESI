# Map data credits

The world files in `world/data/` are a derived database made from:

- **OpenStreetMap**, via **Overture Maps Foundation** release 2026-12-16.0 (buildings, roads, water, land use), including Google Open Buildings, Microsoft ML Buildings and TomTom contributions. Licence: [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). © OpenStreetMap contributors, Overture Maps Foundation.
- **AWS Terrain Tiles** (Mapzen, SRTM and other public elevation sources) for ground height. See the [source list](https://github.com/tilezen/joerd/blob/master/docs/attribution.md).

`world/data/` stays under ODbL 1.0, separately from the game code. Anyone who ships the game must keep the credit "© OpenStreetMap contributors, Overture Maps Foundation" visible in it.

No ArcGIS, Google or other map imagery is included. All textures are drawn in code by `world/textures.js`.

Shop points (used only to count shops per building, never their names): Overture Maps Places, CDLA-Permissive-2.0.
