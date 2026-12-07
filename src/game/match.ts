import { BALL, FIELD, KICK, MATCH, PLAYER } from './constants';
import {
  type Body,
  collideBallWithWalls,
  collideBodies,
  keepPlayerInField,
  moveBall,
  steerPlayer,
} from './physics';
import { add, dot, length, normalize, scale, sub, type Vec, vec } from './vec';

/** 0 joga da esquerda e ataca a baliza da direita; 1 é o contrário. */
export type Side = 0 | 1;

export type PlayerInput = {
  move: Vec;
  /** Para onde a seta de mira aponta. Vetor zero: chuta na direção da bola. */
  aim: Vec;
  kickHeld: boolean;
};

export type Player = Body & {
  side: Side;
  /** Mira da última vez que o chute foi segurado; fica travada depois de soltar. */
  aim: Vec;
  kickCharge: number;
  kickHeldLastTick: boolean;
  kickCooldown: number;
  /** Chute que saiu sem a bola por perto: espera alguns instantes por ela (0 = nenhum). */
  bufferedLevel: number;
  bufferedTimer: number;
};

export type MatchEvent =
  | { type: 'kick'; side: Side; level: number }
  | { type: 'bounce' }
  | { type: 'post' }
  | { type: 'goal'; scorer: Side }
  | { type: 'golden' }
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
  /** Empatou no fim do tempo: o próximo gol decide. */
  goldenGoal: boolean;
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
  aim: vec(),
  kickCharge: 0,
  kickHeldLastTick: false,
  kickCooldown: 0,
  bufferedLevel: 0,
  bufferedTimer: 0,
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
  goldenGoal: false,
});

const resetPositions = (state: MatchState): void => {
  state.players = [createPlayer(0), createPlayer(1)];
  state.ball = createBall();
};

/** Nível de força do chute (1, 2 ou 3) a partir do tempo segurando o botão. */
export const kickLevel = (charge: number): number =>
  1 + KICK.levelThresholds.filter((threshold) => charge >= threshold).length;

export const canReachBall = (player: Player, ball: Body): boolean =>
  length(sub(ball.position, player.position)) <= player.radius + ball.radius + KICK.reach;

/**
 * Direção em que a bola sai: a da mira. Se a mira aponta para dentro do próprio botão
 * (bola atrás dele), a parte que entraria no botão é descartada e a bola sai de lado.
 */
export const kickDirection = (player: Player, ball: Body): Vec => {
  const toBall = normalize(sub(ball.position, player.position));
  const aim = normalize(player.aim);
  if (aim.x === 0 && aim.y === 0) return toBall;
  const inward = dot(aim, toBall);
  if (inward >= 0) return aim;
  const sideways = normalize(sub(aim, scale(toBall, inward)));
  return sideways.x === 0 && sideways.y === 0 ? toBall : sideways;
};

const kick = (player: Player, ball: Body, level: number, events: MatchEvent[]): void => {
  const direction = kickDirection(player, ball);
  ball.velocity = add(scale(ball.velocity, KICK.carry), scale(direction, KICK.power[level - 1]));
  player.kickCooldown = KICK.cooldown;
  player.bufferedLevel = 0;
  player.bufferedTimer = 0;
  events.push({ type: 'kick', side: player.side, level });
};

const updateKick = (player: Player, ball: Body, input: PlayerInput, events: MatchEvent[], dt: number): void => {
  player.kickCooldown = Math.max(0, player.kickCooldown - dt);
  const released = player.kickHeldLastTick && !input.kickHeld;
  player.kickHeldLastTick = input.kickHeld;

  if (input.kickHeld) {
    player.aim = input.aim;
    player.kickCharge += dt;
    player.bufferedLevel = 0;
    return;
  }

  if (released) {
    const level = kickLevel(player.kickCharge);
    player.kickCharge = 0;
    if (player.kickCooldown > 0) return;
    if (canReachBall(player, ball)) kick(player, ball, level, events);
    else {
      player.bufferedLevel = level;
      player.bufferedTimer = KICK.buffer;
    }
    return;
  }

  if (player.bufferedLevel === 0) return;
  player.bufferedTimer -= dt;
  if (canReachBall(player, ball)) kick(player, ball, player.bufferedLevel, events);
  else if (player.bufferedTimer <= 0) player.bufferedLevel = 0;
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

/** No fim do tempo empatado, segue no gol de ouro (se estiver ligado). Devolve se começou. */
const startGoldenGoal = (state: MatchState, events: MatchEvent[]): boolean => {
  if (!MATCH.goldenGoal || state.goldenGoal || state.score[0] !== state.score[1]) return false;
  state.goldenGoal = true;
  events.push({ type: 'golden' });
  return true;
};

const simulate = (state: MatchState, inputs: [PlayerInput, PlayerInput], events: MatchEvent[], dt: number): void => {
  const { players, ball } = state;
  players.forEach((player, index) => updateKick(player, ball, inputs[index], events, dt));

  const step = dt / SUBSTEPS;
  let bounced = false;
  let hitPost = false;
  for (let i = 0; i < SUBSTEPS; i += 1) {
    players.forEach((player, index) => steerPlayer(player, inputs[index].move, step));
    moveBall(ball, step);
    collideBodies(players[0], players[1], 0.3);
    players.forEach((player) => collideBodies(player, ball, BALL.playerRestitution));
    players.forEach(keepPlayerInField);
    const hit = collideBallWithWalls(ball);
    bounced = bounced || hit !== null;
    hitPost = hitPost || hit === 'post';
  }
  if (hitPost) events.push({ type: 'post' });
  else if (bounced) events.push({ type: 'bounce' });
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
    if (state.score.includes(MATCH.goalsToWin) || (state.timeLeft <= 0 && !startGoldenGoal(state, events))) {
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
  } else if (state.timeLeft <= 0 && !state.goldenGoal && !startGoldenGoal(state, events)) {
    finish(state, events);
  }
  return events;
};
