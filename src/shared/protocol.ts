import type { MatchEvent, MatchState, Side } from '../game/match';

/** Entrada compacta de um tick: [seq, x, y, chute, miraX, miraY]. Tudo de -1 a 1. */
export type InputFrame = [seq: number, x: number, y: number, kick: 0 | 1, aimX: number, aimY: number];

/** Última entrada aplicada pelo servidor a cada jogador: [x, y, chute, miraX, miraY]. */
export type AppliedInput = [x: number, y: number, kick: 0 | 1, aimX: number, aimY: number];

export type RoomStatus = 'waiting' | 'countdown' | 'playing' | 'paused' | 'ended';

export type EndReason = 'score' | 'abandon';

export type RoomInfo = {
  code: string;
  status: RoomStatus;
  connected: [boolean, boolean];
  /** Segundos restantes da contagem regressiva ou da espera por reconexão. */
  timer: number;
  rematch: [boolean, boolean];
  endReason: EndReason | null;
};

export type ClientMessage =
  | { t: 'create' }
  | { t: 'join'; code: string; token?: string }
  | { t: 'input'; frames: InputFrame[] }
  | { t: 'rematch' }
  | { t: 'leave' }
  | { t: 'ping'; at: number };

export type ErrorCode = 'not_found' | 'full' | 'bad_request' | 'server_full';

export type ServerMessage =
  | { t: 'joined'; side: Side; token: string; room: RoomInfo }
  | { t: 'room'; room: RoomInfo }
  | { t: 'snap'; tick: number; ack: number; state: MatchState; inputs: [AppliedInput, AppliedInput]; events: MatchEvent[] }
  | { t: 'error'; code: ErrorCode }
  | { t: 'pong'; at: number };

export const ROOM_CODE_LENGTH = 4;
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const WS_PATH = '/ws';

export const normalizeRoomCode = (raw: string): string =>
  raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, ROOM_CODE_LENGTH);

const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

const clampUnit = (value: number): number => Math.max(-1, Math.min(1, value));

const parseFrame = (raw: unknown): InputFrame | null => {
  // Quadros de 4 posições (sem mira) vêm de clientes antigos: chutam na direção da bola.
  if (!Array.isArray(raw) || (raw.length !== 4 && raw.length !== 6)) return null;
  const [seq, x, y, kick, aimX = 0, aimY = 0] = raw;
  if (!Number.isInteger(seq) || seq < 0) return null;
  if (![x, y, aimX, aimY].every(isFiniteNumber)) return null;
  return [seq, clampUnit(x), clampUnit(y), kick ? 1 : 0, clampUnit(aimX), clampUnit(aimY)];
};

const MAX_FRAMES_PER_MESSAGE = 16;

/** Valida tudo o que chega do cliente: o servidor nunca confia no formato. */
export const parseClientMessage = (text: string): ClientMessage | null => {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof data !== 'object' || data === null) return null;
  const message = data as Record<string, unknown>;

  switch (message.t) {
    case 'create':
    case 'rematch':
    case 'leave':
      return { t: message.t };
    case 'ping':
      return isFiniteNumber(message.at) ? { t: 'ping', at: message.at } : null;
    case 'join': {
      if (typeof message.code !== 'string') return null;
      const token = typeof message.token === 'string' ? message.token.slice(0, 64) : undefined;
      return { t: 'join', code: normalizeRoomCode(message.code), token };
    }
    case 'input': {
      if (!Array.isArray(message.frames) || message.frames.length > MAX_FRAMES_PER_MESSAGE) return null;
      const frames = message.frames.map(parseFrame);
      if (frames.some((frame) => frame === null)) return null;
      return { t: 'input', frames: frames as InputFrame[] };
    }
    default:
      return null;
  }
};
