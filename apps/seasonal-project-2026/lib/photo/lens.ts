// 망원경 렌즈가 보는 자리와 배율. 하늘은 고리 가운데를 (0, 0), 고리 반지름을 RING_RADIUS로 두고 센다.
export const RING_RADIUS = 320;
export const VIEW_RADIUS = 372; // 가장 낮은 배율에서 렌즈에 들어오는 하늘
export const POWERS = [25, 50, 75, 100, 150, 200];
export const LAST_STEP = POWERS.length - 1;
const METEOR_MIN_MS = 20_000;
const METEOR_MAX_MS = 40_000;

const EDGE_ALLOWANCE = 1.02;
const STAR_IN_VIEW = 0.55;

export interface Point { x: number; y: number }
// step: POWERS의 몇 번째 눈금인가. 눈금 사이는 소수로 둔다
export interface Aim extends Point { step: number }

export const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

// 가장 낮은 배율에 견준 크기
const SCALES = POWERS.map((power) => power / POWERS[0]);

export function magnify(step: number): number {
  const i = clamp(Math.floor(step), 0, LAST_STEP - 1);
  return SCALES[i] * (SCALES[i + 1] / SCALES[i]) ** (step - i);
}

export function stepFor(scale: number): number {
  const target = clamp(scale, 1, SCALES[LAST_STEP]);
  let i = LAST_STEP - 1;
  while (i > 0 && SCALES[i] > target) i -= 1;
  return i + Math.log(target / SCALES[i]) / Math.log(SCALES[i + 1] / SCALES[i]);
}

export const nextNumber = (step: number, direction: 1 | -1) => (direction > 0 ? Math.floor(step) + 1 : Math.ceil(step) - 1);

export function clampAim(aim: Aim): Aim {
  const step = clamp(aim.step, 0, LAST_STEP);
  const reach = VIEW_RADIUS * EDGE_ALLOWANCE - VIEW_RADIUS / magnify(step);
  return { x: clamp(aim.x, -reach, reach), y: clamp(aim.y, -reach, reach), step };
}

// at: 확대해도 그대로 둘 렌즈 위의 자리(가운데 0, 가장자리 1). 없으면 확대할 때 빈 하늘만 남지 않게 별을 찾아간다
export function zoomTo(aim: Aim, nextStep: number, stars: readonly Point[], at?: Point): Aim {
  const step = clamp(nextStep, 0, LAST_STEP);
  const before = VIEW_RADIUS / magnify(aim.step);
  const after = VIEW_RADIUS / magnify(step);
  if (at) return clampAim({ x: aim.x + at.x * (before - after), y: aim.y + at.y * (before - after), step });
  const far = (star: Point) => Math.hypot(star.x - aim.x, star.y - aim.y);
  if (step > aim.step && stars.length) {
    const nearest = stars.reduce((a, b) => (far(b) < far(a) ? b : a));
    if (far(nearest) > after * STAR_IN_VIEW) return clampAim({ x: nearest.x, y: nearest.y, step });
  }
  return clampAim({ ...aim, step });
}

export const meteorDelay = (random: () => number = Math.random) => METEOR_MIN_MS + random() * (METEOR_MAX_MS - METEOR_MIN_MS);
