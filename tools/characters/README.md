# Character builder and studio

Builds realistic, rigged, clothed characters as `.glb` files from a small JSON spec, and a studio page that any agent can drive.

## Build a character

```
python tools/characters/build.py tools/characters/specs/sonakshi.json out.glb
```

Needs Python with numpy, scipy, opencv, mediapipe and bpy (Blender as a module, used for the shirt drape), plus the MakeHuman base mesh and targets (CC0).

| Setting (environment) | What it does |
|---|---|
| `CHAR_SHEETS` | Folder holding the reference sheets named in the spec. Sheets are not committed. |
| `CHAR_MOCAP` | Folder of CMU motion-capture `.bvh` files. When set, the clips listed in `clips.json` are retargeted into the file. |
| `CHAR_LOD=game` | Lighter mesh for the game: coarser head, cloth and hair. |
| `CHAR_TEX=2048` | Largest texture size. |

To fit a face to a new sheet: `python fit_likeness.py spec.json sheet.jpg views.json`.

## What is in the file

- Skeleton with VRM humanoid bone names, plus hair bones `hairL/R/B1-4`. Metres, y up, the character faces +z.
- 28 face shapes with ARKit-style names (`mouthSmileLeft`, `eyeBlinkLeft`, `jawOpen`, …).
- Clips, all in place: `idle`, `walk`, `run` (looping), `sit`, `talk`, `laugh`, `wave`, `dance`.
- Every character is an adult and is clothed. Skin covered by clothing is removed from the mesh.

## Studio

`node tools/build-studio.mjs` writes `studio.html`. Open it, drop a `.glb` on it, or pass `?model=path.glb`.

Agents drive it with JSON commands:

```js
await studio.run({ do: 'load', url: 'sonakshi.glb' })
await studio.run([{ do: 'play', clip: 'dance' }, { do: 'face', name: 'smile' }, { do: 'camera', shot: 'three quarter' }])
const { image } = await studio.run({ do: 'snapshot', width: 1024, height: 1024 })   // data URL
const { frames } = await studio.run({ do: 'frames', clip: 'walk', count: 24, fps: 12 }) // for a video
```

`studio.run({do:'help'})` lists every command; `{do:'list'}` lists the clips, poses, faces, bones and parts of the loaded character. Every result has `ok`, and an error names the valid choices. From another window or an iframe parent, send `postMessage({ studio: {…command…}, id: 1 })` and listen for `{ studio: 'result', id, result }`. With a headless browser (Playwright, Puppeteer), wait for `window.studioReady`, then call `studio.run` in the page. `{do:'step', dt}` advances time by hand so renders are repeatable.

Poses and shots live in `src/studio/library.js`. A pose is either bone angles or one moment of a motion-capture clip.

## Street walkers

`CHAR_LOD=walker` builds a light version for street extras: no face morphs, corneas, lashes or teeth, fewer hair cards, and every surface simplified to fit `CHAR_TRIS` (default 18000). Specs `walker_a`, `walker_b` and `walker_c` carry only the idle, walk and run clips, which keeps each file near 3 MB with 1K textures.

    CHAR_LOD=walker CHAR_TEX=1024 CHAR_MOCAP=/path/to/bvh python build.py specs/walker_a.json walker_a.glb

Needs `pyfqmr` for the simplifier.

Far versions for use beyond about 15 m: add `CHAR_TRIS=7000 CHAR_TEX=512`. Collars, cuffs, straps and the mouth are left out and the hair becomes a few wide cards (7.5k to 9k triangles, about 2 MB).

## Game file size

Build leads for the game with `CHAR_LOD=game CHAR_TEX=1024 CHAR_TEX_HEAD=2048`: the face keeps a 2048 texture, everything else is capped at 1024, textures are stored as WebP, skin weights and vertex colours as bytes and clip rotations as 16-bit values. A lead comes out at about 5 MB.
