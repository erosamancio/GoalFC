import type { PlayerInput } from '../game/match';
import { type Vec, vec } from '../game/vec';

type Cross = { up: string; down: string; left: string; right: string };
type KeyMap = { move: Cross; aim: Cross };

const ARROWS: Cross = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' };
const WASD: Cross = { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD' };

/** Online: cada aparelho tem um botão só. WASD anda, setas miram e chutam. */
const ONLINE_KEYS: KeyMap = { move: WASD, aim: ARROWS };

/** Local: os dois dividem o teclado, então cada um tem uma cruz para andar e outra para mirar. */
const LOCAL_KEYS: [KeyMap, KeyMap] = [
  { move: WASD, aim: { up: 'KeyT', down: 'KeyG', left: 'KeyF', right: 'KeyH' } },
  { move: { up: 'KeyI', down: 'KeyK', left: 'KeyJ', right: 'KeyL' }, aim: ARROWS },
];

const crossKeys = (cross: Cross): string[] => [cross.up, cross.down, cross.left, cross.right];
const GAME_KEYS = new Set([...LOCAL_KEYS, ONLINE_KEYS].flatMap((map) => [...crossKeys(map.move), ...crossKeys(map.aim)]));

/**
 * Ao soltar uma diagonal, os dedos nunca largam as duas setas no mesmo instante.
 * Durante este tempo (ms) a mira não "cai" da diagonal para a reta.
 */
const DIAGONAL_GRACE_MS = 90;

const pressed = new Set<string>();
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

const readCross = (cross: Cross): Vec => vec(axis(cross.left, cross.right), axis(cross.up, cross.down));

const heldCount = (cross: Cross): number => crossKeys(cross).filter((code) => pressed.has(code)).length;

/** Lê as setas de mira de um jogador: segurar mira e carrega, soltar tudo chuta. */
class AimKeys {
  private aim = vec();
  private lastCount = 0;
  private changedAt = 0;
  private readonly cross: Cross;

  constructor(cross: Cross) {
    this.cross = cross;
  }

  read(): { aim: Vec; held: boolean } {
    const raw = readCross(this.cross);
    const count = heldCount(this.cross);
    const now = performance.now();
    const held = count > 0;
    if (count !== this.lastCount) this.changedAt = now;
    const pressedMore = count > this.lastCount;
    this.lastCount = count;

    if (held && (raw.x !== 0 || raw.y !== 0)) {
      // Apertar mais uma seta muda a mira na hora; soltar uma só muda se ficar assim por um tempo.
      if (pressedMore || now - this.changedAt >= DIAGONAL_GRACE_MS) this.aim = raw;
    }
    return { aim: this.aim, held };
  }
}

const onlineAim = new AimKeys(ONLINE_KEYS.aim);
const localAims = LOCAL_KEYS.map((map) => new AimKeys(map.aim));

const readPlayer = (map: KeyMap, aimKeys: AimKeys): PlayerInput => {
  const { aim, held } = aimKeys.read();
  return { move: readCross(map.move), aim, kickHeld: held };
};

export const readInputs = (): [PlayerInput, PlayerInput] => [
  readPlayer(LOCAL_KEYS[0], localAims[0]),
  readPlayer(LOCAL_KEYS[1], localAims[1]),
];

/** No modo online cada aparelho controla um só botão: WASD anda, setas miram e chutam. */
export const readAnyKeys = (): PlayerInput => readPlayer(ONLINE_KEYS, onlineAim);
