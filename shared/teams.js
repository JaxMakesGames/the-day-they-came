// The four teams: names, colours and where each base is. Everything else reads from here.
export const TEAMS = ['gorillas', 'baboons', 'sprigs', 'apes'];
export const PER_TEAM = 25; // 100 fighters in total
// f = the direction from the base towards the middle of the map
export const TEAM = {
  gorillas: { name: 'GORILLAS', one: 'GORILLA', color: 0x3fae5a, css: '#2f8a46', at: [-185, -190], f: [0, 1], side: 'SOUTH',
    fur: 0x33302e, skin: 0x6b5d54, paint: [0x4d6a33, 0x3a5226] },
  baboons: { name: 'BABOONS', one: 'BABOON', color: 0xc8402f, css: '#b33a2c', at: [-185, 190], f: [0, -1], side: 'NORTH',
    fur: 0xe6e2d8, skin: 0x8a6f68, paint: [0xe4e2da, 0xb9b8b0] },
  sprigs: { name: 'SPRIGS', one: 'SPRIG', color: 0x3f8cff, css: '#2466c8', at: [-370, 0], f: [1, 0], side: 'WEST',
    fur: 0x3f7fd6, skin: 0xf2c53d, paint: [0x3f6fc4, 0xf2c53d] },
  apes: { name: 'APES', one: 'APE', color: 0xf0941e, css: '#b86a0c', at: [6, 0], f: [-1, 0], side: 'EAST',
    fur: 0x77716a, skin: 0xc9a27a, paint: [0x6f6a62, 0xe08a1c] }
};
// a point in a base: a = metres towards the middle of the map, b = metres to the right
export function local(team, a, b) {
  const { at: [x, z], f: [fx, fz] } = TEAM[team];
  return { x: x + fx * a - fz * b, z: z + fz * a + fx * b };
}
