import { expect, test } from 'vitest';
import { usagePercent } from './account';

test('조금이라도 썼으면 1%부터, 다 쓰기 전에는 99%까지만 보인다', () => {
  expect([0, 1, 155, 499, 500].map((used) => usagePercent({ used, limit: 500 }))).toEqual([0, 1, 31, 99, 100]);
});
