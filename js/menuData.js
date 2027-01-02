// What each menu screen shows and what each button does (no graphics here).
// A button is [id, text, colour, extra]; extra = { col, row, width } places it on a grid.
import { TEAMS, TEAM } from './teams.js';
import { CAMOS, STAGES, openStage, remaining, camoById } from './camos.js';
export const defaults = { mode: 'FLAG', sound: 70, turn: 'SNAP', speed: 'NORMAL', arms: 'ON', weather: 'FULL', name: '' };
const options = { mode: ['FLAG', 'KILLS', 'TOWER', 'DDAY', 'ZOMBIE'], sound: [0, 35, 70, 100], turn: ['SNAP', 'SMOOTH'], speed: ['SLOW', 'NORMAL', 'FAST'], arms: ['ON', 'OFF'], weather: ['FULL', 'OFF'] };
export const MODES = { FLAG: 'CAPTURE THE FLAG', KILLS: '100 KILLS', TOWER: 'LAST TOWER STANDING', DDAY: 'D-DAY', ZOMBIE: 'ZOMBIE APOCALYPSE' };
export const special = (mode) => mode === 'DDAY' || mode === 'ZOMBIE';
// the two modes with their own map get a picture and a description before you pick them
export const INFO = {
  DDAY: { image: 'img/dday.jpg', loading: 'Crossing the channel…', lines: [
    'Alliances: GORILLAS + BABOONS against SPRIGS + APES.', 'Four rounds. Each alliance attacks twice.',
    '60 seconds on the transport ship, then landing boats.', 'Win by leaving no enemy standing. No respawns.', 'If the clock runs out, the beach has held.'] },
  ZOMBIE: { image: 'img/zombie.jpg', loading: 'Entering the dead city…', lines: [
    'All four teams together. No friendly fire.', 'Endless rounds that get harder for ever.',
    'Walkers, runners, brutes, crawlers, armoured.', 'Buy ammunition in the safe zone.', 'The fallen return when the round is survived.'] }
};
const clockText = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
export const MAPS = { WARZONE: 'THE WAR ZONE' }; // the classic map; D-Day and Zombie Apocalypse bring their own
const mapName = (mode, map) => mode === 'DDAY' ? 'THE BEACH' : mode === 'ZOMBIE' ? 'THE DEAD CITY' : MAPS[map];
const LIMITS = [2, 4, 8, 10, 16, 20, 30, 40], BOTS = [0, 4, 8, 12, 15];
const teamName = (t) => t ? TEAM[t].name : 'NOT CHOSEN';
const cycle = (list, value) => list[(list.indexOf(value) + 1) % list.length];
export const newMultiplayer = () => ({ status: '', servers: null, page: 0, code: '', room: '', lobby: null, typing: null,
  create: { mode: 'FLAG', map: 'WARZONE', limit: 10, bots: 8 } });
const FIELDS = { name: ['YOUR NAME', 12], room: ['SERVER NAME', 18], code: ['ROOM CODE', 5] };
const KEYS = '1234567890QWERTYUIOPASDFGHJKL-ZXCVBNM._';
const BACK = (to) => [to, 'BACK'];

export function view(state) {
  const { screen, team, settings: s, inVR } = state, mp = state.mp || newMultiplayer();
  if (screen === 'modes') return { title: 'CHOOSE GAME MODE', buttons: [
    ...options.mode.map((id) => ['pickMode:' + id, MODES[id] + (s.mode === id ? '  ✓' : ''), special(id) ? '#8a5a1e' : '#37505e']), BACK('home')] };
  if (screen === 'modeinfo') return { title: MODES[state.info], image: INFO[state.info].image, lines: INFO[state.info].lines,
    buttons: [['useMode:' + state.info, 'SELECT THIS MODE', '#b8892f'], ['modes', 'BACK']] };
  if (screen === 'loading') return { title: MODES[s.mode], image: INFO[s.mode]?.image, lines: [INFO[s.mode]?.loading || 'Loading…'], buttons: [] };
  if (screen === 'ddayRound') {
    const r = state.results;
    return { title: `ROUND ${r.r} OF 4`, width: 2.1, lines: [`${r.winnerName} WIN THE ROUND`, `ROUNDS WON:  Gorillas + Baboons ${r.wins.A}   ·   Sprigs + Apes ${r.wins.B}`,
      ...r.teams.map(([t, c]) => `${TEAM[t].name}:  ${c.left} standing   ${c.kills} eliminations`), `Bots:  ${r.bots.left} standing   ${r.bots.kills} eliminations`,
      ...r.players.slice(0, 3).map(([name, t, kills, up]) => `${name} (${TEAM[t].name}):  ${kills} eliminations${up ? '' : ', fell'}`), r.note],
    buttons: [['watch', 'CONTINUE', '#b8892f'], ...(state.online ? [['mpLeave', 'LEAVE SERVER', '#b33a2c']] : [])] };
  }
  if (screen === 'ddayFinal') {
    const r = state.results;
    return { title: r.title, width: 2.1, lines: [r.winnerName, `ROUNDS WON:  Gorillas + Baboons ${r.wins.A}   ·   Sprigs + Apes ${r.wins.B}`,
      `ELIMINATIONS:  Gorillas + Baboons ${r.kills.A}   ·   Sprigs + Apes ${r.kills.B}`, 'PLAYER:  eliminations / times fallen',
      ...r.players.slice(0, 6).map(([name, t, , , kills, fell]) => `${name} (${TEAM[t].name}):  ${kills} / ${fell}`), ...(r.note ? [r.note] : [])],
    buttons: [['again', 'PLAY AGAIN', '#b8892f'], [state.online ? 'mpLeave' : 'home', 'RETURN TO MENU']] };
  }
  if (screen === 'zResults') {
    const r = state.results;
    return { title: 'THE CITY HAS FALLEN', width: 2.1, lines: [`HIGHEST ROUND: ${r.round}    DEFEATED: ${r.kills}    SURVIVED: ${clockText(r.time)}`,
      'PLAYER:  zombies / times down / rounds survived', ...r.stats.slice(0, 7).map(([name, t, kills, downs, rounds]) => `${name} (${TEAM[t].name}):  ${kills} / ${downs} / ${rounds}`),
      ...(r.helpers ? [`Other survivors:  ${r.helpers} zombies`] : []), `BEST SURVIVAL:  round ${r.best.round}, ${r.best.kills} zombies, ${clockText(r.best.time)}`, ...(r.note ? [r.note] : [])],
    buttons: [['again', 'PLAY AGAIN', '#b8892f'], [state.online ? 'mpLeave' : 'home', 'RETURN TO MENU']] };
  }
  if (screen === 'teams') return { title: 'CHOOSE TEAM', lines: [s.mode === 'DDAY' ? 'D-Day: Gorillas with Baboons, Sprigs with Apes.' : s.mode === 'ZOMBIE' ? 'All four teams fight the dead together.' : 'Four teams, no alliances. Everyone else is the enemy.'], buttons: [
    ...TEAMS.map((t) => [t, `${TEAM[t].name}  (${TEAM[t].side})`, TEAM[t].css]), BACK('home')] };
  if (screen === 'settings') return { title: 'SETTINGS', buttons: [
    ['sound', `SOUND: ${s.sound}%`], ['turn', `VR TURNING: ${s.turn}`], ['speed', `MOVE SPEED: ${s.speed}`],
    ['arms', `ARM MOVEMENT: ${s.arms}`], ['weather', `RAIN AND SNOW: ${s.weather}`], BACK('home')] };
  if (screen === 'help') return { title: 'HOW TO PLAY', lines: ['Left stick walk, right stick turn, A jump', 'Push and lift your hands to swing along',
    'Grip: climb    Right trigger: fire or throw', 'Left trigger: reload    X: change weapon', 'B or Y: menu    Grip: take flag    Left stick click: scope',
    'VR shop: point at SHOP on your other wrist, pull trigger', 'Screen: WASD, click fire, right-click zoom', 'R reload, Q change, V scope, F flag',
    'Last Tower Standing: shoot, burn and bomb enemy statues', 'Menus: mouse, arrow keys and Enter, or VR trigger', 'VR Molotov: hold trigger, swing, let go',
    'Knife: press C, or change to it and click. In VR, swing it', 'Camo Coins: 10 for every enemy (not zombies). K: camo shop'], buttons: [BACK('home')] };
  if (screen === 'daily') return { title: 'DAILY CHALLENGES', lines: ["Today's three. They change at midnight.",
    ...(state.daily || []).flatMap((c) => [`${c.done ? 'DONE  ' : ''}${c.text}`, `${c.got} / ${c.goal}     reward 250 coins`])], buttons: [BACK('home')] };
  if (screen === 'results') {
    const r = state.results || { order: [] };
    return { title: r.won ? 'VICTORY!' : 'MATCH OVER', lines: [`${TEAM[r.order[0]]?.name || ''} WIN`, 'FINAL STANDINGS',
      ...r.order.map((t, i) => `${i + 1}.  ${TEAM[t].name}${t === r.mine ? '  (you)' : ''}`), ...(r.note ? [r.note] : [])],
    buttons: [...(r.online ? [['watch', 'STAY IN THE ROOM', '#b8892f'], ['mpLeave', 'LEAVE SERVER', '#b33a2c']] : [['again', 'PLAY AGAIN', '#b8892f'], ['home', 'MAIN MENU']])] };
  }
  if (screen === 'mp') return { title: 'MULTIPLAYER', lines: [mp.status || 'Play online with PC and Quest players.'], buttons: [
    ['mpPublic', 'PUBLIC SERVERS', '#2a6f97'], ['mpCreate', 'CREATE PRIVATE SERVER'], ['mpCode', 'JOIN WITH ROOM CODE'], ['mpRefresh', 'REFRESH SERVERS'],
    ['type:name', `YOUR NAME: ${s.name || 'PLAYER'}`], BACK('home')] };
  if (screen === 'servers') {
    const list = mp.servers || [], per = 3, page = Math.min(mp.page, Math.max(0, Math.ceil(list.length / per) - 1));
    const rows = list.slice(page * per, page * per + per);
    return { title: 'PUBLIC SERVERS', width: 2.1, lines: [mp.status || (list.length ? 'Choose a server to join.' : 'No servers listed yet.'),
      ...rows.flatMap((r) => [`${r.name}:  ${r.players}/${r.limit} players   ${mapName(r.mode, r.map)}   ${MODES[r.mode]}`,
        'Free places  ' + TEAMS.map((t) => `${TEAM[t].name} ${r.free[t] || 'FULL'}`).join('   ')])],
    buttons: [...rows.map((r) => ['join:' + r.id, r.players >= r.limit ? `${r.name}  (FULL)` : `JOIN ${r.name}`, r.players >= r.limit ? '#555555' : '#2a6f97', { width: 1.5 }]),
      ...(list.length > per ? [['mpPage', 'MORE SERVERS']] : []), ['mpRefresh', 'REFRESH'], BACK('mp')] };
  }
  if (screen === 'create') return { title: 'CREATE PRIVATE SERVER', lines: [mp.status || 'Friends join with the code you get.'], buttons: [
    ['type:room', `NAME: ${mp.room || 'MY SERVER'}`], ['cMap', `MAP: ${mapName(mp.create.mode, mp.create.map)}`], ['cMode', `MODE: ${MODES[mp.create.mode]}`],
    ['cLimit', `PLAYER LIMIT: ${mp.create.limit}`], ['cBots', mp.create.bots ? `BOTS FILL TEAMS TO: ${mp.create.bots}` : 'BOTS: NONE'], ['mpMake', 'CREATE AND GET CODE', '#b8892f'], BACK('mp')] };
  if (screen === 'keyboard') {
    const t = mp.typing;
    return { title: FIELDS[t.field][0], lines: [(t.value || '') + '_'], buttons: [
      ...[...KEYS].map((k, i) => ['key:' + k, k, '#37505e', { col: i % 10, row: Math.floor(i / 10), width: 0.17 }]),
      ['key: ', 'SPACE', '#37505e', { col: 1, row: 4, width: 0.5 }], ['keyDel', 'DELETE', '#8c2a1e', { col: 4, row: 4, width: 0.5 }],
      ['keyOk', 'OK', '#2f8a46', { col: 6.8, row: 4, width: 0.4 }], ['keyCancel', 'CANCEL', '#555555', { col: 8.7, row: 4, width: 0.4 }]] };
  }
  if (screen === 'lobby') {
    const l = mp.lobby;
    if (!l) return { title: 'LOBBY', lines: [mp.status || 'Joining…'], buttons: [['mpLeave', 'LEAVE']] };
    const names = (t) => { const list = l.players.filter((p) => p.team === t).map((p) => p.name); return list.length ? list.join(', ') : '-'; };
    return { title: l.name, width: 2.1, lines: [`${mapName(l.mode, l.map)}   ${MODES[l.mode]}   ${l.players.length}/${l.limit} players`, ...(l.code ? [`ROOM CODE:  ${l.code}`] : []),
      ...TEAMS.map((t) => `${TEAM[t].name} ${l.count[t]}/${l.perTeam}:  ${names(t)}`), ...(names(null) === '-' ? [] : [`Choosing a team:  ${names(null)}`]), ...(mp.status ? [mp.status] : [])],
    buttons: [...TEAMS.map((t, i) => {
      const full = l.count[t] >= l.perTeam && l.you !== t;
      return ['pick:' + t, l.you === t ? `${TEAM[t].name}  (yours)` : full ? `${TEAM[t].name}  FULL` : `JOIN ${TEAM[t].name}`, full ? '#555555' : TEAM[t].css, { col: i % 2, row: Math.floor(i / 2), width: 1 }];
    }), ['mpPlay', l.you ? 'ENTER BATTLE' : 'PICK A TEAM FIRST', l.you ? '#b8892f' : '#555555', { col: 0, row: 2, width: 1 }], ['mpLeave', 'LEAVE SERVER', '#b33a2c', { col: 1, row: 2, width: 1 }]] };
  }
  const online = !!state.online;
  return { title: 'THE DAY THEY CAME', lines: [online ? `ONLINE: ${mp.lobby?.name || ''}${mp.lobby?.code ? '   CODE ' + mp.lobby.code : ''}` : 'Team: ' + teamName(team)], columns: 2, buttons: [
    ['play', online ? 'BACK TO BATTLE' : 'PLAY', '#b8892f'], online ? ['mpLobby', 'LOBBY'] : ['modes', `MODE: ${MODES[s.mode]}`],
    online ? ['mpLeave', 'LEAVE SERVER', '#b33a2c'] : ['teams', 'CHOOSE TEAM'], online ? ['help', 'HOW TO PLAY'] : ['mpMenu', 'MULTIPLAYER', '#2a6f97'],
    ['camos', 'CAMO SHOP', '#6b4fa0'], ['daily', 'DAILY CHALLENGES'], ['settings', 'SETTINGS'], ...(online ? [] : [['help', 'HOW TO PLAY']]),
    ...(inVR ? [] : [['vr', 'ENTER VR', '#2a6f97']]), ['exit', 'EXIT']] };
}

// Changes state and returns what the game should do next, or null.
export function press(state, id) {
  const mp = state.mp ||= newMultiplayer();
  if (id in options) {
    const list = options[id];
    state.settings[id] = cycle(list, state.settings[id]);
  } else if (id.startsWith('pickMode:')) {
    const mode = id.slice(9);
    if (special(mode)) { state.info = mode; state.screen = 'modeinfo'; return null; }
    state.settings.mode = mode; state.screen = 'home';
    return 'mode';
  } else if (id.startsWith('useMode:')) {
    state.settings.mode = id.slice(8); state.screen = 'home';
    return 'mode';
  } else if (id === 'play') {
    if (state.online) return 'play';
    if (state.team) return 'play';
    state.playAfterPick = true; state.screen = 'teams';
  } else if (TEAMS.includes(id)) {
    state.team = id; state.screen = 'home';
    const go = state.playAfterPick; state.playAfterPick = false;
    return go ? 'spawn-play' : 'spawn';
  } else if (['exit', 'again', 'watch', 'mpLeave', 'mpPlay', 'mpMake'].includes(id)) return id;
  else if (id === 'mpMenu') { state.screen = 'mp'; mp.status = ''; return 'connect'; }
  else if (id === 'mpPublic') { state.screen = 'servers'; mp.page = 0; return 'list'; }
  else if (id === 'mpRefresh') { if (state.screen === 'mp') state.screen = 'servers'; return 'list'; }
  else if (id === 'mpPage') mp.page = (mp.page + 1) % Math.ceil((mp.servers?.length || 1) / 3);
  else if (id === 'mpCreate') { state.screen = 'create'; mp.status = ''; }
  else if (id === 'mpCode') openKeyboard(state, 'code', 'mp');
  else if (id === 'mpLobby') state.screen = 'lobby';
  else if (id === 'cMap') mp.create.map = cycle(Object.keys(MAPS), mp.create.map);
  else if (id === 'cMode') mp.create.mode = cycle(options.mode, mp.create.mode);
  else if (id === 'cLimit') mp.create.limit = cycle(LIMITS, mp.create.limit);
  else if (id === 'cBots') mp.create.bots = cycle(BOTS, mp.create.bots);
  else if (id.startsWith('join:')) return id;
  else if (id.startsWith('pick:')) return id;
  else if (id.startsWith('type:')) openKeyboard(state, id.slice(5), state.screen);
  else if (id.startsWith('key:')) typeKey(state, id.slice(4));
  else if (id === 'keyDel') mp.typing.value = mp.typing.value.slice(0, -1);
  else if (id === 'keyCancel') state.screen = mp.typing.back;
  else if (id === 'keyOk') {
    const { field, value, back } = mp.typing, text = value.trim();
    state.screen = back;
    if (field === 'name') state.settings.name = text;
    else if (field === 'room') mp.room = text;
    else if (text.length === 5) { mp.code = text; state.screen = 'lobby'; mp.lobby = null; return 'joinCode'; }
    else mp.status = 'A room code has 5 characters.';
  } else { state.screen = id; state.playAfterPick = false; }
  return null;
}
function openKeyboard(state, field, back) {
  const mp = state.mp, value = field === 'name' ? state.settings.name : field === 'room' ? mp.room : '';
  mp.typing = { field, value: value || '', back }; state.screen = 'keyboard';
}
export function typeKey(state, key) {
  const t = state.mp?.typing;
  if (!t || state.screen !== 'keyboard') return;
  const k = key.toUpperCase();
  if ((KEYS.includes(k) || k === ' ') && t.value.length < FIELDS[t.field][1]) t.value += k;
}

// ---- the camo shop: five stages, all on one screen. Pick a camo, then buy or equip it ----
export function camoView(wallet, picked) {
  const open = openStage(wallet.owned);
  const sections = STAGES.map((s, i) => {
    const stage = i + 1, locked = stage > open, left = remaining(wallet.owned, open);
    return { stage, title: `Stage ${stage} — ${s.count} camo${s.count > 1 ? 's' : ''}`, locked,
      note: locked ? `LOCKED · ${left} more in Stage ${open}` : remaining(wallet.owned, stage) ? `${s.price} each · ${remaining(wallet.owned, stage)} to buy` : 'COMPLETE',
      cards: CAMOS.filter((c) => c.stage === stage).map((c) => {
        const owned = wallet.owned.includes(c.id);
        const state = wallet.equipped === c.id ? 'equipped' : owned ? 'owned' : locked ? 'locked' : wallet.coins >= c.price ? 'buy' : 'poor';
        return { ...c, state, text: { equipped: 'EQUIPPED ✓', owned: 'OWNED', locked: 'LOCKED', buy: `${c.price} coins`, poor: `${c.price} coins` }[state], picked: picked === c.id };
      }) };
  });
  const c = camoById(picked) || camoById(wallet.equipped) || CAMOS[0];
  const card = sections.flatMap((s) => s.cards).find((o) => o.id === c.id);
  const action = card.state === 'equipped' ? ['camoOff', 'REMOVE CAMO', true] : card.state === 'owned' ? ['camoEquip:' + c.id, 'EQUIP', true]
    : card.state === 'locked' ? ['camoNo', 'LOCKED', false] : card.state === 'buy' ? ['camoBuy:' + c.id, `BUY · ${c.price}`, true] : ['camoNo', `NEED ${c.price - wallet.coins} MORE`, false];
  return { sections, chosen: card, action: wallet.waiting ? ['camoNo', 'CONNECTING…', false] : action };
}
