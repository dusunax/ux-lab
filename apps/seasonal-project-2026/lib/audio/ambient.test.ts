import { expect, test } from 'vitest';
import { createGate } from './ambient';

test('간격보다 빨리 온 입력은 울리지 않고, 마지막으로 울린 때부터 다시 센다', () => {
  const pass = createGate(45);
  expect([0, 1, 33, 66, 99, 132, 200].map(pass)).toEqual([true, false, false, true, false, true, true]);
});
