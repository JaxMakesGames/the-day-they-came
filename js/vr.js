// The ENTER VR button. Every click shows what happened, on screen and in the console.
const $ = (id) => document.getElementById(id);
let game = null, supported = null, loadError = '', busy = false;

export function say(message) {
  $('vrText').textContent = message;
  $('vrBox').hidden = !message;
}
const limit = (promise, ms) => Promise.race([promise,
  new Promise((_, no) => setTimeout(() => no(new Error('No answer from the browser')), ms))]);

async function check() {
  if (!window.isSecureContext) return 'This page is not secure. On the Quest, open the https:// address shown by start.py.';
  if (!navigator.xr) return 'This browser has no WebXR (navigator.xr is missing). Use the Meta Quest Browser.';
  try {
    supported = await limit(navigator.xr.isSessionSupported('immersive-vr'), 4000);
  } catch (error) {
    console.error('[VR] Support check failed:', error);
    return 'Could not check for VR: ' + error.message;
  }
  return supported ? '' : 'This browser cannot find a VR headset (immersive-vr is not supported).\n\n' +
    'This is normal on a PC with no headset connected. On your Quest 3S, open the https:// address shown by start.py in the Meta Quest Browser.';
}

async function request() {
  busy = true;
  say('Starting VR… If the headset asks for permission, choose Allow.');
  let session;
  try {
    // called straight from the click, as browsers require
    session = await navigator.xr.requestSession('immersive-vr', { requiredFeatures: ['local-floor'] });
    await game.start(session);
    say('');
  } catch (error) {
    console.error('[VR] Could not start the session:', error);
    session?.end().catch(() => {});
    say(`VR did not start.\n${error.name}: ${error.message}`);
  }
  busy = false;
}

export async function enterVR() {
  console.log('[VR] Enter VR clicked', { secure: window.isSecureContext, hasXR: !!navigator.xr, supported, gameReady: !!game });
  if (busy) return say('VR is already starting. Check the headset for a permission request.');
  if (loadError) return say('VR cannot start because the game did not load:\n' + loadError);
  if (!game) return say('The game is still loading. Try again in a moment.');
  if (supported) return request();
  say('Checking for VR…');
  const problem = await check(); // a headset may have been connected since the page opened
  if (problem) console.warn('[VR] ' + problem);
  say(problem || 'VR is now available. Press ENTER VR again.');
}

export function gameReady(start) {
  game = { start };
  check().then((problem) => {
    const report = `Secure page: ${window.isSecureContext ? 'yes' : 'no'} · WebXR: ${navigator.xr ? 'yes' : 'no'} · immersive-vr: ${problem ? 'not available' : 'available'}`;
    console.log('[VR] ' + report);
    $('status').textContent = report;
  });
}
export function gameFailed(error) { loadError = error.message; }
$('vr').addEventListener('click', enterVR);
$('vrOk').addEventListener('click', () => say(''));
