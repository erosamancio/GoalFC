import { DT, KICK } from '../game/constants';
import { createMatch, type MatchEvent, type MatchState, type PlayerInput, type Side, stepMatch } from '../game/match';
import { add, length, scale, sub, type Vec, vec } from '../game/vec';
import { clearEffects, playEffects } from './effects';
import type { InputFrame, RoomInfo, ServerMessage } from '../shared/protocol';
import { readAnyKeys, listenToKeyboard } from './input';
import { Link } from './net';
import { type Banner, render, teamColor, teamName, type View } from './render';
import { blendPositions, type Positions, positionsOf, withPositions } from './smooth';
import { playEvents } from './sound';
import { MouseAim } from './mouse';
import { isTouchDevice, TouchControls } from './touch';
import { hidePanel, showEnd, showMessage, showWaiting } from './ui';

export type OnlineIntent = { kind: 'create' } | { kind: 'join'; code: string };

type Session = { code: string; token: string };

const SESSION_KEY = 'goalfc:session';
/**
 * Correções de predição maiores que isso são teletransportes (gol, reinício): sem suavizar.
 * A bola tem limite maior: com ping alto, um chute do adversário chega atrasado e a
 * correção dela é grande, mas ainda deve deslizar em vez de pular.
 */
const SNAP_DISTANCE = [80, 80, 240];
/** Quão rápido o erro de predição some da tela (por segundo). */
const SMOOTHING_RATE = 12;
const MAX_PENDING = 120;
const MAX_FRAMES_PER_SEND = 16;
const NEUTRAL: PlayerInput = { move: vec(), aim: vec(), kickHeld: false };

/** Três casas bastam para o joystick e deixam a mensagem bem menor. */
const round3 = (value: number): number => Math.round(value * 1000) / 1000;

const loadSession = (): Session | null => {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as Session) : null;
  } catch {
    return null;
  }
};

const saveSession = (session: Session | null): void => {
  if (session) sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
  else sessionStorage.removeItem(SESSION_KEY);
};

export const roomLink = (code: string): string => `${location.origin}${location.pathname}?sala=${code}`;

const other = (side: Side): Side => (side === 0 ? 1 : 0);

const toInput = (frame: InputFrame): PlayerInput => ({
  move: vec(frame[1], frame[2]),
  aim: vec(frame[4], frame[5]),
  kickHeld: frame[3] === 1,
});

/**
 * Partida online. O servidor é a autoridade; aqui o cliente prevê o próprio movimento
 * (e a bola) aplicando as entradas ainda não confirmadas sobre o último estado do servidor,
 * para o controle responder na hora mesmo com 100 ms de ping.
 */
class OnlineMatch {
  private readonly canvas: HTMLCanvasElement;
  private readonly link: Link;
  private readonly touch: TouchControls;
  private readonly mouse: MouseAim;
  private readonly onExit: (notice?: string) => void;
  private readonly intent: OnlineIntent;
  private session: Session | null;
  private side: Side | null = null;
  private room: RoomInfo | null = null;
  private roomReceivedAt = 0;
  private predicted: MatchState | null = null;
  private pending: InputFrame[] = [];
  private outbox: InputFrame[] = [];
  private seq = 0;
  private opponentInput: PlayerInput = NEUTRAL;
  private offsets: Vec[] = [vec(), vec(), vec()];
  /** Posições do tick anterior da predição, para interpolar entre ticks. */
  private previous: Positions | null = null;
  private accumulator = 0;
  private panelKey = '';
  private running = true;
  private exitArmed = false;
  private readonly exitButton: HTMLButtonElement | null;

  constructor(canvas: HTMLCanvasElement, intent: OnlineIntent, onExit: (notice?: string) => void) {
    this.canvas = canvas;
    this.intent = intent;
    this.onExit = onExit;
    const stored = loadSession();
    this.session = intent.kind === 'join' && stored?.code === intent.code ? stored : null;

    const touchRoot = document.querySelector<HTMLElement>('#touch');
    if (!touchRoot) throw new Error('#touch não encontrado');
    this.touch = new TouchControls(touchRoot);
    this.mouse = new MouseAim(canvas);
    this.touch.show(isTouchDevice());
    listenToKeyboard(window);

    this.exitButton = document.querySelector<HTMLButtonElement>('#exit');
    if (this.exitButton) {
      this.exitButton.hidden = false;
      this.exitButton.textContent = 'Sair';
      this.exitButton.onclick = () => this.confirmExit();
    }
    document.addEventListener('visibilitychange', this.onVisibilityChange);

    showMessage('Conectando ao servidor…', { label: 'Cancelar', onClick: () => this.exit() });
    this.link = new Link({
      onOpen: () => this.greet(),
      onMessage: (message) => this.handle(message),
      onStateChange: () => this.updatePanel(),
    });

    clearEffects();
    let last = performance.now();
    const frame = (now: number): void => {
      if (!this.running) return;
      const elapsed = Math.min(0.25, (now - last) / 1000);
      last = now;
      this.accumulator += elapsed;
      while (this.accumulator >= DT) {
        this.accumulator -= DT;
        this.tick();
      }
      this.flushInputs();
      this.decayOffsets(elapsed);
      this.draw();
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  private greet(): void {
    if (this.session) this.link.send({ t: 'join', code: this.session.code, token: this.session.token });
    else if (this.intent.kind === 'create') this.link.send({ t: 'create' });
    else this.link.send({ t: 'join', code: this.intent.code });
  }

  private handle(message: ServerMessage): void {
    switch (message.t) {
      case 'joined':
        this.side = message.side;
        this.session = { code: message.room.code, token: message.token };
        saveSession(this.session);
        history.replaceState(null, '', `?sala=${message.room.code}`);
        this.setRoom(message.room);
        return;
      case 'room':
        this.setRoom(message.room);
        return;
      case 'snap':
        this.applySnapshot(message);
        return;
      case 'error':
        if (message.code === 'not_found') this.exit(this.session ? 'Essa sala foi encerrada.' : 'Não achei essa sala. Confira o código.');
        else if (message.code === 'full') this.exit('Essa sala já tem dois jogadores.');
        else if (message.code === 'server_full') this.exit('Servidor lotado. Tente de novo em instantes.');
        return;
      case 'pong':
        return;
    }
  }

  private setRoom(room: RoomInfo): void {
    const wasPlaying = this.room?.status === 'playing';
    this.room = room;
    this.roomReceivedAt = performance.now();
    if (room.status !== 'playing' || !wasPlaying) {
      // Fora do jogo o servidor descarta as entradas; a predição recomeça do zero.
      this.pending = [];
      this.offsets = [vec(), vec(), vec()];
    }
    this.updatePanel();
  }

  private applySnapshot(message: Extract<ServerMessage, { t: 'snap' }>): void {
    const me = this.side;
    if (me === null) return;
    const remoteEvents = message.events.filter((event) => !(event.type === 'kick' && event.side === me));
    playEvents(remoteEvents);
    const [ox, oy, ok, oax, oay] = message.inputs[other(me)];
    this.opponentInput = { move: vec(ox, oy), aim: vec(oax, oay), kickHeld: ok === 1 };
    this.pending = this.pending.filter((frame) => frame[0] > message.ack);

    const before = this.predicted ? positionsOf(this.predicted) : null;
    const predicted = structuredClone(message.state);
    if (this.room?.status === 'playing') {
      for (const frame of this.pending) stepMatch(predicted, this.inputsFor(toInput(frame)), DT);
    }
    this.predicted = predicted;
    playEffects(remoteEvents, predicted);

    if (!before) return;
    const previous = this.previous;
    positionsOf(predicted).forEach((position, index) => {
      const correction = sub(position, before[index]);
      const offset = sub(this.offsets[index], correction);
      const teleport = length(offset) > SNAP_DISTANCE[index];
      this.offsets[index] = teleport ? vec() : offset;
      // O tick anterior anda junto com a correção, para a interpolação não dar um tranco.
      if (previous) previous[index] = teleport ? position : add(previous[index], correction);
    });
  }

  private inputsFor(mine: PlayerInput): [PlayerInput, PlayerInput] {
    return this.side === 0 ? [mine, this.opponentInput] : [this.opponentInput, mine];
  }

  private readLocalInput(): PlayerInput {
    const keys = readAnyKeys();
    const touch = this.touch.read();
    const me = this.side === null || !this.predicted ? null : this.predicted.players[this.side];
    const mouse = me ? this.mouse.read(me.position) : { aim: vec(), held: false };
    const touchMoving = touch.move.x !== 0 || touch.move.y !== 0;
    // Quem estiver segurando decide a mira: toque, depois setas, depois mouse.
    let aim = mouse.aim;
    if (touch.kickHeld || touchMoving) aim = touch.aim;
    else if (keys.kickHeld) aim = keys.aim;
    return {
      move: touchMoving ? touch.move : keys.move,
      aim,
      kickHeld: touch.kickHeld || keys.kickHeld || mouse.held,
    };
  }

  /** Um tick de 1/60 s: lê o controle, manda ao servidor e já aplica na predição. */
  private tick(): void {
    if (this.room?.status !== 'playing' || !this.predicted || this.side === null || this.link.state !== 'open') return;
    const input = this.readLocalInput();
    this.seq += 1;
    const frame: InputFrame = [
      this.seq,
      round3(input.move.x),
      round3(input.move.y),
      input.kickHeld ? 1 : 0,
      round3(input.aim.x),
      round3(input.aim.y),
    ];
    this.pending.push(frame);
    if (this.pending.length > MAX_PENDING) this.pending.shift();
    this.outbox.push(frame);

    this.previous = positionsOf(this.predicted);
    const events = stepMatch(this.predicted, this.inputsFor(toInput(frame)), DT);
    const me = this.side;
    // O som e o efeito do próprio chute saem na hora; o resto vem do servidor.
    const mine = events.filter((event): event is MatchEvent => event.type === 'kick' && event.side === me);
    playEvents(mine);
    playEffects(mine, this.predicted);
  }

  private flushInputs(): void {
    if (this.outbox.length === 0) return;
    this.link.send({ t: 'input', frames: this.outbox.slice(-MAX_FRAMES_PER_SEND) });
    this.outbox = [];
  }

  private decayOffsets(elapsed: number): void {
    const keep = Math.exp(-SMOOTHING_RATE * elapsed);
    this.offsets = this.offsets.map((offset) => (length(offset) < 0.1 ? vec() : scale(offset, keep)));
  }

  private readonly onVisibilityChange = (): void => {
    if (document.visibilityState !== 'hidden' || this.room?.status !== 'playing') return;
    // Ao sair da aba o botão para: senão o servidor repetiria a última direção.
    this.touch.reset();
    this.seq += 1;
    this.link.send({ t: 'input', frames: [[this.seq, 0, 0, 0, 0, 0]] });
  };

  private roomTimer(): number {
    if (!this.room) return 0;
    return Math.max(0, this.room.timer - (performance.now() - this.roomReceivedAt) / 1000);
  }

  private banner(): Banner | null {
    const room = this.room;
    if (this.link.state === 'reconnecting') return { title: 'Reconectando…', subtitle: 'Sua conexão caiu. Tentando voltar.' };
    if (!room || this.side === null) return null;
    if (room.status === 'countdown') {
      return {
        title: String(Math.max(1, Math.ceil(this.roomTimer()))),
        subtitle: `Você é o ${teamName(this.side)} e ataca para a ${this.side === 0 ? 'direita' : 'esquerda'}`,
        color: teamColor(this.side),
      };
    }
    if (room.status === 'paused') {
      return { title: 'Adversário caiu', subtitle: `Esperando ele voltar · ${Math.ceil(this.roomTimer())} s` };
    }
    return null;
  }

  private view(): View {
    const me = this.side;
    const labels: [string, string] = ['', ''];
    if (me !== null && this.room) {
      const opponentOnline = this.room.connected[other(me)];
      labels[me] = `${teamName(me)} · Você`;
      labels[other(me)] = `${teamName(other(me))} · ${opponentOnline ? 'Adversário' : 'Offline'}`;
    }
    const ping = this.link.rtt === null ? '' : `ping ${Math.round(this.link.rtt)} ms`;
    const room = this.room ? `sala ${this.room.code}` : '';
    const hint = isTouchDevice() ? '' : 'WASD anda · mouse mira, clique segura e solta para chutar (ou setas)';
    return {
      labels,
      you: me,
      endSubtitle: this.room?.endReason === 'abandon' ? 'Vitória por W.O.' : 'Fim de jogo',
      banner: this.banner(),
      corner: [hint, room, ping].filter(Boolean).join('  ·  '),
    };
  }

  private draw(): void {
    const base = this.predicted ?? createMatch();
    const current = positionsOf(base);
    const playing = this.room?.status === 'playing';
    const blended = playing && this.previous ? blendPositions(this.previous, current, this.accumulator / DT) : current;
    const shown = blended.map((position, index) => add(position, this.offsets[index])) as Positions;
    render(this.canvas, withPositions(base, shown), this.view());
    if (this.side !== null) {
      const fullCharge = KICK.levelThresholds[KICK.levelThresholds.length - 1];
      this.touch.setCharge(Math.min(1, base.players[this.side].kickCharge / fullCharge));
    }
  }

  private updatePanel(): void {
    const room = this.room;
    const me = this.side;
    const key = JSON.stringify([this.link.state, room?.status, room?.connected, room?.rematch, room?.endReason, me]);
    if (key === this.panelKey) return;
    this.panelKey = key;

    if (!room || me === null) {
      if (this.link.state === 'reconnecting') hidePanel();
      return;
    }
    if (room.status === 'waiting') {
      showWaiting(room.code, roomLink(room.code), () => this.exit());
      return;
    }
    if (room.status === 'ended') {
      const opponent = other(me);
      const opponentHere = room.connected[opponent];
      let status = '';
      if (room.endReason === 'abandon') status = this.predicted?.winner === me ? 'O adversário saiu da partida.' : 'Você perdeu por W.O.';
      if (!opponentHere) status = `O adversário saiu. Quem entrar com o código ${room.code} começa uma partida nova.`;
      else if (room.rematch[opponent] && !room.rematch[me]) status = 'O adversário quer revanche!';
      showEnd(status, opponentHere, room.rematch[me], {
        rematch: () => this.link.send({ t: 'rematch' }),
        exit: () => this.exit(),
      });
      return;
    }
    hidePanel();
  }

  private confirmExit(): void {
    if (!this.exitButton) return;
    if (this.exitArmed || this.room?.status === 'waiting' || this.room?.status === 'ended') {
      this.exit();
      return;
    }
    this.exitArmed = true;
    this.exitButton.textContent = 'Toque de novo para sair';
    window.setTimeout(() => {
      this.exitArmed = false;
      if (this.exitButton) this.exitButton.textContent = 'Sair';
    }, 2500);
  }

  private exit(notice?: string): void {
    if (!this.running) return;
    this.running = false;
    this.link.send({ t: 'leave' });
    this.link.close();
    this.touch.show(false);
    this.mouse.dispose();
    if (this.exitButton) this.exitButton.hidden = true;
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    saveSession(null);
    history.replaceState(null, '', location.pathname);
    this.onExit(notice);
  }
}

export const startOnline = (canvas: HTMLCanvasElement, intent: OnlineIntent, onExit: (notice?: string) => void): void => {
  new OnlineMatch(canvas, intent, onExit);
};
