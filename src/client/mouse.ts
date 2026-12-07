import { normalize, sub, type Vec, vec } from '../game/vec';
import { screenToWorld } from './render';

/**
 * Chute com o mouse: o ponteiro mira (a seta aponta do seu botão para ele),
 * segurar o botão esquerdo carrega e soltar chuta. Só mouse de verdade: toque usa o joystick.
 */
export class MouseAim {
  private readonly canvas: HTMLCanvasElement;
  private client: Vec | null = null;
  private held = false;
  private aim = vec();

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    canvas.addEventListener('pointermove', this.onMove);
    canvas.addEventListener('pointerdown', this.onDown);
    window.addEventListener('pointerup', this.onUp);
    window.addEventListener('blur', this.onBlur);
    canvas.addEventListener('contextmenu', this.onContextMenu);
    canvas.style.cursor = 'crosshair';
  }

  /** Mira (do botão até o ponteiro) e se o clique está segurado. */
  read(playerPosition: Vec): { aim: Vec; held: boolean } {
    if (this.client) {
      const target = screenToWorld(this.canvas, this.client.x, this.client.y);
      const direction = normalize(sub(target, playerPosition));
      // Ponteiro em cima do próprio botão: mantém a mira anterior.
      if (direction.x !== 0 || direction.y !== 0) this.aim = direction;
    }
    return { aim: this.aim, held: this.held };
  }

  dispose(): void {
    this.canvas.removeEventListener('pointermove', this.onMove);
    this.canvas.removeEventListener('pointerdown', this.onDown);
    window.removeEventListener('pointerup', this.onUp);
    window.removeEventListener('blur', this.onBlur);
    this.canvas.removeEventListener('contextmenu', this.onContextMenu);
    this.canvas.style.cursor = '';
    this.held = false;
  }

  private readonly onMove = (event: PointerEvent): void => {
    if (event.pointerType !== 'mouse') return;
    this.client = vec(event.clientX, event.clientY);
  };

  private readonly onDown = (event: PointerEvent): void => {
    if (event.pointerType !== 'mouse' || event.button !== 0) return;
    event.preventDefault();
    this.client = vec(event.clientX, event.clientY);
    this.held = true;
  };

  private readonly onUp = (event: PointerEvent): void => {
    if (event.pointerType !== 'mouse' || event.button !== 0) return;
    this.held = false;
  };

  private readonly onBlur = (): void => {
    this.held = false;
  };

  private readonly onContextMenu = (event: MouseEvent): void => event.preventDefault();
}
