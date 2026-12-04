import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { WebSocketServer } from 'ws';
import { WS_PATH } from '../shared/protocol';
import { attachLobby, roomCount } from './lobby';

const PORT = Number(process.env.PORT ?? 3000);
const STATIC_DIR = resolve(process.env.STATIC_DIR ?? 'dist');

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
};

const fileFor = async (urlPath: string): Promise<string | null> => {
  const safe = normalize(decodeURIComponent(urlPath)).replace(/^(\.\.[/\\])+/, '');
  const candidate = join(STATIC_DIR, safe);
  if (!candidate.startsWith(STATIC_DIR)) return null;
  const info = await stat(candidate).catch(() => null);
  if (info?.isFile()) return candidate;
  // Qualquer outro caminho (como um link de sala) abre o jogo.
  return join(STATIC_DIR, 'index.html');
};

const serveStatic = async (request: IncomingMessage, response: ServerResponse): Promise<void> => {
  const url = new URL(request.url ?? '/', 'http://localhost');
  if (url.pathname === '/health') {
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ ok: true, rooms: roomCount() }));
    return;
  }
  const file = await fileFor(url.pathname);
  const info = file ? await stat(file).catch(() => null) : null;
  if (!file || !info) {
    response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    response.end('Rode "npm run build" antes de "npm start".');
    return;
  }
  const immutable = file.includes(`${join(STATIC_DIR, 'assets')}`);
  response.writeHead(200, {
    'content-type': MIME[extname(file)] ?? 'application/octet-stream',
    'cache-control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
  });
  createReadStream(file).pipe(response);
};

const server = createServer((request, response) => {
  serveStatic(request, response).catch(() => {
    response.writeHead(500);
    response.end();
  });
});

const wss = new WebSocketServer({ server, path: WS_PATH, maxPayload: 4096 });
attachLobby(wss, { latencyMs: Number(process.env.SIMULATED_LATENCY_MS ?? 0) });

server.listen(PORT, () => {
  console.log(`GoalFC rodando em http://localhost:${PORT} (WebSocket em ${WS_PATH})`);
});
