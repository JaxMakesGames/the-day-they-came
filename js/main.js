import { enterVR, gameReady, gameFailed } from './vr.js';

const $ = (id) => document.getElementById(id);

async function boot() {
  const THREE = await import('three');
  const { createScene } = await import('./scene.js');
  const { createControls } = await import('./controls.js');
  const { nearShop, STATIONS, BASES, terrain, floorAt, touching, campfires } = await import('./world.js');
  const { addStations } = await import('./stations.js');
  const { createMatch, canSee, muzzle, TARGET, CAPTURES } = await import('./bots.js');
  const { createArms, GUNS } = await import('./combat.js');
  const { createAvatar, createArmy } = await import('./actors.js');
  const { createSight } = await import('./scope.js');
  const { createWristShop } = await import('./wristShop.js');
  const sfx = await import('./sfx.js');
  const { createAtmosphere } = await import('./atmosphere.js');
  const { newInventory, summary } = await import('./shop.js');
  const { createMenu, label } = await import('./menu3d.js');
  const { press, defaults } = await import('./menuData.js');

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.setSize(innerWidth, innerHeight);
  renderer.xr.enabled = true;
  renderer.xr.setReferenceSpaceType('local-floor');
  document.body.prepend(renderer.domElement);
  const canvas = renderer.domElement;

  let saved = {};
  try { saved = JSON.parse(localStorage.getItem('tdtc-settings')) || {}; } catch {}
  const state = { screen: 'home', team: null, settings: { ...defaults, ...saved } };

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
  const { enter, leave, fire, damage, restock } = await import('./vehicles.js');
  const fleet = createFleetView(scene, controls.rig);
  let near = null, clicked = false;
  const atmosphere = createAtmosphere(scene);
  const vignette = document.createElement('div'); vignette.id = 'vignette'; renderer.domElement.after(vignette); // darkened screen edges (not in VR)
  const eyeAt = new THREE.Vector3(), eyeForward = new THREE.Vector3(), eyeUp = new THREE.Vector3(), eyeTurn = new THREE.Quaternion();
  const surroundings = (dt, struck, vr) => { // effects and sound that follow your head
    controls.camera.getWorldPosition(eyeAt); controls.camera.getWorldQuaternion(eyeTurn);
    eyeForward.set(0, 0, -1).applyQuaternion(eyeTurn); eyeUp.set(0, 1, 0).applyQuaternion(eyeTurn);
    sfx.listen(eyeAt, eyeForward, eyeUp);
    const facing = Math.atan2(-eyeForward.x, -eyeForward.z);
    atmosphere.update(dt, match, eyeAt, vr, facing);
    army.tags(match, eyeAt, facing);
    scoreboard();
    if (struck) sfx.lightning();
    sfx.environment(dt, [...match.fires, ...campfires]);
    sfx.vehicleAudio(match.vehicles, match.player.vehicle, playing);
  };
  let bannerTime = 0, match, arms, grenade = null, pulling = 0, bottle = null, shake = 0, clock = 0;
  function newMatch(side) { // choosing a team starts a fresh battle
    match = createMatch(side, Math.random, state.settings.mode);
    state.inv = newInventory();
    arms = createArms(state.inv, match.player);
    bottle = null; army.bottle.visible = false;
    respawn();
  }
  const tally = (t) => `${TEAM[t].name} ${match.mode === 'FLAG' ? match.caps[t] + '/' + CAPTURES + ' flags' : match.score[t] + '/' + TARGET}`;
  const flagState = (t) => {
    const f = match.flags[t];
    return f.carrier ? (f.carrier.isPlayer ? 'YOU HAVE IT' : 'taken by ' + TEAM[f.carrier.team].name) : f.home ? 'at base' : 'dropped';
  };
  const wrist = (t) => tally(t) + (match.mode === 'FLAG' && !match.flags[t].home ? (match.flags[t].carrier ? ' · TAKEN' : ' · DROPPED') : '');
  // score and flag panel for screens (the headset shows the same on your wrist)
  const board = document.createElement('div'); board.id = 'scores'; renderer.domElement.after(board);
  let boardText = '';
  const scoreboard = () => {
    const html = TEAMS.map((t) => `<div style="border-color:${TEAM[t].css}"><i style="background:${TEAM[t].css}"></i><b>${tally(t)}${t === match.player.team ? ' (you)' : ''}</b>` +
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
    controls.spawn(p, BASES[p.team].yaw);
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
  let playing = false, placeIn = 2, lost = 0;
  newMatch('gorillas');
  addStations(scene);
  const openButton = createMenu(scene); // floating OPEN SHOP button at your team's counter
  const warning = label(['CONTROLLERS NOT TRACKED', 'Turn on both controllers'], 0.9, 0.25, 40, '#8c2a1e', 30);
  warning.position.set(0, 0, -1.2);
  warning.visible = false;
  controls.camera.add(warning);
  const guide = () => `WASD move · Space jump · Click fire · R reload · Q weapon · E shop · Esc menu | HP ${match.player.hp} Shield ${match.player.shield} · ${arms.weapon || 'no weapon'} ${arms.ammoText()} · F flag · V scope · Coins ${state.inv.coins}`;
  const canShop = () => playing && !match.player.dead && nearShop(controls.pos, state.team);
  function openShop() {
    playing = false;
    sfx.play('open');
    state.screen = 'shop'; state.message = '';
    const mine = (type) => match.vehicles.filter((v) => v.team === match.player.team && v.type === type).map((v) => v.ammo).join(' / ');
    state.load = `Tank Molotovs ${mine('tank')}    Jet bombs ${mine('plane')}`;
    menu.draw(state);
    menu.group.visible = true;
    controls.level();
    placeIn = 2;
    $('hud').textContent = 'Click BUY or CLOSE SHOP';
    document.exitPointerLock?.();
  }

  const lock = () => canvas.requestPointerLock?.()?.catch?.(() => {});

  function openMenu() {
    playing = false;
    state.screen = 'home';
    state.inVR = renderer.xr.isPresenting;
    menu.draw(state);
    menu.group.visible = true;
    controls.level();
    placeIn = 2; // wait for headset tracking before placing
    $('hud').textContent = '';
    document.exitPointerLock?.();
  }
  function startPlaying() {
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
  function select(button) {
    sfx.unlock();
    sfx.play('click');
    const id = button.button.userData.id;
    if (id === 'vr') return enterVR();
    if (id === 'open') return openShop();
    if (id === 'close') return startPlaying();
    if (id.startsWith('wear:')) {
      const ok = arms.toggle(id.slice(5));
      state.message = ok ? '' : 'Buy it first.';
      sfx.play(ok ? 'attach' : 'fail');
      return menu.draw(state);
    }
    if (id.startsWith('buy:')) {
      const item = id.slice(4);
      if (item === 'tankAmmo' || item === 'planeBombs') {
        const before = state.inv.coins;
        state.message = restock(match, state.inv, item === 'tankAmmo' ? 'tank' : 'plane', match.player.team, item === 'tankAmmo' ? 150 : 200);
        sfx.play(state.inv.coins < before ? 'buy' : 'fail');
        return menu.draw(state);
      }
      const result = arms.purchase(item, performance.now() / 1000);
      state.message = result.ok ? result.message + (GUNS[item] || item === 'grenade' || item === 'molotov' ? ' It is in your right hand.' : '') : result.message;
      sfx.play(result.ok ? 'buy' : 'fail');
      if (result.ok) sfx.play('pickup');
      return menu.draw(state);
    }
    const action = press(state, id);
    try { localStorage.setItem('tdtc-settings', JSON.stringify(state.settings)); } catch {}
    if (action?.startsWith('spawn') || (id === 'mode' && state.team)) { newMatch(state.team || 'gorillas'); placeIn = 2; }
    sfx.setVolume(state.settings.sound);
    if (action === 'play' || action === 'spawn-play') return startPlaying();
    if (action === 'exit') {
      renderer.xr.getSession()?.end();
      $('goodbye').hidden = false;
      return;
    }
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
      if (playing && pointer.over >= 0.12 && wristShop.aim(controller, controls.hands[i].side)?.over) { sfx.play('click'); return openShop(); }
      const b = (!playing && aim()) || (aim(), openButton.group.visible && openButton.hit(menu.ray)); if (b) select(b); });
    return Object.assign(pointer, { aim });
  });

  // Screen: point and click with the mouse
  const mouse = new THREE.Vector2(9, 9);
  const mouseHit = () => { menu.ray.setFromCamera(mouse, controls.camera); return menu.hit(menu.ray); };
  const setMouse = (e) => mouse.set(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2);
  canvas.addEventListener('pointermove', setMouse);
  canvas.addEventListener('click', (e) => {
    if (playing) return canShop() && !document.pointerLockElement ? openShop() : lock();
    setMouse(e);
    const b = mouseHit();
    if (b) select(b);
  });
  addEventListener('keydown', (e) => { if (e.code === 'Escape' && (playing || state.screen === 'shop')) openMenu();
    if (e.code === 'KeyE' && canShop()) openShop(); });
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
  let last = 0;
  renderer.setAnimationLoop((time) => {
    const dt = Math.min(0.05, (time - last) / 1000 || 0);
    last = time;
    const struck = update(time, match.player, renderer.xr.isPresenting);
    const vr = renderer.xr.isPresenting;
    const me = match.player, alive = playing && !me.dead;
    const v = me.vehicle;
    controls.sit(v && alive ? { x: v.x, y: v.y + (v.type === 'tank' ? 3.6 : 3.1), z: v.z } : null);
    const input = v && alive ? controls.drive(dt) : controls.update(dt, alive);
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
    if (input.menu && (playing || state.screen === 'shop')) openMenu();
    if (!me.vehicle) Object.assign(me, { x: controls.pos.x, y: controls.pos.y, z: controls.pos.z });
    if (playing) battle(dt, input, alive);
    army.update(match, playing ? dt : 0);
    fleet.update(match, playing ? dt : 0, me.vehicle, vr);
    surroundings(dt, struck, vr);
    avatar.gun.parent && (avatar.gun.parent.userData.seated = !!me.vehicle);
    avatar.update(me.team, arms.weapon, [`HEALTH ${me.hp}/150`, `ARMOUR ${me.shield}/50`, `WEAPON ${(arms.weapon || 'none').toUpperCase()}`,
      `AMMO ${arms.ammoText()}`, ...TEAMS.map(wrist)], dt, { armour: arms.worn('armour'), helmet: arms.worn('helmet'), scope: arms.worn('scope') });
    wristShop.update(avatar.arms, controls.hands, vr && playing && !me.dead && !me.vehicle);
    wristShop.highlight(wristAim.filter((a, i) => a?.over && playing).map((a) => a.button));
    controls.rig.userData.reach = arms.weapon === 'sniper' ? 0.8 : arms.weapon === 'rifle' ? 0.6 : arms.weapon === 'pistol' ? 0.2 : 0;
    flash.material.opacity = shake = Math.max(0, shake - dt);
    flash.visible = shake > 0;
    if (!playing && placeIn > 0 && --placeIn === 0) menu.place(controls.camera, state.screen === 'shop', vr ? controls.rig.rotation.y : null, ahead);
    const reach = []; // how far along each pointer the thing it is on lies
    const hovered = playing ? [] : (vr ? pointers.map((p, i) => { const b = p.aim(); reach[i] = b?.distance; return b; }) : [mouseHit()]);
    const nearShopNow = canShop();
    if (nearShopNow && !openButton.group.visible) {
      const s = STATIONS[state.team];
      openButton.draw({ screen: 'open' });
      openButton.group.position.set(s.x, terrain(s.x, s.z) + 1.7, s.z + s.front * 0.6);
      openButton.group.rotation.y = s.front > 0 ? 0 : Math.PI;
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
      const text = v ? `${v.type.toUpperCase()}  health ${Math.ceil(v.hp)}  ${v.type === 'tank' ? 'Molotovs' : 'bombs'} ${v.ammo}  speed ${Math.round(v.speed)}  height ${Math.round(v.y)} | SPACE fire · E get out` : (nearShopNow ? 'PRESS E TO OPEN SHOP | ' : '') + guide();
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
    renderer.render(scene, controls.camera);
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
      if (press && enter(match, me, near)) { sfx.play('attach'); fleet.prompt.visible = false; battle.held = true; }
    }
  }
  function driving(dt, v, input) {
    v.input = { throttle: input.throttle, yaw: input.look.yaw, pitch: input.look.pitch };
    if (input.fire) sfx.play(fire(match, v, input.look.pitch) ? (v.type === 'tank' ? 'launch' : 'attach') : 'empty');
    if (input.exit && (v.type === 'tank' || (v.speed < 4 && v.y - terrain(v.x, v.z) < 1.5))) {
      leave(v); const me = match.player;
      controls.sit(null); controls.spawn(me); Object.assign(controls.pos, { x: me.x, y: me.y, z: me.z });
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
      if (input.reload && !(pulling > 0)) {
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
      if (arms.weapon === 'molotov' && vr) { // hold the trigger to grip it, swing and let go to throw
        if (input.fire && !battle.held) held = true;
        if (held && !input.fire) { held = false; shoot(camera); }
      } else {
        held = false;
        if (input.fire && (arms.weapon === 'rifle' || !battle.held)) shoot(camera);
      }
    }
    battle.held = input.fire;
    if (pulling > 0 && (pulling -= dt) <= 0 && !me.dead) throwGrenade(camera);
    if (grenade) {
      grenade.vy -= 12 * dt;
      grenade.x += grenade.vx * dt; grenade.y += grenade.vy * dt; grenade.z += grenade.vz * dt;
      const floor = floorAt(grenade.x, grenade.z, grenade.y) + 0.12;
      if (grenade.y < floor) { grenade.y = floor; grenade.vx *= 0.5; grenade.vz *= 0.5; grenade.vy = 0; }
      army.nade.position.set(grenade.x, grenade.y, grenade.z);
      if ((grenade.fuse -= dt) <= 0) {
        for (const u of match.units) if (Math.hypot(u.x - grenade.x, u.y - grenade.y, u.z - grenade.z) < 5) match.hurt(u, 110, me);
        army.explode(grenade);
        sfx.play('boom', 1 - Math.hypot(me.x - grenade.x, me.z - grenade.z) / 60, grenade);
        shudder(grenade);
        grenade = null; army.nade.visible = false;
      }
    }
    if (bottle) {
      bottle.vy -= 12 * dt;
      bottle.x += bottle.vx * dt; bottle.y += bottle.vy * dt; bottle.z += bottle.vz * dt;
      army.bottle.position.set(bottle.x, bottle.y, bottle.z); army.bottle.rotation.x += dt * 9;
      const ground = floorAt(bottle.x, bottle.z, bottle.y - 0.2);
      bottle.life -= dt;
      if (bottle.y <= ground + 0.1 || bottle.life <= 0 || touching(bottle.x, bottle.y, bottle.z)) {
        // nothing burns outside the map or in the sea
        if (bottle.x < 28 && match.addFire(bottle.x, floorAt(bottle.x, bottle.z, bottle.y), bottle.z, me))
          sfx.play('shatter', 1 - Math.hypot(me.x - bottle.x, me.z - bottle.z) / 50, bottle);
        bottle = null; army.bottle.visible = false;
      }
    }
    match.update(dt);
    for (const e of match.events.splice(0)) {
      const heard = (range) => 1 - Math.hypot(e.x - me.x, e.z - me.z) / range;
      if (e.type === 'launch') { sfx.play('launch', heard(60), e); continue; }
      if (e.type === 'bomb') { sfx.play('siren', Math.max(0.35, heard(120)), e); continue; }
      if (e.type === 'throw') { sfx.play('grenade', heard(30), e); continue; }
      if (e.type === 'boom') { army.explode(e); sfx.play('boom', heard(90), e); shudder(e); continue; }
      if (e.type === 'molotov') { sfx.play('shatter', heard(40), e); continue; }
      if (e.type === 'shot') {
        army.tracer(muzzle(e.from), { x: e.to.x, y: e.to.y + 1, z: e.to.z });
        const near = 1 - Math.hypot(e.from.x - me.x, e.from.z - me.z) / 30;
        if (near > 0.1 && clock <= 0) { sfx.play('pistol', near * 0.35, e.from); clock = 0.12; }
      } else if (e.type === 'hurt') { sfx.play('hurt'); shake = 0.45; }
      else if (e.type === 'kill') {
        if (e.by.isPlayer) state.inv.coins += 50;
        if (e.victim.isPlayer) showBanner('ELIMINATED - respawning');
      } else if (e.type === 'respawn') { respawn(); banner.visible = false; }
      else if (e.type === 'flag') { showBanner(e.text); sfx.play('flag'); bannerTime = 3; }
      else if (e.type === 'newmatch') { state.inv = newInventory(); arms = createArms(state.inv, me); }
      else { showBanner('VICTORY: ' + TEAM[e.team].name + ' WIN!'); bannerTime = 0; sfx.play(e.team === me.team ? 'win' : 'lose'); }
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
    grenade = { x: from.x, y: from.y, z: from.z, vx: dir.x * 13, vy: dir.y * 13 + 3, vz: dir.z * 13, fuse: 2 };
    army.nade.visible = true;
  }

  function shoot(camera) {
    const kind = arms.fire();
    if (!kind) return;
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
      bottle = { x: from.x, y: from.y, z: from.z, vx: v.x, vy: v.y, vz: v.z, life: 4 };
      army.bottle.visible = true;
      return;
    }
    sfx.play(kind);
    if (kind === 'sniper') { avatar.play('bolt'); sfx.play('bolt'); }
    if (vr && arms.worn('scope')) avatar.scope.group.getWorldPosition(from);
    let best = null, range = GUNS[kind].range;
    for (const u of match.units) {
      if (u.dead || u.team === me.team) continue;
      const c = new THREE.Vector3(u.x, u.y + 0.95, u.z).sub(from), t = c.dot(dir);
      if (t > 0 && t < range && c.addScaledVector(dir, -t).length() < 0.65) { best = u; range = t; }
    }
    // the ray test uses eye-to-target cover, so you can't shoot through bunkers
    if (best && !canSee(me, best)) best = null;
    for (const v of match.vehicles) { // vehicles are tough: a hit does little
      if (v.dead || v.team === me.team) continue;
      const c = new THREE.Vector3(v.x, v.y + 1.6, v.z).sub(from), t = c.dot(dir);
      if (t > 0 && t < range && c.addScaledVector(dir, -t).length() < 2.4) { damage(match, v, Math.min(30, GUNS[kind].damage), me); best = null; range = t; break; }
    }
    const end = dir.clone().multiplyScalar(best ? range : 40).add(from);
    army.tracer(from, end);
    if (best) match.hurt(best, GUNS[kind].damage, me);
  }
}

boot().catch((error) => {
  console.error(error);
  gameFailed(error);
  $('status').textContent = 'The game could not load: ' + error.message;
});
