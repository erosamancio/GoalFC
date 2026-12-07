import { DT, MATCH } from '../game/constants';
import { createMatch, stepMatch } from '../game/match';
import { clearEffects, playEffects } from './effects';
import { isPressed, listenToKeyboard, readInputs } from './input';
import { MouseAim } from './mouse';
import { render, type View } from './render';
import { blendPositions, positionsOf, withPositions } from './smooth';
import { playEvents } from './sound';

const VIEW: View = {
  labels: ['Azul: WASD anda · TFGH mira e chuta', 'Vermelho: IJKL anda · setas ou mouse miram e chutam'],
  you: null,
  endSubtitle: `Aperte R para jogar de novo · ${MATCH.goalsToWin} gols ou ${MATCH.durationSeconds / 60} min`,
  banner: null,
  corner: 'Segure a mira para carregar, solte para chutar',
};

/** Protótipo local: os dois jogadores dividem o mesmo teclado. */
export const startLocal = (canvas: HTMLCanvasElement): void => {
  let match = createMatch();
  let previous = positionsOf(match);
  let accumulator = 0;
  let lastTime = performance.now();

  listenToKeyboard(window);
  clearEffects();
  // No mesmo teclado, o mouse fica com o Vermelho (a mão direita já está desse lado).
  const mouse = new MouseAim(canvas);

  const readAll = () => {
    const inputs = readInputs();
    const red = inputs[1];
    const pointer = mouse.read(match.players[1].position);
    inputs[1] = { ...red, aim: red.kickHeld ? red.aim : pointer.aim, kickHeld: red.kickHeld || pointer.held };
    return inputs;
  };

  // Física em passo fixo (60 Hz), igual ao que o servidor roda no modo online.
  const frame = (now: number): void => {
    accumulator += Math.min(0.25, (now - lastTime) / 1000);
    lastTime = now;

    if (match.phase === 'ended' && isPressed('KeyR')) {
      match = createMatch();
      clearEffects();
    }

    while (accumulator >= DT) {
      previous = positionsOf(match);
      const events = stepMatch(match, readAll(), DT);
      playEvents(events);
      playEffects(events, match);
      accumulator -= DT;
    }
    render(canvas, withPositions(match, blendPositions(previous, positionsOf(match), accumulator / DT)), VIEW);
    requestAnimationFrame(frame);
  };

  requestAnimationFrame(frame);
};
