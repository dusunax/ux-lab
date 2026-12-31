import { expect, it } from 'vitest';
import { clampAim, LAST_STEP, magnify, meteorDelay, nextNumber, stepFor, VIEW_RADIUS, zoomTo } from './lens';

const STARS = [{ x: 100, y: 40 }, { x: -200, y: 0 }];

it('눈금 사이의 배율도 이어지고, 배율에서 눈금을 되찾는다', () => {
  expect([0, 1, 5].map(magnify)).toEqual([1, 2, 8]);
  expect(magnify(4.5)).toBeGreaterThan(magnify(4));
  [1, 1.5, 3.7, 8].forEach((mag) => expect(magnify(stepFor(mag))).toBeCloseTo(mag));
});

it('한 단계씩 바꾸면 눈금 사이에서는 가장 가까운 다음 숫자로 간다', () => {
  expect([0, 2, 2.4].map((step) => nextNumber(step, 1))).toEqual([1, 3, 3]);
  expect([5, 2, 2.4].map((step) => nextNumber(step, -1))).toEqual([4, 1, 2]);
});

it('커서를 두고 확대하면 커서 아래의 하늘은 그대로 있다', () => {
  const from = { x: 20, y: -10, step: 1 };
  const at = { x: 0.4, y: -0.3 };
  const skyUnder = (aim: typeof from) => [aim.x + at.x * VIEW_RADIUS / magnify(aim.step), aim.y + at.y * VIEW_RADIUS / magnify(aim.step)];
  const to = zoomTo(from, 3, STARS, at);
  skyUnder(to).forEach((v, i) => expect(v).toBeCloseTo(skyUnder(from)[i]));
});

it('커서 없이 확대했을 때 별이 렌즈에서 벗어나면 가장 가까운 별을 가운데에 둔다', () => {
  expect(zoomTo({ x: 60, y: 30, step: 0 }, LAST_STEP, STARS)).toMatchObject({ x: 100, y: 40, step: LAST_STEP });
  expect(zoomTo({ x: 95, y: 40, step: 0 }, LAST_STEP, STARS)).toMatchObject({ x: 95, y: 40 });
  expect(zoomTo({ x: 10, y: 0, step: 1 }, 4, [])).toMatchObject({ x: 10, y: 0 });
});

it('렌즈는 하늘 밖으로 벗어나지 않는다', () => {
  const { x, step } = clampAim({ x: 9999, y: 0, step: 99 });
  expect(step).toBe(LAST_STEP);
  expect(x + VIEW_RADIUS / magnify(step)).toBeLessThanOrEqual(VIEW_RADIUS * 1.03);
});

it('별똥별은 1분에 한 번에서 세 번 지나간다', () => {
  [() => 0, () => 0.5, () => 0.999].forEach((random) => {
    const perMinute = 60_000 / meteorDelay(random);
    expect(perMinute).toBeGreaterThanOrEqual(1);
    expect(perMinute).toBeLessThanOrEqual(3);
  });
});
