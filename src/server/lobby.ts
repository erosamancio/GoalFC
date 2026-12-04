import { randomInt } from 'node:crypto';
import type { WebSocket, WebSocketServer } from 'ws';
import type { Side } from '../game/match';
import { DT } from '../game/constants';
import { parseClientMessage, ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH, type ServerMessage } from '../shared/protocol';
import { type Connection, Room } from './room';

const MAX_ROOMS = 2000;
const HEARTBEAT_MS = 5000;

type Seat = { room: Room; side: Side };

type Client = Connection & { socket: WebSocket; seat: Seat | null; alive: boolean };

const rooms = new Map<string, Room>();

const generateCode = (): string => {
  for (;;) {
    let code = '';
    for (let i = 0; i < ROOM_CODE_LENGTH; i += 1) code += ROOM_CODE_ALPHABET[randomInt(ROOM_CODE_ALPHABET.length)];
    if (!rooms.has(code)) return code;
  }
};

const send = (socket: WebSocket, message: ServerMessage): void => {
  if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(message));
};

const leaveSeat = (client: Client): void => {
  if (!client.seat) return;
  client.seat.room.leave(client.seat.side, client);
  client.seat = null;
};

const sit = (client: Client, room: Room, token?: string): void => {
  const result = room.join(client, token);
  if (!result.ok) {
    client.send({ t: 'error', code: result.code });
    return;
  }
  client.seat = { room, side: result.side };
  client.send({ t: 'joined', side: result.side, token: result.token, room: room.info() });
};

const handleMessage = (client: Client, text: string): void => {
  const message = parseClientMessage(text);
  if (!message) {
    client.send({ t: 'error', code: 'bad_request' });
    return;
  }

  switch (message.t) {
    case 'ping':
      client.send({ t: 'pong', at: message.at });
      return;
    case 'create': {
      leaveSeat(client);
      if (rooms.size >= MAX_ROOMS) {
        client.send({ t: 'error', code: 'server_full' });
        return;
      }
      const room = new Room(generateCode());
      rooms.set(room.code, room);
      sit(client, room);
      return;
    }
    case 'join': {
      const room = rooms.get(message.code);
      if (!room) {
        client.send({ t: 'error', code: 'not_found' });
        return;
      }
      if (client.seat?.room !== room) leaveSeat(client);
      sit(client, room, message.token);
      return;
    }
    case 'input':
      if (client.seat) client.seat.room.receiveInputs(client.seat.side, client, message.frames);
      return;
    case 'rematch':
      if (client.seat) client.seat.room.requestRematch(client.seat.side, client);
      return;
    case 'leave':
      leaveSeat(client);
      return;
  }
};

/** Liga o lobby (salas, mensagens, heartbeat e loop de 60 Hz) a um servidor WebSocket. */
export const attachLobby = (wss: WebSocketServer, options: { latencyMs?: number } = {}): (() => void) => {
  const clients = new Set<Client>();
  // Atraso artificial (em cada sentido) para testar como o jogo se comporta com ping alto.
  const delay = options.latencyMs ?? 0;
  const later = (action: () => void): void => {
    if (delay > 0) setTimeout(action, delay);
    else action();
  };

  wss.on('connection', (socket) => {
    const client: Client = {
      socket,
      seat: null,
      alive: true,
      send: (message) => later(() => send(socket, message)),
    };
    clients.add(client);
    socket.on('pong', () => {
      client.alive = true;
    });
    socket.on('message', (data) => later(() => handleMessage(client, data.toString())));
    // Passa pelo mesmo atraso das mensagens para um "leave" logo antes do fechamento chegar primeiro.
    socket.on('close', () =>
      later(() => {
        clients.delete(client);
        if (client.seat) client.seat.room.disconnect(client.seat.side, client);
        client.seat = null;
      }),
    );
  });

  // Celular em segundo plano às vezes some sem fechar a conexão: o ping detecta isso.
  const heartbeat = setInterval(() => {
    for (const client of clients) {
      if (!client.alive) {
        client.socket.terminate();
        continue;
      }
      client.alive = false;
      client.socket.ping();
    }
  }, HEARTBEAT_MS);

  // setInterval atrasa e adianta; o acumulador garante 60 ticks por segundo em média.
  let last = performance.now();
  let accumulator = 0;
  const loop = setInterval(() => {
    const now = performance.now();
    accumulator = Math.min(accumulator + (now - last) / 1000, 0.25);
    last = now;
    while (accumulator >= DT) {
      accumulator -= DT;
      for (const [code, room] of rooms) {
        room.update();
        if (room.isExpired) rooms.delete(code);
      }
    }
  }, 1000 * DT / 2);

  return () => {
    clearInterval(heartbeat);
    clearInterval(loop);
  };
};

export const roomCount = (): number => rooms.size;
