import { enterVR, gameReady, gameFailed } from './vr.js';

const $ = (id) => document.getElementById(id);

async function boot() {
  const THREE = await import('three');
  const { createScene } = await import('./scene.js');
  const { createControls } = await import('./controls.js');
  const { nearShop, STATIONS, BASES, terrain, floorAt, touching, campfires } = await import('./world.js');
  const { addStations } = await import('./stations.js');
  const { createMatch, muzzle, TARGET, CAPTURES } = await import('./bots.js');
  const { createArms, GUNS } = await import('./combat.js');
  const { createAvatar, createArmy } = await import('./actors.js');
  const { createSight } = await import('./scope.js');
  const { createWristShop } = await import('./wristShop.js');
  const sfx = await import('./sfx.js');
  const { createAtmosphere } = await import('./atmosphere.js');
  const { newInventory, summary } = await import('./shop.js');
  const { createMenu, label } = await import('./menu3d.js');
  const { press, defaults, typeKey, newMultiplayer, MODES, special } = await import('./menuData.js');
  const { createModeGame } = await import('./modeGame.js');
  const { createStatues } = await import('./statues.js');
  const { createWeather } = await import('./weather.js');
  const { createDaily } = await import('./daily.js');
  const { createNet } = await import('./net.js');
  const { STATIONS: DDAY_STATIONS } = await import('./ddayMap.js');
  const { createNetMatch } = await import('./netmatch.js');
  const { createWallets } = await import('./wallet.js');
  const { camoNumber } = await import('./camos.js');
  const { onCamoArt } = await import('./camoArt.js');

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.setSize(innerWidth, innerHeight);
  renderer.xr.enabled = true;
  renderer.xr.setReferenceSpaceType('local-floor');
  document.body.prepend(renderer.domElement);
  const canvas = renderer.domElement;

  let saved = {};
  try { saved = JSON.parse(localStorage.getItem('tdtc-settings')) || {}; } catch {}
  const state = { screen: 'home', team: null, online: false, mp: newMultiplayer(), settings: { ...defaults, ...saved } };

  const backdrop = createScene(), { scene, update } = backdrop;
  const controls = createControls(renderer, scene, state.settings);
  const menu = createMenu(scene);
  const avatar = createAvatar(controls), army = createArmy(scene);
  const sight = createSight(controls.camera);
  const wristShop = createWristShop(controls.rig, controls.camera, avatar.hud); // SHOP buttons, headset only
  let ahead = 0; // where you last looked while your head was up, so the shop isn't placed out towards your wrist
  const headAngle = new THREE.Euler();
  let swallow = false; // the trigger pull that closed a menu is not also a shot
  const { createFleetView } = await import('./vehicleView.js');
  const { TEAMS, TEAM } = await import('./teams.js');
  const fleet = createFleetView(scene, controls.rig);
  let near = null, clicked = false;
  const atmosphere = createAtmosphere(scene);
  const statues = createStatues(scene), weather = createWeather(scene, backdrop);
  const storage = (() => { try { return localStorage; } catch { return { getItem: () => null, setItem: () => {} }; } })();
  const daily = createDaily(storage);
  const wallets = createWallets(storage);
  const wallet = () => wallets.view(state.online);
  let moved = { tank: 0, fly: 0 }, sniped = -9, now = 0, flying = null, sentAt = 0, offlineTeam = null;
  const challenge = (id, amount) => { // daily challenges count things you already do
    const done = daily.add(id, amount);
    if (!done) return;
    const coins = daily.collect();
    state.inv.coins += coins;
    showBanner('CHALLENGE DONE  +' + coins + ' coins'); bannerTime = 4; sfx.play('buy');
  };
  const vignette = document.createElement('div'); vignette.id = 'vignette'; renderer.domElement.after(vignette); // darkened screen edges (not in VR)
  const eyeAt = new THREE.Vector3(), eyeForward = new THREE.Vector3(), eyeUp = new THREE.Vector3(), eyeTurn = new THREE.Quaternion();
  const surroundings = (dt, struck, vr) => { // effects and sound that follow your head
    const from = !vr && modes.cinematic(match) ? modes.film : controls.camera;
    from.getWorldPosition(eyeAt); from.getWorldQuaternion(eyeTurn);
    eyeForward.set(0, 0, -1).applyQuaternion(eyeTurn); eyeUp.set(0, 1, 0).applyQuaternion(eyeTurn);
    sfx.listen(eyeAt, eyeForward, eyeUp);
    const facing = Math.atan2(-eyeForward.x, -eyeForward.z);
    atmosphere.update(dt, match, eyeAt, vr, facing);
    weather.update(match.clock, dt, eyeAt, vr, state.settings.weather, modes.sky(match));
    statues.update(match, dt, eyeAt);
    army.tags(match, eyeAt, facing);
    scoreboard();
    if (struck) sfx.lightning();
    sfx.environment(dt, [...match.fires, ...campfires]);
    sfx.vehicleAudio(match.vehicles, match.player.vehicle, playing);
  };
  let bannerTime = 0, match, arms, pulling = 0, shake = 0, clock = 0;
  function adopt(next) { // a fresh battle: new inventory, new weapons, back to your spawn
    match = next;
    if (!match.online) match.player.name = state.settings.name || 'YOU';
    freshKit();
    respawn();
  }
  function freshKit() {
    state.inv = newInventory();
    state.inv.mode = match.mode;
    state.inv.coins += daily.collect();
    arms = createArms(state.inv, match.player);
    pulling = 0; if (army.bottle) army.bottle.visible = false;
  }
  function newMatch(side) { adopt(createMatch(side, Math.random, state.settings.mode)); } // offline, against bots
  const tower = () => match.mode === 'TOWER';
  // maps for D-Day and Zombies are built behind a loading screen
  let loading = false;
  function load(mode, then) {
    if (!special(mode)) return then();
    loading = true; playing = false;
    state.screen = 'loading'; menu.draw(state); menu.group.visible = true; placeIn = 2;
    setTimeout(() => { modes.prepare(mode); loading = false; then(); }, 250);
  }
  const yawFor = (team) => (match.yawFor ? match.yawFor(team) : BASES[team].yaw);
  function modeResults(screen, data) {
    state.results = { ...data, order: [] };
    state.online = !!match.online;
    playing = false; state.screen = screen; state.inVR = renderer.xr.isPresenting; banner.visible = false;
    menu.draw(state); menu.group.visible = true; controls.level(); placeIn = 2; $('hud').textContent = '';
    document.exitPointerLock?.();
  }
  const health = (t) => { const s = match.statues[t]; return s.out ? 'OUT' : Math.ceil(s.hp / s.max * 100) + '%'; };
  const tally = (t) => `${TEAM[t].name} ${tower() ? 'statue ' + health(t) : match.mode === 'FLAG' ? match.caps[t] + '/' + CAPTURES + ' flags' : match.score[t] + '/' + TARGET}`;
  const flagState = (t) => {
    const f = match.flags[t];
    return f.carrier ? (f.carrier.isPlayer ? 'YOU HAVE IT' : 'taken by ' + TEAM[f.carrier.team].name) : f.home ? 'at base' : 'dropped';
  };
  const wrist = (t) => tally(t) + (match.mode === 'FLAG' && !match.flags[t].home ? (match.flags[t].carrier ? ' · TAKEN' : ' · DROPPED') : '');
  const heading = () => !tower() ? null : match.countdown > 0 ? `STARTING IN ${Math.ceil(match.countdown)}` : `STATUES LEFT ${match.standing().length}/4`;
  // score and flag panel for screens (the headset shows the same on your wrist)
  const board = document.createElement('div'); board.id = 'scores'; renderer.domElement.after(board);
  let boardText = '';
  const scoreboard = () => {
    if (special(match.mode)) {
      const html = modes.lines(match).map((text, i) => `<div style="border-color:${i ? '#6d7a80' : '#e3c98f'}"><b>${text}</b></div>`).join('');
      if (html !== boardText) board.innerHTML = boardText = html;
      board.hidden = !playing || modes.cinematic(match);
      return;
    }
    const head = heading();
    const html = (head ? `<div style="border-color:#e3c98f"><b>${head}</b></div>` : '') + TEAMS.map((t) => `<div style="border-color:${TEAM[t].css}"><i style="background:${TEAM[t].css}"></i><b>${tally(t)}${t === match.player.team ? ' (you)' : ''}</b>` +
      (match.mode === 'FLAG' ? `<span>flag ${flagState(t)}</span>` : '') + '</div>').join('');
    if (html !== boardText) board.innerHTML = boardText = html;
    board.hidden = !playing;
  };
  let rumble = 30, quake = 0, held = false;
  const handLast = new THREE.Vector3(), handSpeed = new THREE.Vector3();
  const hasSight = () => arms.worn('scope') && ['rifle', 'pistol', 'sniper'].includes(arms.weapon);
  function respawn() {
    const p = match.player;
    p.shield = arms.armour();
    if (match.online) net.send({ t: 'shield', value: p.shield });
    controls.sit(null);
    controls.spawn(p, yawFor(p.team));
  }
  let zooming = false;
  addEventListener('mousedown', (e) => { if (e.button === 2) zooming = true; });
  addEventListener('mouseup', (e) => { if (e.button === 2) zooming = false; });
  addEventListener('contextmenu', (e) => e.preventDefault());
  sfx.setVolume(state.settings.sound);
  for (const type of ['pointerdown', 'keydown']) addEventListener(type, sfx.unlock);
  const banner = label(['...'], 1.4, 0.3, 60, '#111a20', 31);
  const flash = new THREE.Mesh(new THREE.RingGeometry(0.28, 1.2, 32), new THREE.MeshBasicMaterial({ color: 0xcc1100, transparent: true, opacity: 0, depthTest: false }));
  flash.renderOrder = 25; flash.position.z = -0.4; flash.visible = false;
  banner.position.set(0, 0.25, -1.6); banner.visible = false;
  controls.camera.add(flash, banner);
  function showBanner(text) {
    const next = label([text], 1.4, 0.3, 60, '#111a20', 31);
    banner.material.map.dispose();
    banner.material = next.material;
    banner.visible = true;
  }
  let playing = false, placeIn = 2, lost = 0, mountedWait = 0, knifeWait = 0, knifeKey = false;
  const modes = createModeGame({ scene, controls, renderer, storage, banner,
    results: modeResults,
    resume: () => { if (['ddayRound', 'ddayFinal', 'zResults'].includes(state.screen) && !playing) startPlaying(); } });
  // ---- multiplayer ----
  const redraw = () => {
    if (state.screen === 'camos') state.wallet = wallet();
    if (!playing && menu.group.visible && state.screen !== 'shop') menu.draw(state);
  };
  onCamoArt(() => { if (state.screen === 'camos') redraw(); });
  const net = createNet({
    hello: () => ({ t: 'wallet', token: wallets.token() }),
    onStatus: (text) => { state.mp.status = text; redraw(); },
    onMessage: (m) => {
      const mp = state.mp, live = state.online && match.online;
      if (m.t === 'servers') mp.servers = m.list;
      else if (m.t === 'joined') { if (!state.online) offlineTeam = state.team; state.online = true; mp.status = ''; }
      else if (m.t === 'lobby') {
        mp.lobby = m;
        if (live) { match.names = new Map(m.players.map((p) => [p.unit, p.name])); match.player.name = match.names.get(match.player.id); }
      } else if (m.t === 'seat') {
        if (special(m.mode)) modes.prepare(m.mode);
        const next = createNetMatch({ mode: m.mode, team: m.team, id: m.id, send: net.send });
        next.player.name = mp.lobby?.players.find((p) => p.unit === m.id)?.name;
        const [x, y, z, seq] = m.at;
        Object.assign(next.player, { x, y, z, seq });
        next.names = new Map((mp.lobby?.players || []).map((p) => [p.unit, p.name]));
        state.team = m.team;
        adopt(next);
        mp.status = '';
        placeIn = 2; // you have been moved to your base: bring the menu with you
      } else if (m.t === 'snap') { if (live) match.apply(m); return; }
      else if (m.t === 'me') { if (live) Object.assign(match.player, { hp: m.hp, shield: m.shield }); return; }
      else if (m.t === 'events') { if (live) match.receive(m.list); return; }
      else if (m.t === 'tp') {
        if (live) { const [x, y, z, seq] = m.at; Object.assign(match.player, { x, y, z, seq, vehicle: null }); controls.sit(null); controls.spawn(match.player); }
        return;
      } else if (m.t === 'restocked') { state.inv.coins -= m.paid; state.message = m.message; sfx.play(m.paid ? 'buy' : 'fail'); if (state.screen === 'shop' && !playing) menu.draw(state); return; }
      else if (m.t === 'wallet') {
        wallets.server(m);
        if (m.message) { state.message = m.message; sfx.play(m.ok === false ? 'fail' : 'buy'); }
        if (state.screen === 'camos') redraw();
        return;
      }
      else if (m.t === 'notice') mp.status = m.message;
      else if (m.t === 'error') { mp.status = m.message.startsWith('Your game is out of date') ? 'The game and server versions differ. Reload; if it stays, the server needs updating.' : m.message; if (state.screen === 'lobby' && !mp.lobby) state.screen = 'mp'; }
      else if (m.t === 'closed') { if (state.online) { goOffline(); openMenu(); state.screen = 'mp'; } }
      redraw();
    }
  });
  function goOffline() {
    const status = state.mp.status;
    wallets.forget();
    state.online = false; state.mp.lobby = null; state.mp.status = status;
    state.team = offlineTeam;
    load(state.settings.mode, () => { newMatch(state.team || 'gorillas'); if (special(state.settings.mode)) { openMenu(); state.screen = 'mp'; menu.draw(state); } });
    if (special(state.settings.mode)) return;
    placeIn = 2;
  }

  addStations(scene);
  // something to show straight away; a saved D-Day or Zombie choice is built once the screen is up
  adopt(createMatch('gorillas', Math.random, special(state.settings.mode) ? 'FLAG' : state.settings.mode));
  const openButton = createMenu(scene); // floating OPEN SHOP button at your team's counter
  const warning = label(['CONTROLLERS NOT TRACKED', 'Turn on both controllers'], 0.9, 0.25, 40, '#8c2a1e', 30);
  warning.position.set(0, 0, -1.2);
  warning.visible = false;
  controls.camera.add(warning);
  const guide = () => match.player.out ? (special(match.mode) ? modes.spectating(match) : 'ELIMINATED · your statue fell · WASD move and watch · Esc menu') : `WASD move · Space jump · Click fire · R reload · Q weapon · C knife · E shop · K camos · Esc menu | HP ${match.player.hp} Shield ${match.player.shield} · ${arms.weapon || 'no weapon'} ${arms.ammoText()} ${special(match.mode) ? '' : ' · F flag'} · V scope · Coins ${state.inv.coins} · Camo ${wallet().coins}`;
  const shopHere = () => match.shops?.().find((s) => (s.side === 'all' || s.side === match.side(match.player.team)) && Math.hypot(controls.pos.x - s.x, controls.pos.z - s.z) < 3.2 && Math.abs(controls.pos.y - s.y) < 2);
  const canShop = () => playing && !match.player.dead && !!(match.shops ? shopHere() : nearShop(controls.pos, match.player.team));
  function openShop() {
    playing = false;
    sfx.play('open');
    state.screen = 'shop'; state.message = '';
    const mine = (type) => match.vehicles.filter((v) => v.team === match.player.team && v.type === type).map((v) => v.ammo).join(' / ');
    state.load = match.vehicles.length ? `Tank Molotovs ${mine('tank')}    Jet bombs ${mine('plane')}` : '';
    menu.draw(state);
    menu.group.visible = true;
    controls.level();
    placeIn = 2;
    $('hud').textContent = 'Click BUY or CLOSE SHOP';
    document.exitPointerLock?.();
  }

  const lock = () => canvas.requestPointerLock?.()?.catch?.(() => {});

  // the camo shop: open it from any menu, from the weapon shop, your wrist, or the K key
  function openCamos() {
    state.camoBack = playing ? 'play' : state.screen === 'shop' ? 'shop' : 'home';
    playing = false;
    sfx.play('open');
    Object.assign(state, { screen: 'camos', message: '', camoPick: null, wallet: wallet() });
    banner.visible = false;
    menu.draw(state);
    menu.group.visible = true;
    controls.level();
    placeIn = 2;
    $('hud').textContent = 'Click a camo, then BUY or EQUIP';
    document.exitPointerLock?.();
  }
  function closeCamos() {
    state.message = '';
    if (state.camoBack === 'shop') return openShop();
    if (state.camoBack === 'play') return startPlaying();
    openMenu();
  }
  function camoAction(id) {
    if (id.startsWith('camoPick:')) { state.camoPick = id.slice(9); state.message = ''; }
    else if (id === 'camoNo') sfx.play('fail');
    else {
      const [what, camo = null] = id.split(':');
      if (state.online) { net.send(what === 'camoBuy' ? { t: 'camoBuy', id: camo } : { t: 'camoEquip', id: camo }); state.message = 'Asking the server…'; }
      else {
        const result = what === 'camoBuy' ? wallets.buy(camo) : wallets.equip(camo);
        state.message = result.message;
        sfx.play(result.ok ? (what === 'camoBuy' ? 'buy' : 'attach') : 'fail');
      }
    }
    state.wallet = wallet();
    menu.draw(state);
  }

  function openMenu() {
    playing = false;
    banner.visible = false;
    state.screen = 'home';
    state.daily = daily.list();
    state.inVR = renderer.xr.isPresenting;
    menu.draw(state);
    menu.group.visible = true;
    controls.level();
    placeIn = 2; // wait for headset tracking before placing
    $('hud').textContent = '';
    document.exitPointerLock?.();
  }
  function startPlaying() {
    if (!state.online && match.winner && tower()) match.reset();
    playing = true;
    battle.held = true; // the click or trigger that closed a menu must not fire
    swallow = renderer.xr.isPresenting;
    menu.group.visible = false;
    controls.level();
    if (!renderer.xr.isPresenting) {
      $('hud').textContent = guide();
      lock();
    }
  }
  function showResults() {
    playing = false;
    state.screen = 'results';
    state.results = { order: match.standings || [match.winner, ...TEAMS.filter((t) => t !== match.winner && !match.statues[t].out), ...TEAMS.filter((t) => t !== match.winner && match.statues[t].out)],
      mine: match.player.team, won: match.winner === match.player.team, online: match.online, note: match.online ? 'The server starts the next match shortly.' : '' };
    state.inVR = renderer.xr.isPresenting;
    banner.visible = false;
    menu.draw(state);
    menu.group.visible = true;
    controls.level();
    placeIn = 2;
    $('hud').textContent = '';
    document.exitPointerLock?.();
  }
  // what the menu asks the game to do online
  function online(action) {
    const mp = state.mp, player = state.settings.name;
    if (action === 'connect') net.connect();
    else if (action === 'list') { if (net.connect()) net.send({ t: 'list' }); }
    else if (action === 'mpMake' || action === 'joinCode' || action.startsWith('join:')) {
      if (!net.connect()) return;
      state.screen = 'lobby'; mp.lobby = null; mp.status = 'Joining…';
      if (action === 'mpMake') net.send({ t: 'create', name: mp.room, player, options: mp.create });
      else if (action === 'joinCode') net.send({ t: 'joinCode', code: mp.code, player });
      else net.send({ t: 'join', id: action.slice(5), player });
    } else if (action.startsWith('pick:')) net.send({ t: 'team', team: action.slice(5) });
    else if (action === 'mpLeave') { net.send({ t: 'leave' }); if (state.online) goOffline(); mp.status = ''; state.screen = 'mp'; }
  }
  function select(button) {
    sfx.unlock();
    sfx.play('click');
    const id = button.button.userData.id;
    if (loading) return;
    const leavingResults = ['results', 'ddayFinal', 'zResults'].includes(state.screen) && id === 'home' && !state.online;
    if (id === 'vr') return enterVR();
    if (id === 'open') return openShop();
    if (id === 'close') return startPlaying();
    if (id === 'camos') return openCamos();
    if (id === 'camoClose') return closeCamos();
    if (id.startsWith('camo')) return camoAction(id);
    if (id.startsWith('wear:')) {
      const ok = arms.toggle(id.slice(5));
      state.message = ok ? '' : 'Buy it first.';
      sfx.play(ok ? 'attach' : 'fail');
      if (ok && match.online) net.send({ t: 'shield', value: match.player.shield });
      return menu.draw(state);
    }
    if (id.startsWith('buy:')) {
      const item = id.slice(4);
      if (item === 'tankAmmo' || item === 'planeBombs') {
        const type = item === 'tankAmmo' ? 'tank' : 'plane', price = item === 'tankAmmo' ? 150 : 200, before = state.inv.coins;
        if (match.online) {
          state.message = before < price ? 'Not enough coins.' : (net.send({ t: 'restock', type }), 'Asking the server…');
        } else {
          state.message = match.restock(state.inv, type, match.player.team, price);
          sfx.play(state.inv.coins < before ? 'buy' : 'fail');
        }
        return menu.draw(state);
      }
      const result = arms.purchase(item, performance.now() / 1000);
      state.message = result.ok ? result.message + (GUNS[item] || item === 'grenade' || item === 'molotov' ? ' It is in your right hand.' : '') : result.message;
      sfx.play(result.ok ? 'buy' : 'fail');
      if (result.ok) { sfx.play('pickup'); challenge('buy', 1); if (match.online) net.send({ t: 'shield', value: match.player.shield }); }
      return menu.draw(state);
    }
    const action = press(state, id);
    try { localStorage.setItem('tdtc-settings', JSON.stringify(state.settings)); } catch {}
    sfx.setVolume(state.settings.sound);
    state.daily = daily.list();
    if (!state.online && (action?.startsWith('spawn') || leavingResults || action === 'mode')) {
      const side = state.team || 'gorillas';
      if (special(state.settings.mode)) return load(state.settings.mode, () => { newMatch(side); if (action === 'spawn-play') { state.screen = 'home'; startPlaying(); } else openMenu(); });
      newMatch(side); placeIn = 2;
    }
    if (action === 'play' || action === 'spawn-play') return startPlaying();
    if (action === 'mpPlay') { if (state.online && match.online && state.mp.lobby?.you) return startPlaying(); }
    else if (action === 'again') { if (match.online) match.again?.(); else match.reset(); return startPlaying(); }
    else if (action === 'watch') return startPlaying();
    else if (action === 'exit') {
      if (state.online) online('mpLeave');
      renderer.xr.getSession()?.end();
      $('goodbye').hidden = false;
      return;
    } else if (action) { online(action); placeIn = 2; }
    menu.draw(state);
  }

  // VR: point with either controller, pull the trigger
  const pointers = [0, 1].map((i) => {
    const controller = renderer.xr.getController(i);
    const laser = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -3)]),
      new THREE.LineBasicMaterial({ color: 0xffdd77, transparent: true, depthTest: false }));
    laser.renderOrder = 20;
    controller.add(laser);
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthTest: false }));
    dot.renderOrder = 23; dot.visible = false; scene.add(dot);
    const pointer = { laser, dot, controller, over: 0 };
    const aim = () => {
      menu.ray.ray.origin.setFromMatrixPosition(controller.matrixWorld);
      menu.ray.ray.direction.set(0, 0, -1).transformDirection(controller.matrixWorld);
      return menu.hit(menu.ray);
    };
    controller.addEventListener('selectstart', () => {
      sfx.unlock();
      const wristed = playing && pointer.over >= 0.12 && wristShop.aim(controller, controls.hands[i].side);
      if (wristed?.over) { sfx.play('click'); return wristed.camo ? openCamos() : openShop(); }
      const b = (!playing && aim()) || (aim(), openButton.group.visible && openButton.hit(menu.ray)); if (b) select(b); });
    return Object.assign(pointer, { aim });
  });

  // Screen: point and click with the mouse
  const mouse = new THREE.Vector2(9, 9);
  const mouseHit = () => { menu.ray.setFromCamera(mouse, controls.camera); return menu.hit(menu.ray); };
  const setMouse = (e) => mouse.set(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2);
  canvas.addEventListener('pointermove', setMouse);
  canvas.addEventListener('click', (e) => {
    if (playing && modes.skip(match)) return lock();
    if (playing) return canShop() && !document.pointerLockElement ? openShop() : lock();
    setMouse(e);
    const b = mouseHit();
    if (b) select(b);
  });
  addEventListener('keydown', (e) => {
    if (!playing && menu.group.visible && $('goodbye').hidden) { // menus by keyboard
      if (state.screen === 'keyboard') {
        if (e.key === 'Backspace') { e.preventDefault(); return select({ button: { userData: { id: 'keyDel' } } }); }
        if (e.key === 'Escape') return select({ button: { userData: { id: 'keyCancel' } } });
        if (e.key === 'Enter' && !menu.focused()) return select({ button: { userData: { id: 'keyOk' } } });
        if (e.key.length === 1 && !e.ctrlKey && !e.metaKey) { e.preventDefault(); typeKey(state, e.key); return menu.draw(state); }
      }
      const by = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1, Tab: e.shiftKey ? -1 : 1 }[e.key];
      if (by) { e.preventDefault(); return menu.step(by); }
      if (e.key === 'Enter') { e.preventDefault(); const b = menu.focused(); if (b) select(b); return; }
    }
    if (e.code === 'KeyK' && $('goodbye').hidden && !loading) { if (state.screen === 'camos' && !playing) return closeCamos(); if (playing || state.screen === 'home') return openCamos(); }
    if (e.code === 'Escape' && (playing || state.screen === 'shop' || state.screen === 'camos')) openMenu();
    if (e.code === 'KeyE' && canShop()) openShop();
    if (e.code === 'KeyC' && playing && !e.repeat) knifeKey = true; // remembered, so a quick tap is never missed
    if (playing && (e.code === 'Space' || e.code === 'Enter')) modes.skip(match);
  });
  document.addEventListener('pointerlockchange', () => {
    if (!document.pointerLockElement && playing && !renderer.xr.isPresenting) openMenu();
  });
  addEventListener('resize', () => {
    if (renderer.xr.isPresenting) return;
    controls.camera.aspect = innerWidth / innerHeight;
    controls.camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
  });
  $('return').onclick = () => { $('goodbye').hidden = true; openMenu(); };

  renderer.xr.setFramebufferScaleFactor(0.9); // fewer pixels for a steadier frame rate
  gameReady(async (session) => {
    session.addEventListener('end', () => { $('vr').hidden = false; openMenu(); });
    await renderer.xr.setSession(session);
    sfx.unlock();
    renderer.xr.setFoveation(1); // less detail at the edges of view
    $('vr').hidden = true;
    openMenu();
  });

  openMenu();
  if (special(state.settings.mode)) load(state.settings.mode, () => { newMatch(state.team || 'gorillas'); openMenu(); });
  let last = 0;
  renderer.setAnimationLoop((time) => {
    const dt = Math.min(0.05, (time - last) / 1000 || 0);
    last = time;
    const struck = update(time, !renderer.xr.isPresenting && modes.cinematic(match) ? modes.film.position : match.player, renderer.xr.isPresenting);
    const vr = renderer.xr.isPresenting;
    now = time / 1000;
    // an online battle carries on while you are in a menu
    if (match.online) { match.update(dt); happenings(); }
    const me = match.player, alive = playing && !me.dead, walking = playing && (!me.dead || !!me.out);
    const v = me.vehicle;
    const riding = modes.riding(match), sitting = riding && playing;
    controls.sit(v && alive ? { x: v.x, y: v.y + (v.type === 'tank' ? 3.6 : 3.1), z: v.z } : riding ? { x: me.x, y: me.y + 1.85, z: me.z } : null);
    const input = (v && alive) || sitting ? controls.drive(dt) : controls.update(dt, walking);
    if (playing && modes.cinematic(match)) {
      if (input.fire) { modes.skip(match); battle.held = true; }
      input.fire = false;
    }
    if (vr && playing && headAngle.setFromQuaternion(controls.camera.quaternion, 'YXZ').x > -0.3) ahead = headAngle.y;
    const wristAim = pointers.map((p, i) => {
      const a = vr && alive && !v ? wristShop.aim(p.controller, controls.hands[i].side) : null;
      p.over = a?.over ? p.over + dt : 0;
      if (a?.over) { // pointing at SHOP: that trigger presses the button instead of firing or reloading
        if (controls.hands[i].side > 0) input.fire = false; else input.reload = false;
      }
      return a;
    });
    if (swallow) swallow = input.fire; // until that trigger is let go
    if (swallow) input.fire = false;
    if (v && alive) driving(dt, v, input); else if (alive) boarding(input); else fleet.prompt.visible = false;
    fleet.held.visible = !!me.vehicle;
    if (me.vehicle) { const h = controls.camera.position; fleet.held.position.set(h.x, h.y - 0.5, h.z - 0.6); fleet.held.rotation.z = -(input.look?.yaw || 0) + (me.vehicle.yaw || 0); }
    if (input.menu && (playing || state.screen === 'shop' || state.screen === 'camos')) openMenu();
    else if (input.menu && !playing && state.online && match.player.team) startPlaying();
    if (!me.vehicle && !riding) Object.assign(me, { x: controls.pos.x, y: controls.pos.y, z: controls.pos.z });
    if (playing) battle(dt, input, alive);
    // against bots, a special mode carries on behind the screen between rounds
    else if (!match.online && state.screen === 'ddayRound') { match.update(dt); happenings(); }
    if (match.online && alive && !me.vehicle && !riding && now - sentAt > 0.066) { // tell the server where you are
      sentAt = now;
      controls.camera.getWorldDirection(eyeForward);
      me.dir = Math.atan2(eyeForward.x, eyeForward.z);
      net.send({ t: 'pos', seq: me.seq, p: [me.x, me.y, me.z].map((n) => Math.round(n * 100) / 100), dir: Math.round(me.dir * 100) / 100, weapon: arms.weapon });
    } else if (match.online && walking && me.out && now - sentAt > 0.2) { sentAt = now; net.send({ t: 'pos', seq: me.seq, p: [me.x, me.y, me.z], dir: 0, weapon: null }); }
    const mine = match.projectiles.find((p) => p.free && p.by === me);
    army.nade.visible = mine?.kind === 'grenade';
    army.bottle.visible = mine?.kind === 'molotov';
    if (mine) { const model = mine.kind === 'grenade' ? army.nade : army.bottle; model.position.set(mine.x, mine.y, mine.z); model.rotation.x += mine.kind === 'molotov' ? dt * 9 : 0; }
    const moving = playing || match.online;
    army.update(match, moving ? dt : 0);
    fleet.update(match, moving ? dt : 0, me.vehicle, vr);
    surroundings(dt, struck, vr);
    const filming = !vr && modes.cinematic(match);
    modes.update(match, dt, now, playing, vr, filming ? modes.film : controls.camera);
    avatar.gun.parent && (avatar.gun.parent.userData.seated = !!me.vehicle);
    const camoOn = wallet().equipped;
    avatar.camo(camoOn);
    me.camo = camoNumber(camoOn);
    const gunAt = match.gunOf?.(me);
    avatar.update(me.team, arms.weapon, [`HEALTH ${Math.ceil(me.hp)}/150`, `ARMOUR ${me.shield}/50`, `WEAPON ${(arms.weapon || 'none').toUpperCase()}`,
      gunAt ? `MOUNTED GUN ${gunAt.reload > 0 ? 'RELOADING ' + Math.ceil(gunAt.reload) + 's' : gunAt.ammo + '/30'}` : `AMMO ${arms.ammoText()}`, `COINS ${state.inv.coins}  CAMO ${wallet().coins}`, ...(special(match.mode) ? modes.lines(match).slice(0, 4) : [...(heading() ? [heading()] : []), ...TEAMS.map(wrist)])], dt, { armour: arms.worn('armour'), helmet: arms.worn('helmet'), scope: arms.worn('scope') });
    wristShop.update(avatar.arms, controls.hands, vr && playing && !me.dead && !me.vehicle);
    if (playing && match.countdown > 0) { showBanner(`LAST TOWER STANDING · ${Math.ceil(match.countdown)}`); bannerTime = 0.4; }
    wristShop.highlight(wristAim.filter((a, i) => a?.over && playing).map((a) => a.button));
    controls.rig.userData.reach = arms.weapon === 'sniper' ? 0.8 : arms.weapon === 'rifle' ? 0.6 : arms.weapon === 'pistol' ? 0.2 : 0;
    flash.material.opacity = shake = Math.max(0, shake - dt);
    flash.visible = shake > 0;
    if (!playing && placeIn > 0 && --placeIn === 0) menu.place(controls.camera, state.screen === 'camos' ? 'camos' : state.screen === 'shop', vr ? controls.rig.rotation.y : null, ahead);
    const reach = []; // how far along each pointer the thing it is on lies
    const hovered = playing ? [] : (vr ? pointers.map((p, i) => { const b = p.aim(); reach[i] = b?.distance; return b; }) : [mouseHit()]);
    const nearShopNow = canShop();
    if (nearShopNow && !openButton.group.visible) {
      openButton.draw({ screen: 'open' });
      const shop = shopHere();
      if (shop) { openButton.group.position.set(shop.x, shop.y + 1.7, shop.z); openButton.group.rotation.y = shop.turn; }
      else {
        const s = STATIONS[match.player.team];
        openButton.group.position.set(s.x, terrain(s.x, s.z) + 1.7, s.z + s.front * 0.6);
        openButton.group.rotation.y = s.front > 0 ? 0 : Math.PI;
      }
    }
    openButton.group.visible = nearShopNow;
    menu.highlight(hovered);
    openButton.highlight(nearShopNow && vr ? pointers.map((p, i) => {
      p.aim(); const b = openButton.hit(menu.ray); if (b) reach[i] = b.distance; return b; }) : []);
    pointers.forEach((p, i) => {
      const wristAt = playing ? wristAim[i] : null;
      if (wristAt?.over) reach[i] = wristAt.distance;
      p.laser.visible = vr && (!playing || nearShopNow || !!wristAt);
      p.laser.scale.z = (reach[i] ?? wristAt?.distance ?? 3) / 3; // the beam stops on what you point at
      p.dot.visible = p.laser.visible && reach[i] !== undefined;
      if (p.dot.visible) p.dot.position.set(0, 0, -reach[i]).applyMatrix4(p.controller.matrixWorld);
    });
    lost = vr && controls.tracked() < 2 ? lost + dt : 0;
    warning.visible = lost > 2;
    if (playing && !vr) {
      const v = match.player.vehicle;
      const mg = match.gunOf?.(match.player);
      const text = v ? `${v.type.toUpperCase()}  health ${Math.ceil(v.hp)}  ${v.type === 'tank' ? 'Molotovs' : 'bombs'} ${v.ammo}  speed ${Math.round(v.speed)}  height ${Math.round(v.y)} | SPACE fire · E get out` : (nearShopNow ? 'PRESS E TO OPEN SHOP | ' : '') + (mg ? `MACHINE GUN ${mg.reload > 0 ? 'RELOADING ' + Math.ceil(mg.reload) + 's' : mg.ammo + '/30'} (fires by itself · click to aim yourself) | ` : '') + guide();
      if ($('hud').textContent !== text) $('hud').textContent = text;
    }
    const zoom = playing && !vr && zooming && hasSight();
    const zoomFov = arms.weapon === 'sniper' ? 8 : 14;
    // desktop only: a shiver from the tank engine. Never in VR, where moving the view causes nausea
    if (playing && !vr && me.vehicle?.type === 'tank') controls.camera.position.y += Math.sin(time * 0.05) * Math.min(0.012, Math.abs(me.vehicle.speed) * 0.002);
    if (playing && !vr && quake > 0) controls.camera.position.x += Math.sin(time * 0.09) * quake * 0.04, controls.camera.position.y += Math.cos(time * 0.11) * quake * 0.04;
    sight.group.visible = zoom;
    if (vr) avatar.scope.render(renderer, scene, controls.camera, zoomFov);
    else if (zoom) sight.render(renderer, scene, zoomFov);
    renderer.render(scene, filming ? modes.film : controls.camera);
  });
  $('status').textContent = '';

  // the ray you aim with: head or mouse on a screen, right controller in VR
  function aimRay() {
    const vr = renderer.xr.isPresenting, hand = controls.hands.find((h) => h.side > 0);
    const from = vr ? controls.rig.localToWorld(hand.local.clone()) : controls.camera.getWorldPosition(new THREE.Vector3());
    return [from, new THREE.Vector3(0, 0, -1).applyQuaternion((vr ? hand.aim : controls.camera).getWorldQuaternion(new THREE.Quaternion()))];
  }
  // show a steering wheel beside a free vehicle; clicking it (not just anywhere) climbs in
  function boarding(input) {
    const me = match.player;
    near = match.vehicles.find((v) => v.team === me.team && !v.dead && !v.driver && Math.hypot(v.x - me.x, v.z - me.z) < 7 && Math.abs(v.y - me.y) < 3);
    fleet.prompt.visible = !!near;
    const press = input.fire && !clicked;
    clicked = input.fire;
    if (!near) return;
    const d = Math.hypot(me.x - near.x, me.z - near.z) || 1, reach = near.type === 'tank' ? 2.6 : 2;
    fleet.prompt.position.set(near.x + (me.x - near.x) / d * reach, near.y + 1.5, near.z + (me.z - near.z) / d * reach);
    fleet.prompt.lookAt(me.x, me.y + 1.6, me.z);
    const [from, dir] = aimRay(), to = fleet.prompt.position.clone().sub(from);
    if (to.addScaledVector(dir, -to.dot(dir)).length() < 0.7) {
      input.fire = false; // aiming at the wheel never shoots
      if (press) {
        const inside = match.enter(me, near); // online the server answers a moment later
        if (inside || match.online) { sfx.play('attach'); fleet.prompt.visible = false; battle.held = true; }
      }
    }
  }
  function driving(dt, v, input) {
    const order = { throttle: input.throttle, yaw: input.look.yaw, pitch: input.look.pitch };
    if (match.online) match.drive(order); else v.input = order;
    if (input.fire) {
      const fired = match.fireVehicle(v, input.look.pitch);
      sfx.play(fired ? (v.type === 'tank' ? 'launch' : 'attach') : 'empty');
      if (fired) challenge(v.type === 'tank' ? 'shells' : 'bombs', 1);
    }
    const kind = v.type === 'tank' ? 'tank' : 'fly';
    if (flying !== v) { flying = v; moved[kind] = 0; }
    moved[kind] += Math.abs(v.speed) * dt;
    if (moved[kind] >= 5) { challenge(kind, Math.round(moved[kind])); moved[kind] = 0; }
    if (input.exit && (v.type === 'tank' || (v.speed < 4 && v.y - terrain(v.x, v.z) < 1.5))) {
      match.leave(match.player);
      const me = match.player;
      if (!match.online) { controls.sit(null); controls.spawn(me); Object.assign(controls.pos, { x: me.x, y: me.y, z: me.z }); }
    }
  }

  function battle(dt, input, alive) {
    const me = match.player, camera = controls.camera;
    clock -= dt;
    if (bannerTime > 0 && (bannerTime -= dt) <= 0 && !match.over) banner.visible = false;
    arms.tick(dt);
    sfx.ambience();
    if ((rumble -= dt) <= 0) { // a distant explosion every 26 to 34 seconds
      rumble = 26 + Math.random() * 8;
      console.debug('[boom] distant explosion', Math.round(performance.now() / 1000));
      backdrop.explosion();
      sfx.play('distant', 0.8);
      if (Math.random() < 0.6) quake = 0.7;
    }
    if (quake > 0) { // shaking a headset view causes nausea, so VR gets a controller rumble
      if (renderer.xr.isPresenting) for (const h of controls.hands) { if (quake === 0.7) h.source?.gamepad?.hapticActuators?.[0]?.pulse?.(0.3, 250); }
      quake -= dt;
    }
    if (alive && !me.vehicle) {
      if (input.scope && arms.toggle('scope')) sfx.play('attach');
      // take the enemy flag: squeeze grip next to it, or press F
      const atFlag = (h) => TEAMS.some((t) => t !== me.team && Math.hypot(h.world.x - match.flags[t].x, h.world.z - match.flags[t].z) < 1.3);
      if (input.grab || controls.hands.some((h) => h.squeeze && h.world && atFlag(h))) match.pickUp(me);
      if (input.swap) { arms.swap(); sfx.play('pickup'); }
      if (match.mounted?.(me) && input.reload) match.reloadGun(me);
      else if (input.reload && !(pulling > 0)) {
        const ok = arms.reload();
        sfx.play(ok ? 'reload' : 'empty');
        if (ok) avatar.play('reload');
      }
      // pistol and grenade need a fresh press; the rifle keeps firing
      const vr = renderer.xr.isPresenting, right = controls.hands.find((h) => h.side > 0);
      if (vr) { // how fast the right hand is moving, for throwing
        const moved = right.grip.position.clone().sub(handLast).multiplyScalar(1 / Math.max(dt, 0.005));
        handSpeed.lerp(moved.applyQuaternion(controls.rig.quaternion), 0.35);
        handLast.copy(right.grip.position);
      }
      mountedWait -= dt;
      // the knife: its own key, a swing of the hand in VR, or the trigger while you hold it
      knifeWait -= dt;
      const swung = vr && arms.weapon === 'knife' && handSpeed.length() > 2.2;
      if (knifeKey || swung) stab(camera);
      knifeKey = false;
      if (match.mounted?.(me) && arms.weapon !== 'knife') { // standing at a bunker gun: it fires itself; you may aim it instead
        held = false;
        if (input.fire && mountedWait <= 0) { mountedWait = 0.75; shoot(camera, 'mounted'); }
      } else if (arms.weapon === 'molotov' && vr) { // hold the trigger to grip it, swing and let go to throw
        if (input.fire && !battle.held) held = true;
        if (held && !input.fire) { held = false; shoot(camera); }
      } else {
        held = false;
        if (input.fire && (arms.weapon === 'rifle' || !battle.held)) shoot(camera);
      }
    }
    battle.held = input.fire;
    if (pulling > 0 && (pulling -= dt) <= 0 && !me.dead) throwGrenade(camera);
    if (!match.online) { match.update(dt); happenings(); }
  }

  // react to what happened in the match
  function happenings() {
    const me = match.player;
    for (const e of match.events.splice(0)) {
      const heard = (range) => 1 - Math.hypot(e.x - me.x, e.z - me.z) / range;
      if (e.type === 'launch') { sfx.play('launch', heard(60), e); continue; }
      if (e.type === 'bomb') { sfx.play('siren', Math.max(0.35, heard(120)), e); continue; }
      if (e.type === 'throw') { sfx.play('grenade', heard(30), e); continue; }
      if (e.type === 'boom') { army.explode(e); sfx.play('boom', heard(90), e); shudder(e); continue; }
      if (e.type === 'molotov') { sfx.play('shatter', heard(40), e); continue; }
      if (e.type === 'mgreload') { sfx.play('reload', Math.max(0, heard(25)), e); continue; }
      if (e.type === 'knife') {
        const who = e.by;
        if (who && who !== me && who.x !== undefined) {
          who.stabUntil = match.clock + 0.45;
          const near = 1 - Math.hypot(who.x - me.x, who.z - me.z) / 18;
          if (near > 0) sfx.play(e.hit ? 'stab' : 'knife', near, who);
        } else if (who === me && e.hit && match.online) sfx.play('stab');
        continue;
      }
      if (e.type === 'shot' && e.mg !== undefined) { // a bunker machine gun
        const s = match.guns[e.mg], q = DDAY_STATIONS[e.mg], from = { x: q.x - 0.9, y: q.y + 1.15, z: q.z };
        if (s) s.yaw = Math.atan2(e.to.x - q.x, e.to.z - q.z);
        army.tracer(from, { x: e.to.x, y: e.to.y + 0.9, z: e.to.z });
        const near = 1 - Math.hypot(from.x - me.x, from.z - me.z) / 90;
        if (near > 0.1) sfx.play('mg', near * 0.5, from);
        continue;
      }
      if (e.type === 'shot' || (e.type === 'gunshot' && e.by !== me)) {
        const bot = e.type === 'shot', from = bot ? e.from : e.by;
        army.tracer(bot ? muzzle(from) : e.from, bot ? { x: e.to.x, y: e.to.y + 1, z: e.to.z } : e.to);
        const near = 1 - Math.hypot(from.x - me.x, from.z - me.z) / 30;
        if (near > 0.1 && clock <= 0) { sfx.play('pistol', near * 0.35, from); clock = 0.12; }
      } else if (e.type === 'hurt') { if (e.unit === me) { sfx.play('hurt'); shake = 0.45; } }
      else if (e.type === 'kill') {
        if (e.by.isPlayer) {
          // offline Camo Coins are counted here; online only the server may
          if (!match.online && match.mode !== 'ZOMBIE') wallets.kill();
          state.inv.coins += 50;
          challenge('kills', 1);
          if (now - sniped < 1.5) challenge('sniper', 1);
        }
        if (e.victim.isPlayer) { showBanner(special(match.mode) ? 'ELIMINATED · you can watch' : 'ELIMINATED - respawning'); bannerTime = 4; }
      } else if (e.type === 'respawn') { if (e.unit === me) { respawn(); banner.visible = false; } }
      else if (e.type === 'supply') { // between rounds: coins, and a pistol that is never left empty
        if (e.unit !== me) continue;
        state.inv.coins += e.coins || 0;
        if (e.ammo) {
          if (!state.inv.owned.pistol) { state.inv.owned.pistol = 1; arms.rounds.pistol = 20; if (arms.weapon === 'knife') arms.weapon = 'pistol'; }
          state.inv.owned.pistolAmmo = Math.max(state.inv.owned.pistolAmmo || 0, 4);
        }
      } else if (e.type === 'zkill') { if (e.unit === me) { state.inv.coins += e.coins; challenge('kills', 1); } }
      else if (e.type === 'dday') { if (e.at === 'aboard' && e.unit === me) controls.spawn(me, -Math.PI / 2); }
      else if (e.type === 'capture') { if (e.by === me) challenge('capture', 1); }
      else if (e.type === 'statueHit') { if (e.by === me) challenge('statue', e.amount); }
      else if (e.type === 'warning') {
        showBanner(e.team === me.team ? `YOUR STATUE IS AT ${e.percent}%!` : `${TEAM[e.team].one} STATUE AT ${e.percent}%`);
        bannerTime = 3.5; sfx.play('siren', e.team === me.team ? 0.8 : 0.35, match.statues[e.team]);
      } else if (e.type === 'eliminated') {
        showBanner(e.team === me.team ? 'YOUR STATUE HAS FALLEN' : `${TEAM[e.team].name} ELIMINATED · ${e.left} LEFT`);
        bannerTime = 5; army.explode(e); sfx.play('boom', 1); shudder(e);
      } else if (e.type === 'flag') { showBanner(e.text); sfx.play('flag'); bannerTime = 3; }
      else if (e.type === 'newmatch') {
        freshKit();
        if (['ddayFinal', 'zResults'].includes(state.screen) && !playing) startPlaying();
        banner.visible = false;
        if (state.screen === 'results') { state.screen = state.online ? 'home' : state.screen; redraw(); }
      } else if (e.type === 'win') {
        showBanner('VICTORY: ' + TEAM[e.team].name + ' WIN!'); bannerTime = 0; sfx.play(e.team === me.team ? 'win' : 'lose');
        if (tower()) showResults();
      }
    }
  }

  // a nearby blast shakes the screen view, or buzzes the controllers in VR
  function shudder(at) {
    const d = Math.hypot(at.x - match.player.x, at.z - match.player.z);
    if (d > 35) return;
    const strength = 1 - d / 35;
    if (renderer.xr.isPresenting) for (const h of controls.hands) h.source?.gamepad?.hapticActuators?.[0]?.pulse?.(strength * 0.6, 160);
    else quake = Math.max(quake, strength * 0.5);
  }

  function throwGrenade(camera) {
    const vr = renderer.xr.isPresenting, hand = controls.hands.find((h) => h.side > 0);
    const from = vr ? controls.rig.localToWorld(hand.local.clone()) : camera.getWorldPosition(new THREE.Vector3());
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion((vr ? hand.aim : camera).getWorldQuaternion(new THREE.Quaternion()));
    match.throwItem(match.player, 'grenade', from, { x: dir.x * 13, y: dir.y * 13 + 3, z: dir.z * 13 });
    challenge('throws', 1);
  }

  function stab(camera) {
    if (knifeWait > 0 || match.countdown > 0 || match.over || match.player.vehicle || (match.mode === 'DDAY' && match.ex.p !== 'battle')) return;
    knifeWait = 0.6;
    const vr = renderer.xr.isPresenting, hand = controls.hands.find((h) => h.side > 0);
    const aim = vr ? hand.aim : camera;
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(aim.getWorldQuaternion(new THREE.Quaternion()));
    avatar.play('stab'); sfx.play('knife');
    if (match.knife(match.player, dir)) sfx.play('stab');
  }

  function shoot(camera, mounted) {
    if (match.countdown > 0 || match.over || (match.mode === 'DDAY' && match.ex.p !== 'battle')) return;
    const kind = mounted || arms.fire();
    if (!kind) return;
    if (kind === 'knife') return stab(camera);
    if (kind === 'empty') return sfx.play('empty');
    if (kind === 'noscope') { showBanner('ATTACH THE SCOPE TO FIRE'); bannerTime = 2; return sfx.play('fail'); }
    const me = match.player, vr = renderer.xr.isPresenting;
    const hand = controls.hands.find((h) => h.side > 0);
    const from = vr ? controls.rig.localToWorld(hand.local.clone()) : camera.getWorldPosition(new THREE.Vector3());
    const aim = vr ? hand.aim : camera;
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(aim.getWorldQuaternion(new THREE.Quaternion()));
    if (kind === 'grenade') { // pin first, then throw
      sfx.play('grenade');
      avatar.play('pin');
      pulling = 0.45;
      return;
    }
    if (kind === 'molotov') {
      sfx.play('grenade');
      const swing = vr && handSpeed.length() > 1.5;
      const v = swing ? handSpeed.clone().multiplyScalar(2.2) : dir.clone().multiplyScalar(12).add(new THREE.Vector3(0, 3, 0));
      if (v.length() > 18) v.setLength(18);
      match.throwItem(me, 'molotov', from, v);
      return challenge('throws', 1);
    }
    if (kind === 'mounted') { // the gun's own ammunition and rate of fire decide
      const end = match.online ? match.gunShot(me, from, dir) : match.shoot(me, from, dir, kind);
      const g = match.gunOf(me);
      if (end && (!match.online || (g && g.ammo > 0 && !(g.reload > 0)))) { sfx.play('mg'); army.tracer(from, end); }
      return;
    }
    sfx.play(kind);
    if (kind === 'sniper') { avatar.play('bolt'); sfx.play('bolt'); sniped = now; }
    if (vr && arms.worn('scope')) avatar.scope.group.getWorldPosition(from);
    const end = match.shoot(me, from, dir, kind);
    if (end) army.tracer(from, end);
  }
}

boot().catch((error) => {
  console.error(error);
  gameFailed(error);
  $('status').textContent = 'The game could not load: ' + error.message;
});
