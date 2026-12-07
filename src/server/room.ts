import { randomBytes } from 'node:crypto';
import { createMatch, type MatchEvent, type MatchState, type PlayerInput, type Side, stepMatch } from '../game/match';
import { vec } from '../game/vec';
import type { AppliedInput, EndReason, ErrorCode, InputFrame, RoomInfo, RoomStatus, ServerMessage } from '../shared/protocol';
import { DT } from '../game/constants';

export type Connection = {
  send: (message: ServerMessage) => void;
};

type Slot = {
  token: string;
  connection: Connection | null;
  queue: InputFrame[];
  lastQueuedSeq: number;
  ack: number;
  lastInput: AppliedInput;
  rematch: boolean;
};

export const ROOM_TIMINGS = {
  countdown: 3,
  reconnectWindow: 30,
  /** Sala sem ninguém conectado por este tempo é apagada. */
  emptyLifetime: 60,
  /** A cada quantos ticks de simulação o servidor manda um snapshot (60 Hz / 2 = 30 Hz). */
  snapshotEvery: 2,
  /** Entradas guardadas além disso são descartadas para não acumular atraso. */
  maxQueuedInputs: 6,
} as const;

const NEUTRAL_INPUT: AppliedInput = [0, 0, 0, 0, 0];
const SIDES: Side[] = [0, 1];

const toPlayerInput = ([x, y, kick, aimX, aimY]: AppliedInput): PlayerInput => ({
  move: vec(x, y),
  aim: vec(aimX, aimY),
  kickHeld: kick === 1,
});

const createSlot = (): Slot => ({
  token: randomBytes(12).toString('hex'),
  connection: null,
  queue: [],
  lastQueuedSeq: -1,
  ack: -1,
  lastInput: NEUTRAL_INPUT,
  rematch: false,
});

const other = (side: Side): Side => (side === 0 ? 1 : 0);

export type JoinResult = { ok: true; side: Side; token: string } | { ok: false; code: ErrorCode };

/**
 * Uma sala com até dois jogadores. A partida roda só aqui (servidor autoritativo):
 * os clientes mandam entradas e recebem o estado.
 */
export class Room {
  readonly code: string;
  private readonly slots: [Slot | null, Slot | null] = [null, null];
  private match: MatchState = createMatch();
  private status: RoomStatus = 'waiting';
  private timer = 0;
  private endReason: EndReason | null = null;
  private tick = 0;
  private ticksSinceSnapshot = 0;
  private pendingEvents: MatchEvent[] = [];
  private emptyFor = 0;

  constructor(code: string) {
    this.code = code;
  }

  get isExpired(): boolean {
    return this.emptyFor >= ROOM_TIMINGS.emptyLifetime;
  }

  join(connection: Connection, token?: string): JoinResult {
    const returning = SIDES.find((side) => token !== undefined && this.slots[side]?.token === token);
    if (returning !== undefined) {
      const slot = this.slots[returning]!;
      slot.connection = connection;
      // A página pode ter sido recarregada: a numeração das entradas recomeça.
      slot.queue = [];
      slot.lastQueuedSeq = -1;
      slot.ack = -1;
      this.afterPresenceChange();
      return { ok: true, side: returning, token: slot.token };
    }

    const free = SIDES.find((side) => this.slots[side] === null);
    if (free === undefined) return { ok: false, code: 'full' };
    const slot = createSlot();
    slot.connection = connection;
    this.slots[free] = slot;
    if (this.status === 'ended') {
      // Alguém novo entrou depois do fim: começa outra partida.
      this.resetForNewMatch();
      this.setStatus('waiting');
    }
    this.afterPresenceChange();
    return { ok: true, side: free, token: slot.token };
  }

  /** A conexão caiu: guarda o lugar para o jogador voltar. */
  disconnect(side: Side, connection: Connection): void {
    const slot = this.slots[side];
    if (!slot || slot.connection !== connection) return;
    slot.connection = null;
    this.afterPresenceChange();
  }

  /** O jogador saiu de propósito: libera o lugar e, se havia partida, o outro vence. */
  leave(side: Side, connection: Connection): void {
    const slot = this.slots[side];
    if (!slot || slot.connection !== connection) return;
    this.slots[side] = null;
    const opponentPresent = this.slots[other(side)] !== null;

    if (opponentPresent && ['countdown', 'playing', 'paused'].includes(this.status)) {
      this.finishByAbandon(other(side));
    } else if (this.status === 'ended') {
      this.resetForNewMatch();
      this.setStatus('waiting');
    } else {
      this.afterPresenceChange();
    }
    this.broadcastRoom();
  }

  receiveInputs(side: Side, connection: Connection, frames: InputFrame[]): void {
    const slot = this.slots[side];
    if (!slot || slot.connection !== connection) return;
    for (const frame of frames) {
      if (frame[0] <= slot.lastQueuedSeq) continue;
      slot.lastQueuedSeq = frame[0];
      if (this.status !== 'playing') {
        slot.ack = frame[0];
        continue;
      }
      slot.queue.push(frame);
    }
    while (slot.queue.length > ROOM_TIMINGS.maxQueuedInputs) {
      // A entrada descartada nunca será aplicada; o ack avança para o cliente não repeti-la na predição.
      slot.ack = slot.queue.shift()![0];
    }
  }

  requestRematch(side: Side, connection: Connection): void {
    const slot = this.slots[side];
    if (!slot || slot.connection !== connection || this.status !== 'ended') return;
    slot.rematch = true;
    const bothReady = SIDES.every((s) => this.slots[s]?.rematch && this.slots[s]?.connection);
    if (bothReady) {
      this.resetForNewMatch();
      this.setStatus('countdown', ROOM_TIMINGS.countdown);
    }
    this.broadcastRoom();
  }

  /** Avança a sala um tick de 1/60 s. */
  update(): void {
    const anyoneConnected = SIDES.some((side) => this.slots[side]?.connection);
    this.emptyFor = anyoneConnected ? 0 : this.emptyFor + DT;

    switch (this.status) {
      case 'countdown':
        this.timer -= DT;
        if (this.timer <= 0) this.setStatus('playing');
        break;
      case 'paused':
        this.timer -= DT;
        if (this.timer <= 0) this.expireReconnectWindow();
        break;
      case 'playing':
        this.simulateTick();
        break;
      default:
        break;
    }

    this.ticksSinceSnapshot += 1;
    if (this.status !== 'waiting' && this.ticksSinceSnapshot >= ROOM_TIMINGS.snapshotEvery) {
      this.ticksSinceSnapshot = 0;
      this.broadcastSnapshots();
    }
  }

  info(): RoomInfo {
    return {
      code: this.code,
      status: this.status,
      connected: [Boolean(this.slots[0]?.connection), Boolean(this.slots[1]?.connection)],
      timer: Math.max(0, this.timer),
      rematch: [Boolean(this.slots[0]?.rematch), Boolean(this.slots[1]?.rematch)],
      endReason: this.endReason,
    };
  }

  /** Para testes e depuração. */
  get snapshot(): { status: RoomStatus; match: MatchState; tick: number } {
    return { status: this.status, match: this.match, tick: this.tick };
  }

  private simulateTick(): void {
    const inputs = SIDES.map((side) => {
      const slot = this.slots[side];
      if (!slot) return toPlayerInput(NEUTRAL_INPUT);
      const frame = slot.queue.shift();
      if (frame) {
        slot.ack = frame[0];
        slot.lastInput = [frame[1], frame[2], frame[3], frame[4], frame[5]];
      }
      return toPlayerInput(slot.lastInput);
    }) as [PlayerInput, PlayerInput];

    this.pendingEvents.push(...stepMatch(this.match, inputs, DT));
    this.tick += 1;
    if (this.match.phase === 'ended') {
      this.endReason = 'score';
      this.setStatus('ended');
    }
  }

  private afterPresenceChange(): void {
    const filled = SIDES.every((side) => this.slots[side] !== null);
    const allConnected = filled && SIDES.every((side) => this.slots[side]!.connection !== null);

    if (allConnected && (this.status === 'waiting' || this.status === 'paused')) {
      this.setStatus('countdown', ROOM_TIMINGS.countdown);
    } else if (!allConnected && filled && ['countdown', 'playing', 'waiting'].includes(this.status)) {
      this.setStatus('paused', ROOM_TIMINGS.reconnectWindow);
    } else if (!filled && this.status === 'paused') {
      this.setStatus('waiting');
    }
    this.broadcastRoom();
  }

  private expireReconnectWindow(): void {
    const present = SIDES.filter((side) => this.slots[side]?.connection);
    if (present.length === 1) {
      const gone = other(present[0]);
      this.slots[gone] = null;
      this.finishByAbandon(present[0]);
    } else {
      this.setStatus('waiting');
    }
    this.broadcastRoom();
  }

  private finishByAbandon(winner: Side): void {
    this.match.phase = 'ended';
    this.match.winner = winner;
    this.pendingEvents.push({ type: 'end', winner });
    this.endReason = 'abandon';
    this.setStatus('ended');
  }

  private resetForNewMatch(): void {
    this.match = createMatch();
    this.tick = 0;
    this.endReason = null;
    this.pendingEvents = [];
    for (const slot of this.slots) {
      if (!slot) continue;
      slot.rematch = false;
      slot.queue = [];
      slot.ack = slot.lastQueuedSeq;
      slot.lastInput = NEUTRAL_INPUT;
    }
  }

  private setStatus(status: RoomStatus, timer = 0): void {
    if (status !== 'playing') {
      // Fora do jogo as entradas não contam: confirma tudo para o cliente limpar a predição.
      for (const slot of this.slots) {
        if (!slot) continue;
        slot.queue = [];
        slot.ack = slot.lastQueuedSeq;
        slot.lastInput = NEUTRAL_INPUT;
      }
    }
    const changed = status !== this.status;
    this.status = status;
    this.timer = timer;
    if (changed) this.broadcastRoom();
  }

  private broadcastRoom(): void {
    const room = this.info();
    for (const slot of this.slots) slot?.connection?.send({ t: 'room', room });
  }

  private broadcastSnapshots(): void {
    const events = this.pendingEvents;
    this.pendingEvents = [];
    const inputs: [AppliedInput, AppliedInput] = [
      this.slots[0]?.lastInput ?? NEUTRAL_INPUT,
      this.slots[1]?.lastInput ?? NEUTRAL_INPUT,
    ];
    for (const slot of this.slots) {
      slot?.connection?.send({ t: 'snap', tick: this.tick, ack: slot.ack, state: this.match, inputs, events });
    }
  }
}
