import { FIELD, KICK } from '../game/constants';
import { kickLevel, type MatchState, type Player, type Side } from '../game/match';

const COLORS = {
  background: '#0d1b14',
  grassLight: '#2f8f4e',
  grassDark: '#2a8146',
  line: 'rgba(255,255,255,0.85)',
  goalNet: 'rgba(255,255,255,0.18)',
  teams: ['#3b82f6', '#ef4444'] as [string, string],
  teamNames: ['Azul', 'Vermelho'] as [string, string],
  text: '#f5f5f4',
};

const MARGIN = 70;
const HUD = 70;
const VIEW_WIDTH = FIELD.width + 2 * (FIELD.goalDepth + MARGIN);
const VIEW_HEIGHT = FIELD.height + HUD + MARGIN;

export const resizeCanvas = (canvas: HTMLCanvasElement): void => {
  const ratio = window.devicePixelRatio || 1;
  canvas.width = Math.floor(window.innerWidth * ratio);
  canvas.height = Math.floor(window.innerHeight * ratio);
};

const drawPitch = (ctx: CanvasRenderingContext2D): void => {
  const { width: w, height: h, goalWidth, goalDepth } = FIELD;
  const stripes = 10;
  for (let i = 0; i < stripes; i += 1) {
    ctx.fillStyle = i % 2 === 0 ? COLORS.grassLight : COLORS.grassDark;
    ctx.fillRect((w / stripes) * i, 0, w / stripes, h);
  }

  const goalTop = (h - goalWidth) / 2;
  ctx.fillStyle = COLORS.goalNet;
  ctx.fillRect(-goalDepth, goalTop, goalDepth, goalWidth);
  ctx.fillRect(w, goalTop, goalDepth, goalWidth);

  ctx.strokeStyle = COLORS.line;
  ctx.lineWidth = 4;
  ctx.strokeRect(0, 0, w, h);
  ctx.beginPath();
  ctx.moveTo(w / 2, 0);
  ctx.lineTo(w / 2, h);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(w / 2, h / 2, 80, 0, Math.PI * 2);
  ctx.stroke();

  const boxDepth = 130;
  const boxHeight = 300;
  ctx.strokeRect(0, (h - boxHeight) / 2, boxDepth, boxHeight);
  ctx.strokeRect(w - boxDepth, (h - boxHeight) / 2, boxDepth, boxHeight);

  ctx.lineWidth = 6;
  ctx.strokeStyle = '#ffffff';
  ctx.strokeRect(-goalDepth, goalTop, goalDepth, goalWidth);
  ctx.strokeRect(w, goalTop, goalDepth, goalWidth);
};

export type Banner = { title: string; subtitle: string; color?: string };

/** O que muda entre o modo local e o online: textos do placar, faixas e quem é você. */
export type View = {
  labels: [string, string];
  you: Side | null;
  endSubtitle: string;
  banner: Banner | null;
  corner: string | null;
};

const drawYouMarker = (ctx: CanvasRenderingContext2D, player: Player): void => {
  const { x, y } = player.position;
  const top = y - player.radius - 14;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(x - 8, top - 10);
  ctx.lineTo(x + 8, top - 10);
  ctx.lineTo(x, top);
  ctx.closePath();
  ctx.fill();
};

const drawPlayer = (ctx: CanvasRenderingContext2D, player: Player): void => {
  const { x, y } = player.position;
  const color = COLORS.teams[player.side];

  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath();
  ctx.arc(x + 3, y + 4, player.radius, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, player.radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(x, y, player.radius * 0.6, 0, Math.PI * 2);
  ctx.stroke();

  if (player.kickCharge > 0) {
    const level = kickLevel(player.kickCharge);
    const fullCharge = KICK.levelThresholds[KICK.levelThresholds.length - 1];
    const progress = Math.min(1, player.kickCharge / fullCharge);
    ctx.strokeStyle = ['#facc15', '#fb923c', '#f43f5e'][level - 1];
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(x, y, player.radius + 8, -Math.PI / 2, -Math.PI / 2 + progress * Math.PI * 2);
    ctx.stroke();
  }
};

const drawBall = (ctx: CanvasRenderingContext2D, state: MatchState): void => {
  const { position, radius } = state.ball;
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath();
  ctx.arc(position.x + 2, position.y + 3, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(position.x, position.y, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#111827';
  ctx.lineWidth = 1.5;
  ctx.stroke();
};

const formatTime = (seconds: number): string => {
  const whole = Math.ceil(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
};

const drawHud = (ctx: CanvasRenderingContext2D, state: MatchState, view: View): void => {
  const centerX = FIELD.width / 2;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 40px system-ui, sans-serif';
  ctx.fillStyle = COLORS.teams[0];
  ctx.fillText(String(state.score[0]), centerX - 90, -HUD / 2);
  ctx.fillStyle = COLORS.teams[1];
  ctx.fillText(String(state.score[1]), centerX + 90, -HUD / 2);
  ctx.fillStyle = COLORS.text;
  ctx.font = 'bold 28px system-ui, sans-serif';
  ctx.fillText(formatTime(state.timeLeft), centerX, -HUD / 2);

  ctx.font = '600 16px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = COLORS.teams[0];
  ctx.fillText(view.labels[0], 0, -HUD / 2);
  ctx.textAlign = 'right';
  ctx.fillStyle = COLORS.teams[1];
  ctx.fillText(view.labels[1], FIELD.width, -HUD / 2);

  if (view.corner) {
    ctx.font = '600 14px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(245,245,244,0.6)';
    ctx.fillText(view.corner, FIELD.width, FIELD.height + 22);
  }
};

const drawBanner = (ctx: CanvasRenderingContext2D, title: string, subtitle: string, color: string): void => {
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillRect(0, FIELD.height / 2 - 70, FIELD.width, 140);
  ctx.textAlign = 'center';
  ctx.fillStyle = color;
  ctx.font = 'bold 56px system-ui, sans-serif';
  ctx.fillText(title, FIELD.width / 2, FIELD.height / 2 - 12);
  ctx.fillStyle = COLORS.text;
  ctx.font = '600 20px system-ui, sans-serif';
  ctx.fillText(subtitle, FIELD.width / 2, FIELD.height / 2 + 40);
};

const teamColor = (side: Side | null): string => (side === null ? COLORS.text : COLORS.teams[side]);

export const teamName = (side: Side): string => COLORS.teamNames[side];
export { teamColor };

export const render = (canvas: HTMLCanvasElement, state: MatchState, view: View): void => {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = COLORS.background;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const zoom = Math.min(canvas.width / VIEW_WIDTH, canvas.height / VIEW_HEIGHT);
  const offsetX = (canvas.width - FIELD.width * zoom) / 2;
  const offsetY = (canvas.height - (FIELD.height + HUD) * zoom) / 2 + HUD * zoom;
  ctx.setTransform(zoom, 0, 0, zoom, offsetX, offsetY);

  drawPitch(ctx);
  state.players.forEach((player) => drawPlayer(ctx, player));
  if (view.you !== null) drawYouMarker(ctx, state.players[view.you]);
  drawBall(ctx, state);
  drawHud(ctx, state, view);

  if (view.banner) {
    drawBanner(ctx, view.banner.title, view.banner.subtitle, view.banner.color ?? COLORS.text);
  } else if (state.phase === 'goal' && state.lastScorer !== null) {
    drawBanner(ctx, 'GOL!', `Ponto do ${COLORS.teamNames[state.lastScorer]}`, teamColor(state.lastScorer));
  } else if (state.phase === 'ended') {
    const title = state.winner === null ? 'Empate' : `${COLORS.teamNames[state.winner]} venceu!`;
    drawBanner(ctx, title, view.endSubtitle, teamColor(state.winner));
  }
};
