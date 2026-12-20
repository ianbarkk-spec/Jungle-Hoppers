/** A message pipe. The host talks to every guest; a guest only talks to the host. */
export interface Transport {
  id: string;
  /** host: `to` is a guest id, or null for everyone. guest: always goes to the host. */
  send(to: string | null, data: string): void;
  onData: (from: string, data: string) => void;
  onJoin: (peer: string) => void;
  onLeave: (peer: string) => void;
  close(): void;
}
export const NO_GAME = 'No game found with that code';
const noop = () => {};

/** in-memory host + guests, for tests */
export function pairTransports() {
  const guests = new Map<string, Transport>();
  const host: Transport = {
    id: 'host', onData: noop, onJoin: noop, onLeave: noop, close: noop,
    send(to, data) { if (to === null) for (const g of [...guests.values()]) g.onData('host', data); else guests.get(to)?.onData('host', data); },
  };
  return {
    host,
    join(id: string): Transport {
      const g: Transport = { id, onData: noop, onJoin: noop, onLeave: noop, close() { if (guests.delete(id)) host.onLeave(id); }, send(_to, data) { if (guests.has(id)) host.onData(id, data); } };
      guests.set(id, g);
      host.onJoin(id);
      return g;
    },
    rawGuest(id: string): Transport { return guests.get(id)!; },
    drop(id: string) { if (guests.delete(id)) host.onLeave(id); },
  };
}

type Wire = { kind: 'join' | 'ack' | 'data' | 'leave'; from: string; to: string | null; data?: string };

/** Same-browser transport over BroadcastChannel: used by the automated two-page test (`?transport=local`). */
export class LoopbackTransport implements Transport {
  id: string;
  onData: Transport['onData'] = noop; onJoin: Transport['onJoin'] = noop; onLeave: Transport['onLeave'] = noop;
  private ch: BroadcastChannel;
  private isHost: boolean;
  private peers = new Set<string>();
  private constructor(code: string, id: string, isHost: boolean) {
    this.id = id; this.isHost = isHost;
    this.ch = new BroadcastChannel('jungle-hoppers-' + code);
    this.ch.onmessage = (e) => this.recv(e.data as Wire);
  }
  private recv(w: Wire) {
    if (this.isHost) {
      if (w.kind === 'join') { this.peers.add(w.from); this.ch.postMessage({ kind: 'ack', from: 'host', to: w.from } satisfies Wire); this.onJoin(w.from); }
      else if (w.kind === 'data' && this.peers.has(w.from) && w.data !== undefined) this.onData(w.from, w.data);
      else if (w.kind === 'leave' && this.peers.delete(w.from)) this.onLeave(w.from);
    } else {
      if (w.from !== 'host') return;
      if (w.kind === 'data' && (w.to === null || w.to === this.id) && w.data !== undefined) this.onData('host', w.data);
      else if (w.kind === 'leave') this.onLeave('host');
    }
  }
  send(to: string | null, data: string) { this.ch.postMessage({ kind: 'data', from: this.isHost ? 'host' : this.id, to: this.isHost ? to : 'host', data } satisfies Wire); }
  close() { this.ch.postMessage({ kind: 'leave', from: this.isHost ? 'host' : this.id, to: null } satisfies Wire); this.ch.close(); }

  static host(code: string): LoopbackTransport { return new LoopbackTransport(code, 'host', true); }
  static join(code: string): Promise<LoopbackTransport> {
    return new Promise((resolve, reject) => {
      const id = 'g' + Math.random().toString(36).slice(2, 8);
      const t = new LoopbackTransport(code, id, false);
      const timer = setTimeout(() => { t.ch.close(); reject(new Error(NO_GAME)); }, 1500);
      const prev = t.ch.onmessage!;
      t.ch.onmessage = (e) => {
        const w = e.data as Wire;
        if (w.kind === 'ack' && w.to === id) { clearTimeout(timer); t.ch.onmessage = prev; resolve(t); }
      };
      t.ch.postMessage({ kind: 'join', from: id, to: 'host' } satisfies Wire);
    });
  }
}
