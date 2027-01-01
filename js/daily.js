// Daily challenges: three a day, made only from things already in the game.
// Only today's progress is kept, on this device. No profiles or statistics.
const POOL = [
  { id: 'kills', text: 'Eliminate enemy fighters', goal: 10 },
  { id: 'sniper', text: 'Sniper rifle eliminations', goal: 3 },
  { id: 'capture', text: 'Capture an enemy flag', goal: 1 },
  { id: 'tank', text: 'Drive a tank (metres)', goal: 150 },
  { id: 'fly', text: 'Fly a jet (metres)', goal: 600 },
  { id: 'bombs', text: 'Drop jet bombs', goal: 3 },
  { id: 'shells', text: 'Fire tank Molotovs', goal: 5 },
  { id: 'throws', text: 'Throw grenades or Molotovs', goal: 5 },
  { id: 'buy', text: 'Buy items at the shop', goal: 4 },
  { id: 'statue', text: 'Damage enemy statues (Last Tower Standing)', goal: 1500 }];
export const REWARD = 250; // coins, once per challenge per day

export const dayKey = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
export function challengesFor(day) { // the same three for everyone on the same date
  let seed = [...day].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 2147483647, 7) || 1;
  const pool = [...POOL], out = [];
  while (out.length < 3) { seed = (seed * 16807) % 2147483647; out.push(pool.splice(seed % pool.length, 1)[0]); }
  return out;
}
export function createDaily(storage, now = () => new Date()) {
  let data = { day: '', got: {}, owed: 0 };
  try { data = { ...data, ...JSON.parse(storage.getItem('tdtc-daily')) }; } catch {}
  const save = () => { try { storage.setItem('tdtc-daily', JSON.stringify(data)); } catch {} };
  const today = () => { const day = dayKey(now()); if (data.day !== day) data = { day, got: {}, owed: 0 }; return challengesFor(day); };
  const list = () => today().map((c) => ({ ...c, got: Math.min(c.goal, Math.floor(data.got[c.id] || 0)), done: (data.got[c.id] || 0) >= c.goal }));
  // returns the challenge if this just completed it
  function add(id, amount = 1) {
    const c = today().find((c) => c.id === id);
    if (!c || (data.got[id] || 0) >= c.goal) return null;
    data.got[id] = (data.got[id] || 0) + amount;
    const done = data.got[id] >= c.goal;
    if (done) data.owed += REWARD;
    if (done || amount === 1 || Math.floor(data.got[id] / 25) !== Math.floor((data.got[id] - amount) / 25)) save();
    return done ? c : null;
  }
  // coins earned and not yet handed to the player
  const collect = () => { today(); const n = data.owed; if (n) { data.owed = 0; save(); } return n; };
  return { list, add, collect };
}
