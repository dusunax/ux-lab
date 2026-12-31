import { expect, it } from 'vitest';
import { touches } from './print';

it('빨리 문질러 점 사이가 벌어져도 그 사이에 있는 것까지 닿는다', () => {
  const [from, to] = [{ x: 0, y: 0 }, { x: 100, y: 0 }];
  expect(touches({ x: 50, y: 5 }, from, to, 9)).toBe(true);
  expect(touches({ x: 50, y: 12 }, from, to, 9)).toBe(false);
  expect(touches({ x: 112, y: 0 }, from, to, 9)).toBe(false);
  expect(touches({ x: 3, y: 3 }, from, from, 9)).toBe(true);
});
