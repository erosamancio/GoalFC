import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TICK_RATE } from '../src/game/constants';
import { type Connection, Room, ROOM_TIMINGS } from '../src/server/room';
import { parseClientMessage, type ServerMessage } from '../src/shared/protocol';

const fakeConnection = (): Connection & { inbox: ServerMessage[] } => {
  const inbox: ServerMessage[] = [];
  return { inbox, send: (message) => inbox.push(message) };
};

const runSeconds = (room: Room, seconds: number): void => {
  for (let i = 0; i < Math.round(seconds * TICK_RATE); i += 1) room.update();
};

const startedRoom = () => {
  const room = new Room('TEST');
  const blue = fakeConnection();
  const red = fakeConnection();
  const first = room.join(blue);
  const second = room.join(red);
  assert.ok(first.ok && second.ok);
  runSeconds(room, ROOM_TIMINGS.countdown + 0.1);
  return { room, blue, red, blueToken: first.token, redToken: second.token };
};

test('a partida começa depois da contagem quando o segundo jogador entra', () => {
  const room = new Room('TEST');
  room.join(fakeConnection());
  assert.equal(room.info().status, 'waiting');
  room.join(fakeConnection());
  assert.equal(room.info().status, 'countdown');
  runSeconds(room, ROOM_TIMINGS.countdown + 0.1);
  assert.equal(room.info().status, 'playing');
});

test('terceiro jogador recebe sala cheia', () => {
  const { room } = startedRoom();
  assert.deepEqual(room.join(fakeConnection()), { ok: false, code: 'full' });
});

test('as entradas movem o botão e o servidor confirma a sequência', () => {
  const { room, blue } = startedRoom();
  const startX = room.snapshot.match.players[0].position.x;
  room.receiveInputs(0, blue, [[1, 1, 0, 0, 0, 0], [2, 1, 0, 0, 0, 0], [3, 1, 0, 0, 0, 0]]);
  runSeconds(room, 0.1);
  assert.ok(room.snapshot.match.players[0].position.x > startX);
  const snap = blue.inbox.filter((m) => m.t === 'snap').at(-1);
  assert.ok(snap && snap.t === 'snap');
  assert.equal(snap.ack, 3);
});

test('entradas de uma conexão antiga são ignoradas', () => {
  const { room, blue, blueToken } = startedRoom();
  room.join(fakeConnection(), blueToken);
  const before = room.snapshot.match.players[0].position.x;
  room.receiveInputs(0, blue, [[1, 1, 0, 0, 0, 0]]);
  runSeconds(room, 0.1);
  assert.equal(room.snapshot.match.players[0].position.x, before);
});

test('queda pausa a partida e a volta com o token retoma', () => {
  const { room, red, redToken } = startedRoom();
  room.disconnect(1, red);
  assert.equal(room.info().status, 'paused');
  runSeconds(room, 5);
  const back = room.join(fakeConnection(), redToken);
  assert.ok(back.ok && back.side === 1);
  assert.equal(room.info().status, 'countdown');
  runSeconds(room, ROOM_TIMINGS.countdown + 0.1);
  assert.equal(room.info().status, 'playing');
});

test('se o adversário não volta a tempo, quem ficou vence por W.O.', () => {
  const { room, red } = startedRoom();
  room.disconnect(1, red);
  runSeconds(room, ROOM_TIMINGS.reconnectWindow + 0.5);
  assert.equal(room.info().status, 'ended');
  assert.equal(room.info().endReason, 'abandon');
  assert.equal(room.snapshot.match.winner, 0);
});

test('sair de propósito dá a vitória ao outro na hora', () => {
  const { room, blue } = startedRoom();
  room.leave(0, blue);
  assert.equal(room.info().status, 'ended');
  assert.equal(room.snapshot.match.winner, 1);
});

test('quem entra numa sala já encerrada começa uma partida nova', () => {
  const { room, blue } = startedRoom();
  room.snapshot.match.score[1] = 2;
  room.leave(0, blue);
  assert.equal(room.info().status, 'ended');
  const joined = room.join(fakeConnection());
  assert.ok(joined.ok && joined.side === 0);
  assert.equal(room.info().status, 'countdown');
  assert.deepEqual(room.snapshot.match.score, [0, 0]);
});

test('pedido de revanche dos dois reinicia o placar', () => {
  const { room, blue, red } = startedRoom();
  room.snapshot.match.score[0] = 3;
  room.snapshot.match.timeLeft = 0.05;
  runSeconds(room, 0.2);
  assert.equal(room.info().status, 'ended');
  assert.equal(room.info().endReason, 'score');
  room.requestRematch(0, blue);
  assert.equal(room.info().status, 'ended');
  assert.deepEqual(room.info().rematch, [true, false]);
  room.requestRematch(1, red);
  assert.equal(room.info().status, 'countdown');
  assert.deepEqual(room.snapshot.match.score, [0, 0]);
});

test('sala vazia expira', () => {
  const room = new Room('TEST');
  const only = fakeConnection();
  room.join(only);
  room.disconnect(0, only);
  runSeconds(room, ROOM_TIMINGS.emptyLifetime + 1);
  assert.ok(room.isExpired);
});

test('o protocolo rejeita mensagens malformadas e limita valores', () => {
  assert.equal(parseClientMessage('{'), null);
  assert.equal(parseClientMessage('{"t":"hack"}'), null);
  assert.equal(parseClientMessage('{"t":"input","frames":[[1,"x",0,0]]}'), null);
  assert.deepEqual(parseClientMessage('{"t":"input","frames":[[1,5,-9,1,0.5,-3]]}'), {
    t: 'input',
    frames: [[1, 1, -1, 1, 0.5, -1]],
  });
  // Cliente antigo, sem mira: vale, e chuta na direção da bola.
  assert.deepEqual(parseClientMessage('{"t":"input","frames":[[1,0,0,1]]}'), { t: 'input', frames: [[1, 0, 0, 1, 0, 0]] });
  assert.equal(parseClientMessage('{"t":"input","frames":[[1,0,0,1,"x",0]]}'), null);
  assert.deepEqual(parseClientMessage('{"t":"join","code":"ab-c9z"}'), { t: 'join', code: 'ABC9', token: undefined });
});
