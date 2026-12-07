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
  maxSpeed: 290,
  acceleration: 2300,
  // Desaceleração quando não há tecla pressionada.
  braking: 2200,
} as const;

export const BALL = {
  radius: 11,
  mass: 1,
  // Fração da velocidade mantida por segundo (atrito do gramado).
  friction: 0.6,
  maxSpeed: 1400,
  wallRestitution: 0.86,
  playerRestitution: 0.9,
} as const;

export const KICK = {
  // Distância extra, além do encosto, em que o chute ainda pega na bola.
  reach: 18,
  // Tempo (s) segurando para chegar ao nível 2 e ao nível 3.
  levelThresholds: [0.3, 0.7],
  power: [420, 760, 1150],
  cooldown: 0.25,
  // Soltou a seta um pouco antes de encostar na bola: o chute ainda sai se ela chegar nesse tempo (s).
  buffer: 0.15,
  // Quanto da velocidade que a bola já tinha sobra depois do chute.
  carry: 0.2,
} as const;

export const MATCH = {
  durationSeconds: 180,
  goalsToWin: 5,
  pauseAfterGoal: 1.6,
  // Empate no fim do tempo vira gol de ouro: quem marcar primeiro vence.
  goldenGoal: true,
} as const;
