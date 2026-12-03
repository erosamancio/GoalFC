import { BALL, FIELD, PLAYER } from './constants';
import { add, clampLength, dot, length, normalize, scale, sub, type Vec, vec } from './vec';

export type Body = {
  position: Vec;
  velocity: Vec;
  radius: number;
  mass: number;
};

type Segment = { a: Vec; b: Vec };

const buildWalls = (): Segment[] => {
  const { width: w, height: h, goalWidth, goalDepth: d } = FIELD;
  const top = (h - goalWidth) / 2;
  const bottom = (h + goalWidth) / 2;
  // Contorno do campo com as duas balizas, em sentido horário.
  const outline: Vec[] = [
    vec(0, 0), vec(w, 0),
    vec(w, top), vec(w + d, top), vec(w + d, bottom), vec(w, bottom),
    vec(w, h), vec(0, h),
    vec(0, bottom), vec(-d, bottom), vec(-d, top), vec(0, top),
  ];
  return outline.map((a, i) => ({ a, b: outline[(i + 1) % outline.length] }));
};

export const WALLS = buildWalls();

const closestPointOnSegment = (p: Vec, { a, b }: Segment): Vec => {
  const ab = sub(b, a);
  const t = Math.max(0, Math.min(1, dot(sub(p, a), ab) / dot(ab, ab)));
  return add(a, scale(ab, t));
};

/** Faz a bola quicar nas paredes e nas traves (as pontas dos segmentos). */
export const collideBallWithWalls = (ball: Body): boolean => {
  let bounced = false;
  for (const wall of WALLS) {
    const closest = closestPointOnSegment(ball.position, wall);
    const offset = sub(ball.position, closest);
    const distance = length(offset);
    if (distance === 0 || distance >= ball.radius) continue;

    const normal = scale(offset, 1 / distance);
    ball.position = add(closest, scale(normal, ball.radius));
    const approachSpeed = dot(ball.velocity, normal);
    if (approachSpeed < 0) {
      ball.velocity = sub(ball.velocity, scale(normal, (1 + BALL.wallRestitution) * approachSpeed));
      bounced = true;
    }
  }
  return bounced;
};

/** Os botões ficam dentro do campo e não entram nas balizas. */
export const keepPlayerInField = (player: Body): void => {
  const r = player.radius;
  const { x, y } = player.position;
  const clampedX = Math.max(r, Math.min(FIELD.width - r, x));
  const clampedY = Math.max(r, Math.min(FIELD.height - r, y));
  if (clampedX !== x) player.velocity = vec(0, player.velocity.y);
  if (clampedY !== y) player.velocity = vec(player.velocity.x, 0);
  player.position = vec(clampedX, clampedY);
};

/** Colisão elástica entre dois círculos, com separação proporcional à massa. */
export const collideBodies = (first: Body, second: Body, restitution: number): boolean => {
  const offset = sub(second.position, first.position);
  const distance = length(offset);
  const minDistance = first.radius + second.radius;
  if (distance === 0 || distance >= minDistance) return false;

  const normal = scale(offset, 1 / distance);
  const inverseFirst = 1 / first.mass;
  const inverseSecond = 1 / second.mass;
  const inverseTotal = inverseFirst + inverseSecond;

  const overlap = minDistance - distance;
  first.position = sub(first.position, scale(normal, (overlap * inverseFirst) / inverseTotal));
  second.position = add(second.position, scale(normal, (overlap * inverseSecond) / inverseTotal));

  const closingSpeed = dot(sub(second.velocity, first.velocity), normal);
  if (closingSpeed >= 0) return true;

  const impulse = (-(1 + restitution) * closingSpeed) / inverseTotal;
  first.velocity = sub(first.velocity, scale(normal, impulse * inverseFirst));
  second.velocity = add(second.velocity, scale(normal, impulse * inverseSecond));
  return true;
};

/** Acelera o botão na direção pedida, sempre limitado à mesma velocidade máxima para os dois. */
export const steerPlayer = (player: Body, direction: Vec, dt: number): void => {
  const wanted = normalize(direction);
  if (wanted.x === 0 && wanted.y === 0) {
    const speed = length(player.velocity);
    const reduced = Math.max(0, speed - PLAYER.braking * dt);
    player.velocity = speed === 0 ? vec() : scale(player.velocity, reduced / speed);
  } else {
    const target = scale(wanted, PLAYER.maxSpeed);
    const change = clampLength(sub(target, player.velocity), PLAYER.acceleration * dt);
    player.velocity = add(player.velocity, change);
  }
  player.position = add(player.position, scale(player.velocity, dt));
};

export const moveBall = (ball: Body, dt: number): void => {
  ball.velocity = scale(clampLength(ball.velocity, BALL.maxSpeed), Math.pow(BALL.friction, dt));
  if (length(ball.velocity) < 4) ball.velocity = vec();
  ball.position = add(ball.position, scale(ball.velocity, dt));
};
