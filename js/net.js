// The connection to the multiplayer server. The game works without it: every failure just says so.
import { SERVER_URL } from './config.js';
import { VERSION } from './protocol.js';

export function serverAddress(loc = location) {
  const asked = new URLSearchParams(loc.search).get('server'); // ?server=wss://… for testing
  if (asked && /^wss?:\/\//.test(asked)) return asked;
  if (SERVER_URL) return SERVER_URL;
  return ['localhost', '127.0.0.1'].includes(loc.hostname) ? 'ws://localhost:8787' : '';
}

export function createNet({ onMessage, onStatus, hello = () => ({}) }) {
  let socket = null, queue = [];
  function connect() {
    if (socket && socket.readyState <= 1) return true;
    const url = serverAddress();
    if (!url) { onStatus('No multiplayer server is set up yet.'); return false; }
    onStatus('Connecting… (a sleeping server can take a minute)');
    try { socket = new WebSocket(url); } catch { onStatus('The multiplayer server address is not valid.'); return false; }
    const mine = socket, slow = setTimeout(() => { if (mine.readyState === 0) mine.close(); }, 75000);
    mine.onopen = () => { clearTimeout(slow); onStatus(''); mine.send(JSON.stringify({ t: 'hello', v: VERSION })); mine.send(JSON.stringify(hello())); for (const m of queue.splice(0)) mine.send(m); };
    mine.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch { return; } onMessage(m); };
    mine.onclose = () => { clearTimeout(slow); if (socket !== mine) return; socket = null; queue = []; onStatus('Multiplayer server offline. Single player still works.'); onMessage({ t: 'closed' }); };
    return true;
  }
  function send(message) {
    const text = JSON.stringify(message);
    if (socket?.readyState === 1) socket.send(text); else if (socket?.readyState === 0 && queue.length < 10) queue.push(text);
  }
  return { connect, send, open: () => socket?.readyState === 1 };
}
