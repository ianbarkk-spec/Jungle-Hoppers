// Real device-to-device transport over WebRTC, using the PeerJS public broker to introduce the devices.
import Peer, { type DataConnection } from 'peerjs';
import { NO_GAME, type Transport } from './transport';

const PREFIX = 'jungle-hoppers-';
const noop = () => {};
export const CODE_TAKEN = 'code-taken';
export const NO_SERVICE = "Can't reach the game service. Check that this device is online.";

export class PeerTransport implements Transport {
  id = '';
  onData: Transport['onData'] = noop; onJoin: Transport['onJoin'] = noop; onLeave: Transport['onLeave'] = noop;
  private peer: Peer;
  private conns = new Map<string, DataConnection>();
  private isHost: boolean;
  private constructor(peer: Peer, isHost: boolean) { this.peer = peer; this.isHost = isHost; }

  private wire(c: DataConnection) {
    this.conns.set(c.peer, c);
    c.on('data', d => { if (typeof d === 'string') this.onData(this.isHost ? c.peer : 'host', d); });
    const gone = () => { if (this.conns.delete(c.peer)) this.onLeave(this.isHost ? c.peer : 'host'); };
    c.on('close', gone); c.on('error', gone);
  }
  send(to: string | null, data: string) {
    if (to === null || !this.isHost) { for (const c of this.conns.values()) if (c.open) c.send(data); }
    else { const c = this.conns.get(to); if (c?.open) c.send(data); }
  }
  close() { try { this.peer.destroy(); } catch { /* already gone */ } this.conns.clear(); }

  /** rejects with CODE_TAKEN if another room already uses this code */
  static host(code: string): Promise<PeerTransport> {
    return new Promise((resolve, reject) => {
      const peer = new Peer(PREFIX + code);
      const t = new PeerTransport(peer, true);
      const timer = setTimeout(() => { t.close(); reject(new Error(NO_SERVICE)); }, 10000);
      peer.on('open', id => { clearTimeout(timer); t.id = id; resolve(t); });
      peer.on('connection', c => { c.on('open', () => { t.wire(c); t.onJoin(c.peer); }); });
      peer.on('error', (e: { type?: string }) => {
        clearTimeout(timer);
        if (e.type === 'unavailable-id') { t.close(); reject(new Error(CODE_TAKEN)); }
        else if (!t.id) { t.close(); reject(new Error(NO_SERVICE)); }
      });
      peer.on('disconnected', () => { try { peer.reconnect(); } catch { /* destroyed */ } });
    });
  }

  static join(code: string): Promise<PeerTransport> {
    return new Promise((resolve, reject) => {
      const peer = new Peer();
      const t = new PeerTransport(peer, false);
      let done = false;
      const fail = (msg: string) => { if (done) return; done = true; clearTimeout(timer); t.close(); reject(new Error(msg)); };
      const timer = setTimeout(() => fail(NO_GAME), 8000);
      peer.on('open', id => {
        t.id = id;
        const c = peer.connect(PREFIX + code, { reliable: true });
        c.on('open', () => { if (done) return; done = true; clearTimeout(timer); t.wire(c); resolve(t); });
        c.on('error', () => fail(NO_GAME));
      });
      peer.on('error', (e: { type?: string }) => fail(e.type === 'peer-unavailable' ? NO_GAME : t.id ? NO_GAME : NO_SERVICE));
    });
  }
}
