// What the game does differently in D-Day and Zombie Apocalypse: the opening film, results, the panel of
// numbers, music and sounds. It follows the match's round and phase, so it behaves the same online and offline.
import * as THREE from 'three';
import * as sfx from './sfx.js';
import { music, stinger } from './music.js';
import { createModeView } from './modeView.js';
import { label } from './menu3d.js';
import { INFO, special } from './menuData.js';
import { TEAM } from './teams.js';
import { ALLIANCE_NAME, TIMES, ROUNDS, allianceOf, warmDDay } from './dday.js';
import { TYPES, tierOf, warmZombie } from './zombie.js';
import { OX, boatAt } from './ddayMap.js';

const clockText = (s) => `${Math.floor(Math.ceil(s) / 60)}:${String(Math.ceil(s) % 60).padStart(2, '0')}`;
const PHASE = { wait: 'WAITING FOR PLAYERS', intro: 'D-DAY', ship: 'PREPARE', board: 'BOARD THE BOATS', crossing: 'LANDING IN', battle: 'TIME LEFT', results: 'ROUND OVER', final: 'BATTLE OVER' };

export function createModeGame({ scene, controls, renderer, storage, results, resume, banner }) {
  const view = createModeView(scene);
  const film = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.3, 900);
  const card = document.createElement('div'); card.id = 'cine'; card.hidden = true; document.body.append(card);
  let panel = null, panelText = '', skipped = 0, seen = '', beeped = -1, voiceIn = 0, watching = null;
  const voices = new Map(); // what each zombie was last doing, to catch the moment it changes
  const eye = { x: 0, y: 0, z: 0, fx: 0, fz: -1 }, forward = new THREE.Vector3();

  const cinematic = (match) => match.mode === 'DDAY' && match.ex.p === 'intro' && skipped !== match;
  const riding = (match) => match.mode === 'DDAY' && (match.ex.p === 'board' || match.ex.p === 'crossing') && !!match.ex.seats[match.player.id] && !match.player.out;

  // round and phase changes
  function follow(match, playing) {
    const ex = match.ex, key = `${ex.p}:${ex.r}`, mine = match.player.team;
    if (watching !== match) { watching = match; seen = ''; voices.clear(); }
    if (key === seen) return;
    const first = !seen;
    seen = key; beeped = -1;
    if (match.mode === 'DDAY') {
      if (ex.p === 'intro') skipped = null;
      if (ex.p === 'ship' && ex.r > 1) { stinger('transition'); resume(); }
      if (ex.p === 'board') { sfx.play('shiphorn'); sfx.play('go'); }
      if (ex.p === 'crossing') sfx.play('shiphorn', 0.6);
      if (ex.p === 'battle') { sfx.play('ramp'); stinger('transition'); }
      if (ex.p === 'results' && ex.result) {
        const r = ex.result;
        stinger(r.winner === allianceOf(mine) ? 'victory' : 'defeat');
        results('ddayRound', { r: r.r, winnerName: ALLIANCE_NAME[r.winner], wins: ex.wins, teams: r.teams, bots: r.bots, players: r.players, note: r.r < ROUNDS ? 'The next round starts in a few seconds.' : 'The final result is next.' });
      }
      if (ex.p === 'final' && ex.final) {
        const f = ex.final;
        stinger(!f.winner || f.winner === allianceOf(mine) ? 'victory' : 'defeat');
        results('ddayFinal', { title: !f.winner ? 'DRAW' : f.winner === allianceOf(mine) ? 'VICTORY!' : 'DEFEAT', winnerName: f.winner ? `${ALLIANCE_NAME[f.winner]} WIN THE BATTLE` : 'NEITHER SIDE TAKES THE DAY',
          wins: f.wins, kills: f.kills, players: [...(ex.result?.players || [])].sort((a, b) => b[4] - a[4]), note: '' });
      }
      if ((ex.p === 'intro' || ex.p === 'ship') && seen.startsWith('intro') && !first) resume(); // PLAY AGAIN from elsewhere
    } else {
      if (ex.p === 'prep' && ex.r > 1) { stinger('transition'); resume(); }
      if (ex.p === 'prep' && ex.r === 1 && !first) resume();
      if (ex.p === 'wave') sfx.play('brute', 0.7);
      if (ex.p === 'over' && ex.final) {
        stinger('defeat');
        let best = ex.best;
        try {
          const old = JSON.parse(storage.getItem('tdtc-zombie-best'));
          if (old && (old.round > best.round || (old.round === best.round && old.kills > best.kills))) best = old;
          storage.setItem('tdtc-zombie-best', JSON.stringify(best));
        } catch {}
        results('zResults', { round: ex.final.round, kills: ex.final.kills, time: ex.final.time, stats: [...ex.stats].sort((a, b) => b[2] - a[2]), helpers: ex.helpers, best, note: '' });
      }
    }
  }

  function beeps(match) {
    const ex = match.ex, count = Math.ceil(ex.t);
    const from = match.mode === 'DDAY' ? (ex.p === 'ship' ? 10 : ex.p === 'crossing' ? 3 : 0) : ex.p === 'prep' ? 5 : 0;
    if (count > 0 && count <= from && count !== beeped) { beeped = count; sfx.play('beep'); }
  }
  function groans(match, dt) {
    const near = [];
    for (const z of match.zombies) {
      const was = voices.get(z.id) || {}, d = Math.hypot(z.x - eye.x, z.z - eye.z), loud = Math.max(0, 1 - d / 34);
      if (z.swing > 0 && !was.swing) sfx.play('swipe', loud, z);
      if (z.dead && !was.dead) sfx.play('splat', loud, z);
      voices.set(z.id, { swing: z.swing > 0, dead: !!z.dead });
      if (!z.dead && loud > 0.05) near.push([z, loud]);
    }
    if (voices.size > 200) voices.clear();
    if ((voiceIn -= dt) <= 0 && near.length) {
      voiceIn = 0.35 + Math.random() * (6 / (near.length + 4));
      const [z, loud] = near[Math.floor(Math.random() * near.length)];
      sfx.play(TYPES[z.type].name.toLowerCase(), loud * 0.9, z);
    }
  }

  function overlay(match, vr) {
    const on = cinematic(match), ex = match.ex;
    const att = on ? ALLIANCE_NAME[ex.att] : '', def = on ? ALLIANCE_NAME[ex.att === 'A' ? 'B' : 'A'] : '';
    card.hidden = !on || vr;
    const html = on ? `<h1>D-DAY</h1><p>ATTACKING: <b>${att}</b></p><p>DEFENDING: <b>${def}</b></p><small>Click or press Space to skip</small>` : '';
    if (card.dataset.html !== html) card.innerHTML = card.dataset.html = html;
    const text = on && vr ? `${att}|${def}` : '';
    if (text === panelText) return;
    panelText = text;
    if (panel) { controls.camera.remove(panel); panel.material.map.dispose(); panel = null; }
    if (text) {
      panel = label(['D-DAY', `ATTACKING: ${att}`, `DEFENDING: ${def}`, 'Pull a trigger to skip'], 1.6, 0.62, 44, 'rgba(8,14,18,.86)', 32);
      panel.position.set(0, 0.12, -2); controls.camera.add(panel);
    }
  }
  // the opening shots: over the ship, out towards the coast, then up to the bunkers
  const SHOTS = [[[-232, 30, 58], [-182, 6, 0]], [[-176, 16, -46], [-150, 2, 0]], [[-70, 9, 26], [10, 2, 0]], [[-6, 22, -14], [76, 5, 6]]];
  function roll(match) {
    const k = Math.min(0.999, 1 - match.ex.t / TIMES.intro) * (SHOTS.length - 1), i = Math.floor(k), f = k - i, e = f * f * (3 - 2 * f);
    const at = (n) => SHOTS[i][n].map((v, j) => v + (SHOTS[i + 1][n][j] - v) * e);
    const [px, py, pz] = at(0), [tx, ty, tz] = at(1);
    film.aspect = controls.camera.aspect; film.updateProjectionMatrix();
    film.position.set(OX + px, py, pz); film.lookAt(OX + tx, ty, tz); film.updateMatrixWorld();
  }

  // the words for the panel on screen and the wrist
  function lines(match) {
    const ex = match.ex, me = match.player;
    if (match.mode === 'DDAY') {
      const count = (side) => Object.entries(ex.alive || {}).reduce((n, [t, v]) => n + (allianceOf(t) === side ? v : 0), 0);
      const timed = ['intro', 'ship', 'board', 'crossing', 'battle'].includes(ex.p);
      return [`ROUND ${ex.r || 1}/${ROUNDS} · ${PHASE[ex.p]}${timed ? ' ' + clockText(ex.t) : ''}`,
        me.out ? 'YOU ARE OUT · watch until next round' : match.mounted(me) ? 'MOUNTED GUN READY' : `YOU ${allianceOf(me.team) === ex.att ? 'ATTACK' : 'DEFEND'}`,
        `GORILLAS+BABOONS  ${count('A')} left · ${ex.wins.A} won`, `SPRIGS+APES  ${count('B')} left · ${ex.wins.B} won`];
    }
    const up = match.units.filter((u) => !u.out).length, row = ex.stats.find((s) => s[1] === me.team && (match.online ? s[0] === me.name : true));
    return [`ROUND ${ex.r || 1} · ${tierOf(ex.r || 1)}`, ex.p === 'prep' ? `NEXT WAVE IN ${Math.ceil(ex.t)}` : ex.p === 'wait' ? 'WAITING' : `ZOMBIES LEFT ${ex.left}`,
      `SURVIVORS STANDING ${up}/${match.units.length}`, me.out ? 'YOU ARE DOWN · back next round' : `ZOMBIES DOWN ${ex.kills}`,
      ...(ex.p === 'prep' && ex.last ? [`ROUND ${ex.last.r}: ${ex.last.kills} down · ${ex.last.up}/${ex.last.of} stood`] : []), ...(row ? [`YOUR ZOMBIES ${row[2]}`] : [])];
  }

  return {
    view, cinematic, riding, film, lines,
    sky: (match) => view.sky(match),
    skip(match) { if (!cinematic(match)) return false; skipped = match; return true; },
    // build a map before it is needed, so the wait happens on the loading screen
    prepare(mode) { view.prepare(mode); (mode === 'DDAY' ? warmDDay : warmZombie)(); },
    hint: (mode) => INFO[mode]?.loading,
    spectating: (match) => match.mode === 'DDAY' ? 'ELIMINATED · WASD move and watch · next round brings you back · Esc menu' : 'YOU ARE DOWN · WASD move and watch · Esc menu',
    // every frame. playing = not in a menu
    update(match, dt, time, playing, vr, camera) {
      camera.getWorldPosition(forward); eye.x = forward.x; eye.y = forward.y; eye.z = forward.z;
      camera.getWorldDirection(forward); eye.fx = forward.x; eye.fz = forward.z;
      view.update(match, time, eye, vr);
      if (!special(match.mode)) { music(null); sfx.modeAmbience(0, 0, 0); card.hidden = true; if (panel) { controls.camera.remove(panel); panel = null; panelText = ''; } return; }
      follow(match, playing);
      beeps(match);
      overlay(match, vr);
      if (cinematic(match)) roll(match);
      const ex = match.ex;
      if (match.mode === 'DDAY') {
        music(['intro', 'ship', 'board', 'crossing'].includes(ex.p) ? 'dday' : ex.p === 'battle' ? 'battle' : null);
        const boat = ex.p === 'crossing' ? boatAt(1, 1 - ex.t / TIMES.crossing) : null;
        sfx.modeAmbience(eye.x < OX + 20 ? 1 : 0.35, eye.x < OX - 160 ? 1 : 0, boat ? Math.max(riding(match) ? 1 : 0, 1 - Math.hypot(boat.x - eye.x, boat.z - eye.z) / 80) : 0);
      } else {
        music(ex.p === 'wave' ? 'wave' : ex.p === 'over' ? null : 'zombie');
        sfx.modeAmbience(0, 0, 0);
        groans(match, dt);
      }
    }
  };
}
