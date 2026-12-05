const MAX_PLAYERS = 60;
const num = v => (typeof v === 'number' && isFinite(v) && Math.abs(v) < 1e5) ? Math.round(v * 100) / 100 : null;
const str = (v, n) => typeof v === 'string' ? v.slice(0, n) : '';

export class World {
  constructor(state, env) { this.state = state; }

  async fetch(req) {
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('Polygon world OK');
    const socks = this.state.getWebSockets();
    if (socks.length >= MAX_PLAYERS) return new Response('Full', { status: 503 });
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.state.acceptWebSocket(server);
    const peers = [];
    for (const ws of socks) { const a = ws.deserializeAttachment(); if (a && a.x != null) peers.push(a); }
    server.send(JSON.stringify({ t: 'snap', peers }));
    return new Response(null, { status: 101, webSocket: client });
  }

  others(ws, text) {
    for (const s of this.state.getWebSockets()) if (s !== ws) { try { s.send(text); } catch (e) {} }
  }

  webSocketMessage(ws, msg) {
    if (typeof msg !== 'string' || msg.length > 500) return;
    let d; try { d = JSON.parse(msg); } catch (e) { return; }
    if (!d || typeof d !== 'object') return;
    const prev = ws.deserializeAttachment() || {};
    if (d.t === 'pos') {
      const x = num(d.x), y = num(d.y), z = num(d.z);
      const u = str(d.u, 64) || prev.u || '';
      if (!u) return;
      if (x === null || y === null || z === null) {
        ws.serializeAttachment({ u });
        this.others(ws, JSON.stringify({ t: 'bye', u }));
        return;
      }
      const a = { u, x, y, z, r: num(d.r) ?? 0, n: str(d.n, 16), c: Math.max(0, Math.min(0xffffff, d.c | 0)) };
      ws.serializeAttachment(a);
      this.others(ws, JSON.stringify({ t: 'pos', p: a }));
    } else if (d.t === 'shot' && prev.u) {
      const p = { u: prev.u, x: num(d.x), y: num(d.y), z: num(d.z), dx: num(d.dx), dy: num(d.dy), dz: num(d.dz) };
      if ([p.x, p.y, p.z, p.dx, p.dy, p.dz].some(v => v === null)) return;
      this.others(ws, JSON.stringify({ t: 'shot', p }));
    }
  }

  webSocketClose(ws) {
    const a = ws.deserializeAttachment();
    if (a && a.u) this.others(ws, JSON.stringify({ t: 'bye', u: a.u }));
    try { ws.close(); } catch (e) {}
  }
  webSocketError(ws) { this.webSocketClose(ws); }
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname === '/ws') {
      const id = env.WORLD.idFromName('main');
      return env.WORLD.get(id).fetch(req);
    }
    return new Response('Polygon server OK');
  }
};
