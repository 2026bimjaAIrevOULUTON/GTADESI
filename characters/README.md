# Characters

Rigged models for the player, the cast and people on the street. Each file here is one character, packed so the game can read it when opened from disk.

Add one:

```
node tools/pack-character.mjs path/to/model.glb sonakshi 1.62 "Sonakshi"
```

Then name its id in `src/theme.js` under `characters`, and run `npm run build`. The tool also updates `index.js`, the list of what is in this folder. If a character is not there the game uses its built-in figure instead.

What the model needs:

- Binary glTF (`.glb`), textures inside, one skeleton. No Draco or KTX2 compression.
- Metres, y up, feet at the origin, facing +z.
- Animation clips in place (no forward movement baked in), named `idle`, `walk` (made for about 1.4 m/s), `run` (about 6 m/s), and optionally `air`, `sit`, `down`. A missing clip falls back to `idle`.
- Aim for 15,000 triangles and 1024 px textures for street people, 40,000 triangles and 2048 px for the main cast.
