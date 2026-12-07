import { spawn } from 'node:child_process';
import { defineConfig, type Plugin } from 'vite';

const GAME_SERVER_PORT = Number(process.env.GAME_SERVER_PORT ?? 3001);

/** No `npm run dev` o servidor de salas sobe junto com o Vite (e reinicia sozinho ao editar o código). */
const gameServer = (): Plugin => ({
  name: 'goalfc-game-server',
  apply: 'serve',
  configureServer(server) {
    const child = spawn(process.execPath, ['--import', 'tsx', '--watch', 'src/server/index.ts'], {
      stdio: 'inherit',
      env: { ...process.env, PORT: String(GAME_SERVER_PORT) },
    });
    server.httpServer?.on('close', () => child.kill());
    process.on('exit', () => child.kill());
  },
});

export default defineConfig({
  plugins: [gameServer()],
  server: {
    host: true,
    proxy: { '/ws': { target: `ws://localhost:${GAME_SERVER_PORT}`, ws: true } },
  },
});
