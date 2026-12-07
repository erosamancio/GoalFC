import { type ClientMessage, type ServerMessage, WS_PATH } from '../shared/protocol';

export type LinkState = 'connecting' | 'open' | 'reconnecting' | 'closed';

type Handlers = {
  onOpen: () => void;
  onMessage: (message: ServerMessage) => void;
  onStateChange: (state: LinkState) => void;
};

const RETRY_DELAYS_MS = [300, 700, 1500, 3000, 5000];
const STALL_MS = 4000;
const PING_MS = 1000;

/** Endereço do servidor: o mesmo host da página, ou VITE_SERVER_URL se o cliente estiver hospedado à parte. */
export const serverUrl = (): string => {
  const configured = import.meta.env.VITE_SERVER_URL as string | undefined;
  if (configured) return configured.replace(/^http/, 'ws').replace(/\/$/, '') + WS_PATH;
  const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${location.host}${WS_PATH}`;
};

/**
 * WebSocket que se reconecta sozinho. Também mede o ping e derruba a conexão
 * quando ela trava sem fechar (comum em rede de celular).
 */
export class Link {
  state: LinkState = 'connecting';
  rtt: number | null = null;
  private socket: WebSocket | null = null;
  private attempt = 0;
  private lastHeard = 0;
  private timers: number[] = [];
  private stopped = false;
  private readonly handlers: Handlers;

  constructor(handlers: Handlers) {
    this.handlers = handlers;
    this.open();
    this.timers.push(window.setInterval(() => this.keepAlive(), PING_MS));
    window.addEventListener('online', this.retryNow);
    document.addEventListener('visibilitychange', this.retryNow);
  }

  send(message: ClientMessage): void {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message));
  }

  close(): void {
    this.stopped = true;
    this.timers.forEach((id) => clearInterval(id));
    window.removeEventListener('online', this.retryNow);
    document.removeEventListener('visibilitychange', this.retryNow);
    this.socket?.close();
    this.setState('closed');
  }

  private open(): void {
    const socket = new WebSocket(serverUrl());
    this.socket = socket;
    socket.addEventListener('open', () => {
      this.attempt = 0;
      this.lastHeard = performance.now();
      this.setState('open');
      this.handlers.onOpen();
    });
    socket.addEventListener('message', (event) => {
      this.lastHeard = performance.now();
      const message = JSON.parse(String(event.data)) as ServerMessage;
      if (message.t === 'pong') {
        const sample = performance.now() - message.at;
        this.rtt = this.rtt === null ? sample : this.rtt * 0.7 + sample * 0.3;
        return;
      }
      this.handlers.onMessage(message);
    });
    socket.addEventListener('close', () => {
      if (this.socket !== socket || this.stopped) return;
      this.socket = null;
      this.scheduleReconnect();
    });
  }

  private scheduleReconnect(): void {
    this.setState('reconnecting');
    const delay = RETRY_DELAYS_MS[Math.min(this.attempt, RETRY_DELAYS_MS.length - 1)];
    this.attempt += 1;
    window.setTimeout(() => {
      if (!this.stopped && !this.socket) this.open();
    }, delay);
  }

  private readonly retryNow = (): void => {
    if (document.visibilityState !== 'visible' || this.stopped) return;
    if (this.socket?.readyState === WebSocket.OPEN) this.keepAlive();
    else if (!this.socket) this.open();
  };

  private keepAlive(): void {
    if (this.socket?.readyState !== WebSocket.OPEN) return;
    if (performance.now() - this.lastHeard > STALL_MS) {
      // Sem resposta há tempo demais: fecha e deixa a reconexão agir.
      const stalled = this.socket;
      this.socket = null;
      stalled.close();
      this.scheduleReconnect();
      return;
    }
    this.send({ t: 'ping', at: performance.now() });
  }

  private setState(state: LinkState): void {
    if (state === this.state) return;
    this.state = state;
    this.handlers.onStateChange(state);
  }
}
