import type { MatchState } from '../game/match';
import { add, length, scale, sub, type Vec } from '../game/vec';

/** Posições que a tela suaviza: os dois botões e a bola, nessa ordem. */
export type Positions = [Vec, Vec, Vec];

/** Pulos maiores que isso entre dois ticks são recomeço (gol, nova partida): não interpola. */
const TELEPORT = 120;

export const positionsOf = (state: MatchState): Positions => [
  state.players[0].position,
  state.players[1].position,
  state.ball.position,
];

/**
 * Interpola entre o tick anterior e o atual. A física roda a 60 Hz, mas a tela pode
 * rodar a 75, 120 ou 144 Hz: sem isso o botão anda "aos trancos".
 */
export const blendPositions = (from: Positions, to: Positions, alpha: number): Positions =>
  to.map((target, index) => {
    const start = from[index];
    const delta = sub(target, start);
    return length(delta) > TELEPORT ? target : add(start, scale(delta, alpha));
  }) as Positions;

/** Cópia rasa do estado com outras posições, só para desenhar. */
export const withPositions = (state: MatchState, positions: Positions): MatchState => ({
  ...state,
  players: [
    { ...state.players[0], position: positions[0] },
    { ...state.players[1], position: positions[1] },
  ],
  ball: { ...state.ball, position: positions[2] },
});
