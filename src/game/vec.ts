export type Vec = { x: number; y: number };

export const vec = (x = 0, y = 0): Vec => ({ x, y });
export const add = (a: Vec, b: Vec): Vec => ({ x: a.x + b.x, y: a.y + b.y });
export const sub = (a: Vec, b: Vec): Vec => ({ x: a.x - b.x, y: a.y - b.y });
export const scale = (a: Vec, s: number): Vec => ({ x: a.x * s, y: a.y * s });
export const dot = (a: Vec, b: Vec): number => a.x * b.x + a.y * b.y;
export const length = (a: Vec): number => Math.hypot(a.x, a.y);

export const normalize = (a: Vec): Vec => {
  const len = length(a);
  return len === 0 ? vec() : scale(a, 1 / len);
};

export const clampLength = (a: Vec, max: number): Vec => {
  const len = length(a);
  return len > max ? scale(a, max / len) : a;
};
