import type { PlayerInput } from '../game/match';
import { vec } from '../game/vec';

type KeyMap = { up: string; down: string; left: string; right: string; kick: string[] };

// No protótipo local os dois jogadores dividem o teclado.
const KEY_MAPS: [KeyMap, KeyMap] = [
  { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD', kick: ['Space'] },
  { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', kick: ['Enter', 'NumpadEnter', 'Slash'] },
];

const pressed = new Set<string>();
const GAME_KEYS = new Set(KEY_MAPS.flatMap((map) => [map.up, map.down, map.left, map.right, ...map.kick]));

let listening = false;

export const listenToKeyboard = (target: Window): void => {
  if (listening) return;
  listening = true;
  target.addEventListener('keydown', (event) => {
    if (GAME_KEYS.has(event.code)) event.preventDefault();
    pressed.add(event.code);
  });
  target.addEventListener('keyup', (event) => pressed.delete(event.code));
  target.addEventListener('blur', () => pressed.clear());
};

export const isPressed = (code: string): boolean => pressed.has(code);

const axis = (negative: string, positive: string): number =>
  (pressed.has(positive) ? 1 : 0) - (pressed.has(negative) ? 1 : 0);

const readPlayer = (map: KeyMap): PlayerInput => ({
  move: vec(axis(map.left, map.right), axis(map.up, map.down)),
  kickHeld: map.kick.some((code) => pressed.has(code)),
});

export const readInputs = (): [PlayerInput, PlayerInput] => [readPlayer(KEY_MAPS[0]), readPlayer(KEY_MAPS[1])];

/** No modo online cada aparelho controla um só botão: vale WASD ou setas, Espaço ou Enter. */
export const readAnyKeys = (): PlayerInput => {
  const [first, second] = readInputs();
  const move = vec(first.move.x + second.move.x, first.move.y + second.move.y);
  return {
    move: vec(Math.sign(move.x), Math.sign(move.y)),
    kickHeld: first.kickHeld || second.kickHeld,
  };
};
