import { FIELD } from '../game/constants';
import type { MatchEvent, MatchState } from '../game/match';
import { length, type Vec, vec } from '../game/vec';

/**
 * Efeitos só visuais (não mexem na partida): rastro da bola, tremida de tela,
 * confete no gol e textos como "TRAVE!". Tudo some sozinho em menos de 2 segundos.
 */

type Particle = { x: number; y: number; vx: number; vy: number; life: number; maxLife: number; color: string; size: number };
type Popup = { text: string; x: number; y: number; life: number; maxLife: number; color: string; size: number };

const TEAM_COLORS = ['#3b82f6', '#ef4444'];
const CONFETTI = ['#facc15', '#ffffff', '#22c55e'];
const TRAIL_LENGTH = 12;
const TRAIL_MIN_SPEED = 430;
const MAX_PARTICLES = 220;

let particles: Particle[] = [];
let popups: Popup[] = [];
let trail: Vec[] = [];
let shake = 0;
let lastUpdate = 0;

const burst = (x: number, y: number, count: number, colors: string[], speed: number, life: number): void => {
  for (let i = 0; i < count && particles.length < MAX_PARTICLES; i += 1) {
    const angle = Math.random() * Math.PI * 2;
    const velocity = speed * (0.35 + Math.random() * 0.65);
    particles.push({
      x,
      y,
      vx: Math.cos(angle) * velocity,
      vy: Math.sin(angle) * velocity,
      life,
      maxLife: life,
      color: colors[i % colors.length],
      size: 3 + Math.random() * 4,
    });
  }
};

const popup = (text: string, x: number, y: number, color: string, size = 34, life = 1.1): void => {
  popups.push({ text, x, y, life, maxLife: life, color, size });
};

/** Dispara os efeitos dos eventos de um tick. `state` dá as posições do momento. */
export const playEffects = (events: MatchEvent[], state: MatchState): void => {
  const ball = state.ball.position;
  for (const event of events) {
    switch (event.type) {
      case 'kick':
        if (event.level >= 2) burst(ball.x, ball.y, event.level * 5, ['#ffffff', '#d9f99d'], 120 * event.level, 0.35);
        if (event.level === 3) shake = Math.max(shake, 5);
        break;
      case 'post':
        popup('TRAVE!', ball.x, ball.y - 30, '#facc15', 30);
        shake = Math.max(shake, 4);
        break;
      case 'goal': {
        const goalX = event.scorer === 0 ? FIELD.width : 0;
        burst(goalX, FIELD.height / 2, 70, [TEAM_COLORS[event.scorer], ...CONFETTI], 420, 1.4);
        shake = Math.max(shake, 10);
        break;
      }
      case 'golden':
        popup('GOL DE OURO!', FIELD.width / 2, FIELD.height / 2 - 120, '#facc15', 48, 2);
        shake = Math.max(shake, 6);
        break;
      default:
        break;
    }
  }
};

/** Limpa tudo (nova partida, saída do menu). */
export const clearEffects = (): void => {
  particles = [];
  popups = [];
  trail = [];
  shake = 0;
};

const update = (state: MatchState): void => {
  const now = performance.now();
  const dt = lastUpdate === 0 ? 0 : Math.min(0.05, (now - lastUpdate) / 1000);
  lastUpdate = now;

  particles = particles.filter((p) => (p.life -= dt) > 0);
  for (const p of particles) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= 1 - 2.5 * dt;
    p.vy *= 1 - 2.5 * dt;
  }
  popups = popups.filter((p) => (p.life -= dt) > 0);
  shake = Math.max(0, shake - 30 * dt);

  const ball = state.ball.position;
  const fast = length(state.ball.velocity) > TRAIL_MIN_SPEED && state.phase === 'playing';
  const jumped = trail.length > 0 && length(vec(ball.x - trail[0].x, ball.y - trail[0].y)) > 120;
  if (jumped) trail = [];
  if (fast) trail.unshift(vec(ball.x, ball.y));
  else trail.splice(-2, 2);
  if (trail.length > TRAIL_LENGTH) trail.length = TRAIL_LENGTH;
};

/** Deslocamento da câmera para a tremida (em unidades do mundo). */
export const shakeOffset = (): Vec =>
  shake <= 0 ? vec() : vec((Math.random() * 2 - 1) * shake, (Math.random() * 2 - 1) * shake);

/** Desenha o rastro (embaixo da bola). Chame uma vez por quadro, antes da bola. */
export const drawTrail = (ctx: CanvasRenderingContext2D, state: MatchState): void => {
  update(state);
  const radius = state.ball.radius;
  trail.forEach((point, index) => {
    const fade = 1 - index / TRAIL_LENGTH;
    ctx.fillStyle = `rgba(255,255,255,${0.35 * fade})`;
    ctx.beginPath();
    ctx.arc(point.x, point.y, radius * (0.4 + 0.6 * fade), 0, Math.PI * 2);
    ctx.fill();
  });
};

/** Desenha partículas e textos (por cima de tudo, menos do placar). */
export const drawEffects = (ctx: CanvasRenderingContext2D): void => {
  for (const p of particles) {
    ctx.globalAlpha = Math.min(1, (p.life / p.maxLife) * 1.5);
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const p of popups) {
    const progress = 1 - p.life / p.maxLife;
    ctx.globalAlpha = Math.min(1, (p.life / p.maxLife) * 2.5);
    const scale = progress < 0.15 ? 0.6 + (progress / 0.15) * 0.5 : 1.1 - Math.min(0.1, progress * 0.2);
    ctx.font = `900 ${Math.round(p.size * scale)}px system-ui, sans-serif`;
    ctx.lineWidth = 6;
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.strokeText(p.text, p.x, p.y - progress * 30);
    ctx.fillStyle = p.color;
    ctx.fillText(p.text, p.x, p.y - progress * 30);
  }
  ctx.globalAlpha = 1;
};
