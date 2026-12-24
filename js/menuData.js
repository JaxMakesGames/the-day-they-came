// What each menu screen shows and what each button does (no graphics here).
export const defaults = { sound: 70, turn: 'SNAP', speed: 'NORMAL', arms: 'ON' };
const options = { sound: [0, 35, 70, 100], turn: ['SNAP', 'SMOOTH'], speed: ['SLOW', 'NORMAL', 'FAST'], arms: ['ON', 'OFF'] };
const teamName = (t) => t ? t.toUpperCase() : 'NOT CHOSEN';

export function view({ screen, team, settings: s, inVR }) {
  if (screen === 'teams') return { title: 'CHOOSE TEAM', buttons: [
    ['gorillas', 'GORILLAS', '#2f8a46'], ['baboons', 'BABOONS', '#b33a2c'], ['home', 'BACK']] };
  if (screen === 'settings') return { title: 'SETTINGS', buttons: [
    ['sound', `SOUND: ${s.sound}%`], ['turn', `VR TURNING: ${s.turn}`], ['speed', `MOVE SPEED: ${s.speed}`],
    ['arms', `ARM MOVEMENT: ${s.arms}`], ['home', 'BACK']] };
  if (screen === 'help') return { title: 'HOW TO PLAY', lines: ['Left stick walk, right stick turn, A jump', 'Push and lift your hands to swing along',
    'Grip: climb    Right trigger: fire or throw', 'Left trigger: reload    X: change weapon', 'B or Y: menu',
    'Screen: WASD, click fire, R reload, Q change'], buttons: [['home', 'BACK']] };
  return { title: 'THE DAY THEY CAME', lines: ['Team: ' + teamName(team) + '    version 13'], buttons: [
    ['play', 'PLAY', '#b8892f'], ['teams', 'CHOOSE TEAM'], ['settings', 'SETTINGS'], ['help', 'HOW TO PLAY'], ...(inVR ? [] : [['vr', 'ENTER VR', '#2a6f97']]), ['exit', 'EXIT']] };
}

// Changes state and returns what the game should do: 'play', 'spawn', 'exit' or null
export function press(state, id) {
  if (id in options) {
    const list = options[id];
    state.settings[id] = list[(list.indexOf(state.settings[id]) + 1) % list.length];
  } else if (id === 'play') {
    if (state.team) return 'play';
    state.playAfterPick = true; state.screen = 'teams';
  } else if (id === 'gorillas' || id === 'baboons') {
    state.team = id; state.screen = 'home';
    const go = state.playAfterPick; state.playAfterPick = false;
    return go ? 'spawn-play' : 'spawn';
  } else if (id === 'exit') return 'exit';
  else { state.screen = id; state.playAfterPick = false; }
  return null;
}
