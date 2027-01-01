// What each menu screen shows and what each button does (no graphics here).
import { TEAMS, TEAM } from './teams.js';
export const defaults = { mode: 'FLAG', sound: 70, turn: 'SNAP', speed: 'NORMAL', arms: 'ON' };
const options = { mode: ['FLAG', 'KILLS'], sound: [0, 35, 70, 100], turn: ['SNAP', 'SMOOTH'], speed: ['SLOW', 'NORMAL', 'FAST'], arms: ['ON', 'OFF'] };
const teamName = (t) => t ? TEAM[t].name : 'NOT CHOSEN';

export function view({ screen, team, settings: s, inVR }) {
  if (screen === 'teams') return { title: 'CHOOSE TEAM', lines: ['Four teams, no alliances. Everyone else is the enemy.'], buttons: [
    ...TEAMS.map((t) => [t, `${TEAM[t].name}  (${TEAM[t].side})`, TEAM[t].css]), ['home', 'BACK']] };
  if (screen === 'settings') return { title: 'SETTINGS', buttons: [
    ['sound', `SOUND: ${s.sound}%`], ['turn', `VR TURNING: ${s.turn}`], ['speed', `MOVE SPEED: ${s.speed}`],
    ['arms', `ARM MOVEMENT: ${s.arms}`], ['mode', `MODE: ${s.mode === 'FLAG' ? 'CAPTURE THE FLAG' : '100 KILLS'}`], ['home', 'BACK']] };
  if (screen === 'help') return { title: 'HOW TO PLAY', lines: ['Left stick walk, right stick turn, A jump', 'Push and lift your hands to swing along',
    'Grip: climb    Right trigger: fire or throw', 'Left trigger: reload    X: change weapon', 'B or Y: menu    Grip: take flag    Left stick click: scope',
    'VR shop: point at SHOP on your other wrist, pull trigger', 'Screen: WASD, click fire, right-click zoom', 'R reload, Q change, V scope, F flag', 'Take any enemy flag home. No alliances.', 'VR Molotov: hold trigger, swing, let go'], buttons: [['home', 'BACK']] };
  return { title: 'THE DAY THEY CAME', lines: ['FOUR TEAMS    Team: ' + teamName(team)], buttons: [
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
  } else if (TEAMS.includes(id)) {
    state.team = id; state.screen = 'home';
    const go = state.playAfterPick; state.playAfterPick = false;
    return go ? 'spawn-play' : 'spawn';
  } else if (id === 'exit') return 'exit';
  else { state.screen = id; state.playAfterPick = false; }
  return null;
}
