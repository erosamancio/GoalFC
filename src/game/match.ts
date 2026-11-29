import { BALL, FIELD, KICK, MATCH, PLAYER } from './constants';
import {
  type Body,
  collideBallWithWalls,
  collideBodies,
  keepPlayerInField,
  moveBall,
  steerPlayer,
} from './physics';
import { add, length, normalize, scale, sub, type Vec, vec } from './vec';

/** 0 joga da esquerda e ataca a baliza da direita; 1 é o contrário. */
export type Side = 0 | 1;

export type PlayerInput = {
  move: Vec;
  kickHeld: boolean;
};

export type Player = Body & {
  side: Side;
  kickCharge: number;
  kickHeldLastTick: boolean;
  kickCooldown: number;
};

export type MatchEvent =
  | { type: 'kick'; side: Side; level: number }
  | { type: 'bounce' }
  | { type: 'goal'; scorer: Side }
  | { type: 'end'; winner: Side | null };

export type Phase = 'playing' | 'goal' | 'ended';

export type MatchState = {
  players: [Player, Player];
  ball: Body;
  score: [number, number];
  timeLeft: number;
  phase: Phase;
  phaseTimer: number;
  lastScorer: Side | null;
  winner: Side | null;
};

const SUBSTEPS = 4;

const kickoffPosition = (side: Side): Vec =>
  vec(side === 0 ? FIELD.width * 0.25 : FIELD.width * 0.75, FIELD.height / 2);

const createPlayer = (side: Side): Player => ({
  side,
  position: kickoffPosition(side),
  velocity: vec(),
  radius: PLAYER.radius,
  mass: PLAYER.mass,
  kickCharge: 0,
  kickHeldLastTick: false,
  kickCooldown: 0,
});

const createBall = (): Body => ({
  position: vec(FIELD.width / 2, FIELD.height / 2),
  velocity: vec(),
  radius: BALL.radius,
  mass: BALL.mass,
});

export const createMatch = (): MatchState => ({
  players: [createPlayer(0), createPlayer(1)],
  ball: createBall(),
  score: [0, 0],
  timeLeft: MATCH.durationSeconds,
  phase: 'playing',
  phaseTimer: 0,
  lastScorer: null,
  winner: null,
});

const resetPositions = (state: MatchState): void => {
  state.players = [createPlayer(0), createPlayer(1)];
  state.ball = createBall();
};

/** Nível de força do chute (1, 2 ou 3) a partir do tempo segurando o botão. */
export const kickLevel = (charge: number): number =>
  1 + KICK.levelThresholds.filter((threshold) => charge >= threshold).length;

const canReachBall = (player: Player, ball: Body): boolean =>
  length(sub(ball.position, player.position)) <= player.radius + ball.radius + KICK.reach;

const updateKick = (player: Player, ball: Body, input: PlayerInput, events: MatchEvent[], dt: number): void => {
  player.kickCooldown = Math.max(0, player.kickCooldown - dt);
  const released = player.kickHeldLastTick && !input.kickHeld;
  player.kickHeldLastTick = input.kickHeld;

  if (input.kickHeld) {
    player.kickCharge += dt;
    return;
  }
  if (!released) return;

  const level = kickLevel(player.kickCharge);
  player.kickCharge = 0;
  if (player.kickCooldown > 0 || !canReachBall(player, ball)) return;

  const direction = normalize(sub(ball.position, player.position));
  ball.velocity = add(ball.velocity, scale(direction, KICK.power[level - 1]));
  player.kickCooldown = KICK.cooldown;
  events.push({ type: 'kick', side: player.side, level });
};

const scoredGoal = (ball: Body): Side | null => {
  if (ball.position.x < -ball.radius) return 1;
  if (ball.position.x > FIELD.width + ball.radius) return 0;
  return null;
};

const finish = (state: MatchState, events: MatchEvent[]): void => {
  const [left, right] = state.score;
  state.winner = left === right ? null : left > right ? 0 : 1;
  state.phase = 'ended';
  events.push({ type: 'end', winner: state.winner });
};

const simulate = (state: MatchState, inputs: [PlayerInput, PlayerInput], events: MatchEvent[], dt: number): void => {
  const { players, ball } = state;
  players.forEach((player, index) => updateKick(player, ball, inputs[index], events, dt));

  const step = dt / SUBSTEPS;
  let bounced = false;
  for (let i = 0; i < SUBSTEPS; i += 1) {
    players.forEach((player, index) => steerPlayer(player, inputs[index].move, step));
    moveBall(ball, step);
    collideBodies(players[0], players[1], 0.3);
    players.forEach((player) => collideBodies(player, ball, BALL.playerRestitution));
    players.forEach(keepPlayerInField);
    bounced = collideBallWithWalls(ball) || bounced;
  }
  if (bounced) events.push({ type: 'bounce' });
};

/** Avança a partida um tick. Função determinística: mesma entrada, mesmo resultado. */
export const stepMatch = (state: MatchState, inputs: [PlayerInput, PlayerInput], dt: number): MatchEvent[] => {
  const events: MatchEvent[] = [];
  if (state.phase === 'ended') return events;

  if (state.phase === 'goal') {
    state.phaseTimer -= dt;
    // A rede segura a bola: ela perde velocidade rápido depois do gol.
    state.ball.velocity = scale(state.ball.velocity, Math.pow(0.02, dt));
    moveBall(state.ball, dt);
    collideBallWithWalls(state.ball);
    if (state.phaseTimer > 0) return events;
    if (state.score.includes(MATCH.goalsToWin) || state.timeLeft <= 0) {
      finish(state, events);
      return events;
    }
    resetPositions(state);
    state.phase = 'playing';
    return events;
  }

  simulate(state, inputs, events, dt);
  state.timeLeft = Math.max(0, state.timeLeft - dt);

  const scorer = scoredGoal(state.ball);
  if (scorer !== null) {
    state.score[scorer] += 1;
    state.lastScorer = scorer;
    state.phase = 'goal';
    state.phaseTimer = MATCH.pauseAfterGoal;
    events.push({ type: 'goal', scorer });
  } else if (state.timeLeft <= 0) {
    finish(state, events);
  }
  return events;
};
