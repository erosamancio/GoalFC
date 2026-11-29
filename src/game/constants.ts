// Todas as medidas estão em unidades do mundo (1 unidade ≈ 1 pixel na escala 1).

export const FIELD = {
  width: 1000,
  height: 600,
  goalWidth: 170,
  goalDepth: 45,
} as const;

export const TICK_RATE = 60;
export const DT = 1 / TICK_RATE;

export const PLAYER = {
  radius: 24,
  mass: 6,
  maxSpeed: 270,
  acceleration: 1800,
  // Desaceleração quando não há tecla pressionada.
  braking: 2200,
} as const;

export const BALL = {
  radius: 11,
  mass: 1,
  // Fração da velocidade mantida por segundo (atrito do gramado).
  friction: 0.55,
  maxSpeed: 1400,
  wallRestitution: 0.86,
  playerRestitution: 0.9,
} as const;

export const KICK = {
  // Distância extra, além do encosto, em que o chute ainda pega na bola.
  reach: 16,
  // Tempo (s) segurando para chegar ao nível 2 e ao nível 3.
  levelThresholds: [0.35, 0.8],
  power: [380, 720, 1100],
  cooldown: 0.25,
} as const;

export const MATCH = {
  durationSeconds: 180,
  goalsToWin: 5,
  pauseAfterGoal: 1.6,
} as const;
