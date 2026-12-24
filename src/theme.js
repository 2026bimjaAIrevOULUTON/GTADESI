// Everything a restyle needs to touch lives here: names, colours, signs, cast.
// The current values are placeholders until the real theme and story arrive.
export const THEME = {
  title: 'Raat Shift',
  titleNative: 'रात शिफ़्ट',
  tagline: 'Working title. One city district, one long night.',
  district: 'Sector Zero',
  currency: '₹',
  startHour: 17.5,
  minutesPerSecond: 1, // game minutes that pass per real second

  // The walk-in home tower. The flat label is deliberately not a real address.
  tower: { name: 'E', flatLabel: 'E-70X', tint: 0xd8c9ad },

  player: {
    skin: 0x9a6242, hair: 0x14100e, top: 0x9c2f22, sleeve: 0x9c2f22,
    legs: 0x1d2430, shoes: 0xe8e2d4, kurta: false, longHair: false,
  },

  // Street and landmark names. All invented.
  roadsX: ['Canal Road', 'Kaveri Marg', 'Lamp Street', 'Metro Avenue', 'Old Mill Road', 'Ring South'],
  roadsZ: ['Ring West', 'Neem Marg', 'Clocktower Road', 'Station Road', 'Peepal Lane', 'Ring East'],

  // [main line, second line, background, text]. All invented shop names.
  signs: [
    ['चाय पॉइंट', 'CHAI POINT 24x7', '#7a1f12', '#ffd36b'],
    ['NOVA MOBILES', 'Repair · Recharge', '#0b3d91', '#ffffff'],
    ['गुप्ता स्वीट्स', 'GUPTA MITHAI', '#b3122b', '#fff2c4'],
    ['RAJDEEP ELECTRICALS', 'Fans · Wiring · LED', '#f2b705', '#1a1205'],
    ['दवाई घर', 'DAWAI GHAR CHEMIST', '#0a6b3b', '#ffffff'],
    ['HOTEL MOONRISE', 'AC Rooms', '#2b0f4a', '#ff8ad8'],
    ['ढाबा नं. 9', 'DHABA NO. 9', '#0f4b45', '#ffe08a'],
    ['BHARAT TYRES', 'Puncture · Air', '#101820', '#ff5a36'],
    ['सिलाई सेंटर', 'STAR TAILORS', '#8b2f6b', '#ffe9f5'],
    ['PIXEL CYBER CAFE', 'Print · Games', '#04222e', '#3df0ff'],
    ['किराना स्टोर', 'DAILY KIRANA', '#d9480f', '#fff8e6'],
    ['ROYAL OPTICIANS', 'Frames from 499', '#17324d', '#d7f0ff'],
    ['मोमो जंक्शन', 'MOMO JUNCTION', '#1b1b1b', '#ff4d4d'],
    ['SHAKTI GYM', 'Open 5 AM', '#2a2a0a', '#e8ff3d'],
    ['पान भंडार', 'PAAN BHANDAR', '#0c5c2f', '#f8ffb0'],
    ['METRO PROPERTIES', 'Flats · Shops · Plots', '#ffffff', '#b3122b'],
  ],
  billboards: [
    ['OONCHI UDAAN', 'New towers. Same traffic.', '#ff7a18', '#2b0a3d', '#fff3d6'],
    ['THANDA MANGO', 'पियो और जियो', '#ffcf24', '#e2571e', '#3b1200'],
    ['BIJLI 5G', 'Fast as a rumour', '#00d5c8', '#07294d', '#ffffff'],
    ['RAAT FM 99.9', 'Awake when you are', '#ff2f7e', '#1b0b3a', '#ffe7f2'],
  ],
  carPaints: [0xe9e7e1, 0xc9ccce, 0x23272c, 0x7d1a1d, 0x1d3a63, 0x6f7678, 0xb5531c, 0x31483a, 0xf0efe9],
  plaster: [0xd9c7a6, 0xc98f6b, 0xb9c4bd, 0xe0d6c4, 0xa8b7c4, 0xd4a58f, 0xcfc18f, 0xbfae9d],
};
