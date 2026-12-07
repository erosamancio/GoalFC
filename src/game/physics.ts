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

const GOAL_TOP = (FIELD.height - FIELD.goalWidth) / 2;
const GOAL_BOTTOM = (FIELD.height + FIELD.goalWidth) / 2;
const isPost = (point: Vec): boolean =>
  (point.x === 0 || point.x === FIELD.width) && (point.y === GOAL_TOP || point.y === GOAL_BOTTOM);

export type WallHit = 'post' | 'wall' | null;

/**
 * Empurra um círculo para fora das paredes e das traves (as pontas dos segmentos).
 * Devolve 'post' se bateu numa trave, 'wall' numa parede e null se não bateu.
 */
const collideWithWalls = (body: Body, restitution: number): WallHit => {
  let hit: WallHit = null;
  for (const wall of WALLS) {
    const closest = closestPointOnSegment(body.position, wall);
    const offset = sub(body.position, closest);
    const distance = length(offset);
    if (distance === 0 || distance >= body.radius) continue;

    const normal = scale(offset, 1 / distance);
    body.position = add(closest, scale(normal, body.radius));
    const approachSpeed = dot(body.velocity, normal);
    if (approachSpeed < 0) {
      body.velocity = sub(body.velocity, scale(normal, (1 + restitution) * approachSpeed));
      if (hit !== 'post') hit = isPost(closest) ? 'post' : 'wall';
    }
  }
  return hit;
};

/** Faz a bola quicar nas paredes e nas traves. */
export const collideBallWithWalls = (ball: Body): WallHit => collideWithWalls(ball, BALL.wallRestitution);

/**
 * Os botões ficam dentro do campo, mas podem entrar na própria baliza (ou na do adversário)
 * para salvar uma bola em cima da linha. As traves são sólidas para eles também.
 */
export const keepPlayerInField = (player: Body): void => {
  collideWithWalls(player, 0);
  // Rede de segurança: nunca deixa o botão escapar do contorno por um passo grande demais.
  const r = player.radius;
  const insideGoalMouth = player.position.y > GOAL_TOP && player.position.y < GOAL_BOTTOM;
  const minX = insideGoalMouth ? -FIELD.goalDepth + r : r;
  const maxX = insideGoalMouth ? FIELD.width + FIELD.goalDepth - r : FIELD.width - r;
  const { x, y } = player.position;
  const clampedX = Math.max(minX, Math.min(maxX, x));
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
