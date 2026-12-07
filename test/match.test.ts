import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DT, FIELD, MATCH } from '../src/game/constants';
import { createMatch, type MatchState, type PlayerInput, stepMatch } from '../src/game/match';
import { type Vec, vec } from '../src/game/vec';

const idle: PlayerInput = { move: vec(), aim: vec(), kickHeld: false };
const input = (partial: Partial<PlayerInput>): PlayerInput => ({ ...idle, ...partial });

const run = (state: MatchState, ticks: number, blue: PlayerInput, red: PlayerInput = idle) => {
  const events = [];
  for (let i = 0; i < ticks; i += 1) events.push(...stepMatch(state, [blue, red], DT));
  return events;
};

/** Põe a bola encostada no botão azul, do lado indicado. */
const ballNextToBlue = (state: MatchState, side: Vec): void => {
  const blue = state.players[0];
  const gap = blue.radius + state.ball.radius + 2;
  state.ball.position = vec(blue.position.x + side.x * gap, blue.position.y + side.y * gap);
};

test('o chute sai na direção da seta de mira, não na direção da bola', () => {
  const state = createMatch();
  ballNextToBlue(state, vec(1, 0));
  run(state, 10, input({ aim: vec(1, -1), kickHeld: true }));
  const events = run(state, 1, input({ aim: vec(1, -1) }));
  assert.ok(events.some((e) => e.type === 'kick'));
  const { x, y } = state.ball.velocity;
  assert.ok(x > 0 && y < 0, 'bola vai para cima e para a direita');
  assert.ok(Math.abs(Math.abs(x) - Math.abs(y)) < 40, 'diagonal');
});

test('mirar para dentro do próprio botão manda a bola de lado', () => {
  const state = createMatch();
  ballNextToBlue(state, vec(1, 0));
  run(state, 5, input({ aim: vec(-1, -1), kickHeld: true }));
  run(state, 1, idle);
  assert.ok(state.ball.velocity.x >= -1, 'não atravessa o botão');
  assert.ok(state.ball.velocity.y < 0);
});

test('soltar a seta um instante antes de chegar na bola ainda chuta', () => {
  const state = createMatch();
  const blue = state.players[0];
  state.ball.position = vec(blue.position.x + blue.radius + state.ball.radius + 30, blue.position.y);
  run(state, 5, input({ aim: vec(1, 0), kickHeld: true }));
  const events = run(state, 12, input({ move: vec(1, 0), aim: vec(1, 0) }));
  assert.ok(events.some((e) => e.type === 'kick'));
});

test('o botão entra na própria baliza para salvar a bola', () => {
  const state = createMatch();
  state.players[0].position = vec(60, FIELD.height / 2);
  run(state, 60, input({ move: vec(-1, 0) }));
  const blue = state.players[0];
  assert.ok(blue.position.x < 0, `entrou no gol (x=${blue.position.x.toFixed(1)})`);
  assert.ok(blue.position.x >= -FIELD.goalDepth + blue.radius - 0.01, 'mas não atravessa a rede');
});

test('fora da boca do gol o botão continua preso no campo', () => {
  const state = createMatch();
  state.players[0].position = vec(60, 60);
  run(state, 60, input({ move: vec(-1, 0) }));
  assert.ok(state.players[0].position.x >= state.players[0].radius - 0.01);
});

test('empate no fim do tempo vira gol de ouro', () => {
  const state = createMatch();
  state.timeLeft = DT / 2;
  const events = run(state, 2, idle);
  assert.ok(MATCH.goldenGoal);
  assert.ok(events.some((e) => e.type === 'golden'));
  assert.equal(state.phase, 'playing');
  assert.equal(state.goldenGoal, true);

  state.ball.position = vec(FIELD.width + 30, FIELD.height / 2);
  run(state, 1, idle);
  assert.equal(state.phase, 'goal');
  run(state, Math.ceil(MATCH.pauseAfterGoal / DT) + 2, idle);
  assert.equal(state.phase, 'ended');
  assert.equal(state.winner, 0);
});
