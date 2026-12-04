import { DT, MATCH } from '../game/constants';
import { createMatch, stepMatch } from '../game/match';
import { isPressed, listenToKeyboard, readInputs } from './input';
import { render, type View } from './render';
import { playEvents } from './sound';

const VIEW: View = {
  labels: ['Azul: WASD + Espaço (segure para carregar)', 'Vermelho: setas + Enter'],
  you: null,
  endSubtitle: `Aperte R para jogar de novo · ${MATCH.goalsToWin} gols ou ${MATCH.durationSeconds / 60} min`,
  banner: null,
  corner: null,
};

/** Protótipo local: os dois jogadores dividem o mesmo teclado. */
export const startLocal = (canvas: HTMLCanvasElement): void => {
  let match = createMatch();
  let accumulator = 0;
  let lastTime = performance.now();

  listenToKeyboard(window);

  // Física em passo fixo (60 Hz), igual ao que o servidor roda no modo online.
  const frame = (now: number): void => {
    accumulator += Math.min(0.25, (now - lastTime) / 1000);
    lastTime = now;

    if (match.phase === 'ended' && isPressed('KeyR')) match = createMatch();

    while (accumulator >= DT) {
      playEvents(stepMatch(match, readInputs(), DT));
      accumulator -= DT;
    }
    render(canvas, match, VIEW);
    requestAnimationFrame(frame);
  };

  requestAnimationFrame(frame);
};
