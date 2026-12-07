import type { PlayerInput } from '../game/match';
import { vec } from '../game/vec';

const STICK_RADIUS = 56;
const DEAD_ZONE = 0.22;

/** Mantém o dedo "preso" ao controle mesmo saindo da área; se o navegador recusar, segue sem. */
const capture = (element: HTMLElement, pointerId: number): void => {
  try {
    element.setPointerCapture(pointerId);
  } catch {
    // Sem captura o controle ainda funciona enquanto o dedo estiver na área.
  }
};

export const isTouchDevice = (): boolean => window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;

/**
 * Controles de toque: um joystick que aparece onde o polegar encosta na metade esquerda
 * da tela e um botão de chute à direita (segure para carregar, solte para chutar).
 */
export class TouchControls {
  private readonly root: HTMLElement;
  private readonly base: HTMLElement;
  private readonly knob: HTMLElement;
  private readonly kickButton: HTMLElement;
  private stickPointer: number | null = null;
  private origin = vec();
  private direction = vec();
  private aim = vec();
  private kickPointer: number | null = null;

  constructor(root: HTMLElement) {
    this.root = root;
    const zone = root.querySelector<HTMLElement>('.stick-zone');
    const base = root.querySelector<HTMLElement>('.stick-base');
    const knob = root.querySelector<HTMLElement>('.stick-knob');
    const kick = root.querySelector<HTMLElement>('.kick-button');
    if (!zone || !base || !knob || !kick) throw new Error('Controles de toque incompletos no HTML');
    this.base = base;
    this.knob = knob;
    this.kickButton = kick;

    zone.addEventListener('pointerdown', (event) => this.startStick(event, zone));
    zone.addEventListener('pointermove', (event) => this.moveStick(event));
    zone.addEventListener('pointerup', (event) => this.endStick(event));
    zone.addEventListener('pointercancel', (event) => this.endStick(event));

    kick.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      capture(kick, event.pointerId);
      this.kickPointer = event.pointerId;
      kick.classList.add('pressed');
      navigator.vibrate?.(10);
    });
    const releaseKick = (event: PointerEvent): void => {
      if (event.pointerId !== this.kickPointer) return;
      this.kickPointer = null;
      kick.classList.remove('pressed');
    };
    kick.addEventListener('pointerup', releaseKick);
    kick.addEventListener('pointercancel', releaseKick);
  }

  show(visible: boolean): void {
    this.root.hidden = !visible;
    if (!visible) this.reset();
  }

  get active(): boolean {
    return this.stickPointer !== null || this.kickPointer !== null;
  }

  /**
   * No toque a mira é a direção do joystick (e fica guardada se o polegar sair antes de soltar o chute).
   * Sem joystick, o chute vai na direção da bola.
   */
  read(): PlayerInput {
    const kickHeld = this.kickPointer !== null;
    if (this.direction.x !== 0 || this.direction.y !== 0) this.aim = this.direction;
    else if (!kickHeld) this.aim = vec();
    return { move: this.direction, aim: this.aim, kickHeld };
  }

  /** Atualiza o anel do botão de chute conforme a carga (0 a 1). */
  setCharge(progress: number): void {
    this.kickButton.style.setProperty('--charge', String(progress));
  }

  reset(): void {
    this.stickPointer = null;
    this.kickPointer = null;
    this.direction = vec();
    this.aim = vec();
    this.base.hidden = true;
    this.kickButton.classList.remove('pressed');
  }

  private startStick(event: PointerEvent, zone: HTMLElement): void {
    if (this.stickPointer !== null) return;
    event.preventDefault();
    capture(zone, event.pointerId);
    this.stickPointer = event.pointerId;
    this.origin = vec(event.clientX, event.clientY);
    this.base.hidden = false;
    this.base.style.transform = `translate(${event.clientX}px, ${event.clientY}px)`;
    this.placeKnob(0, 0);
  }

  private moveStick(event: PointerEvent): void {
    if (event.pointerId !== this.stickPointer) return;
    const dx = event.clientX - this.origin.x;
    const dy = event.clientY - this.origin.y;
    const distance = Math.hypot(dx, dy);
    const clamped = Math.min(distance, STICK_RADIUS);
    const nx = distance === 0 ? 0 : dx / distance;
    const ny = distance === 0 ? 0 : dy / distance;
    this.placeKnob(nx * clamped, ny * clamped);
    // Os dois botões têm a mesma velocidade: o joystick só escolhe a direção.
    this.direction = clamped / STICK_RADIUS < DEAD_ZONE ? vec() : vec(nx, ny);
  }

  private endStick(event: PointerEvent): void {
    if (event.pointerId !== this.stickPointer) return;
    this.stickPointer = null;
    this.direction = vec();
    this.base.hidden = true;
  }

  private placeKnob(x: number, y: number): void {
    this.knob.style.transform = `translate(${x}px, ${y}px)`;
  }
}
