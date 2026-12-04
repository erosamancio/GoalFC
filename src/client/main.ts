import { normalizeRoomCode, ROOM_CODE_LENGTH } from '../shared/protocol';
import { startLocal } from './local';
import { type OnlineIntent, startOnline } from './online';
import { render, resizeCanvas } from './render';
import { createMatch } from '../game/match';
import { isTouchDevice } from './touch';
import { hidePanel, showMenu } from './ui';

const canvas = document.querySelector<HTMLCanvasElement>('#game');
if (!canvas) throw new Error('Canvas #game não encontrado');

resizeCanvas(canvas);
window.addEventListener('resize', () => resizeCanvas(canvas));

/** No celular, tenta tela cheia e paisagem. Só funciona a partir de um toque, e nem todo navegador deixa. */
const goFullscreen = async (): Promise<void> => {
  if (!isTouchDevice() || document.fullscreenElement) return;
  try {
    await document.documentElement.requestFullscreen?.();
    await (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.('landscape');
  } catch {
    // Sem tela cheia o jogo funciona igual.
  }
};

const play = (intent: OnlineIntent): void => {
  void goFullscreen();
  startOnline(canvas, intent, menu);
};

const menu = (notice = ''): void => {
  render(canvas, createMatch(), { labels: ['', ''], you: null, endSubtitle: '', banner: null, corner: null });
  showMenu(
    {
      create: () => play({ kind: 'create' }),
      join: (code) => play({ kind: 'join', code }),
      local: () => {
        hidePanel();
        startLocal(canvas);
      },
    },
    notice,
  );
};

const linkedCode = normalizeRoomCode(new URLSearchParams(location.search).get('sala') ?? '');
if (linkedCode.length === ROOM_CODE_LENGTH) startOnline(canvas, { kind: 'join', code: linkedCode }, menu);
else menu();
