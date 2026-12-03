import { DT } from '../game/constants';
import { createMatch, stepMatch } from '../game/match';
import { isPressed, listenToKeyboard, readInputs } from './input';
import { render, resizeCanvas } from './render';
import { playEvents } from './sound';

const canvas = document.querySelector<HTMLCanvasElement>('#game');
if (!canvas) throw new Error('Canvas #game não encontrado');

let match = createMatch();
let accumulator = 0;
let lastTime = performance.now();

listenToKeyboard(window);
resizeCanvas(canvas);
window.addEventListener('resize', () => resizeCanvas(canvas));

// Física em passo fixo (60 Hz), igual ao que o servidor vai rodar na etapa online.
const frame = (now: number): void => {
  accumulator += Math.min(0.25, (now - lastTime) / 1000);
  lastTime = now;

  if (match.phase === 'ended' && isPressed('KeyR')) match = createMatch();

  while (accumulator >= DT) {
    playEvents(stepMatch(match, readInputs(), DT));
    accumulator -= DT;
  }
  render(canvas, match);
  requestAnimationFrame(frame);
};

requestAnimationFrame(frame);
