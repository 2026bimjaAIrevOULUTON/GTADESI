// Where the game's own pieces sit on the real Sector 76 map. Metres, x east, z south.
// The home tower is block 10 on the plan (confirmed). The map draws that block as one long outline, so which
// part of it holds the walk-in tower is still a choice: the west end, by Gate 3. Change the numbers here and
// the tower, the start point and the parked car all move with them.
// Gate numbers and shop points come with the map data (tools/world/sector76.py).
export const SITE = {
  // Walk-in home tower: centre of its 30 m x 18 m footprint, and the way its front door and balconies face
  // (0 = south, toward the main road and the market across it). It replaces the west end of block 10 on the plan.
  tower: { x: -184.5, z: -48.9, heading: 0.0766 },
};

// Invented shop boards for the kinds of shop the map lists. [main line, second line, background, text]
export const BOARDS = {
  'medical store': ['दवाई घर', 'DAWAI GHAR CHEMIST', '#0a6b3b', '#ffffff'],
  sweets: ['गुप्ता स्वीट्स', 'GUPTA MITHAI', '#b3122b', '#fff2c4'],
  salon: ['SHEESHA SALON', 'Hair · Beauty', '#8b2f6b', '#ffe9f5'],
  restaurant: ['ढाबा नं. 9', 'DHABA NO. 9', '#0f4b45', '#ffe08a'],
  'bank machine': ['PAISA ATM', '24 hours', '#17324d', '#d7f0ff'],
  grocery: ['किराना स्टोर', 'DAILY KIRANA', '#d9480f', '#fff8e6'],
  dentist: ['MUSKAAN DENTAL', 'Dr. Smile Clinic', '#ffffff', '#0b3d91'],
  clinic: ['SEHAT CLINIC', 'Doctor · Lab tests', '#eaf6f0', '#0a6b3b'],
  gym: ['SHAKTI GYM', 'Open 5 AM', '#2a2a0a', '#e8ff3d'],
  'ice cream': ['THANDA SCOOPS', 'Kulfi · Shakes', '#ff8ad8', '#2b0f4a'],
  temple: ['श्री मंदिर', 'SOCIETY TEMPLE', '#f2b705', '#7a1f12'],
  'plant nursery': ['HARIYALI NURSERY', 'Plants · Pots', '#0c5c2f', '#f8ffb0'],
};
