// Everything a restyle needs to touch lives here: names, colours, signs, cast.
// The current values are placeholders until the real theme and story arrive.
export const THEME = {
  title: 'Raat Shift',
  titleNative: 'रात शिफ़्ट',
  tagline: 'Working title. Sector 76, Noida, and one long night.',
  currency: '₹',
  startHour: 17.5,
  minutesPerSecond: 1, // game minutes that pass per real second

  // The two leads. Dialogue uses {player} and {wife}, so renaming them here renames them everywhere.
  names: { player: 'Arush', wife: 'Sukriti' },

  // The walk-in home tower. The flat label is deliberately not a real address.
  tower: { name: 'E', flatLabel: 'E-70X', tint: 0xdccfbc },

  // The overhead city screen, and where the live files come from (see README, "Live world"). An empty feed keeps the game offline.
  overhead: { title: 'Upar Se', native: 'ऊपर से' },
  liveFeed: 'https://raw.githubusercontent.com/2026bimjaAIrevOULUTON/GTADESI/live-data/',

  // Rigged models from the characters/ folder, by id (see characters/README.md). Where a file is missing,
  // the built-in figure is used. `player` is who you play, `home` waits in the flat, `street` are the walkers.
  characters: { player: 'hero', home: { id: 'sonakshi', name: 'Sukriti' }, street: ['walker_a', 'walker_b', 'walker_c', 'walker_d', 'walker_e', 'walker_f'] },

  player: {
    skin: 0x9a6242, hair: 0x14100e, top: 0x9c2f22, sleeve: 0x9c2f22,
    legs: 0x1d2430, shoes: 0xe8e2d4, kurta: false, longHair: false,
  },

  carPaints: [0xe9e7e1, 0xc9ccce, 0x23272c, 0x7d1a1d, 0x1d3a63, 0x6f7678, 0xb5531c, 0x31483a, 0xf0efe9],
};
