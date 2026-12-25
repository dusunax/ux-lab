import { expect, test } from 'vitest';
import { canSend, takeBatch } from './batch';

test('앞에서부터 40문장, 합계 1,000자까지 고른다', () => {
  expect(takeBatch(Array(61).fill('짧다.'))).toHaveLength(40);
  expect(takeBatch(Array(5).fill('가'.repeat(400)))).toHaveLength(2);
  expect(takeBatch(['가'.repeat(500), '나'.repeat(500), '다'])).toHaveLength(2);
  expect(takeBatch([])).toEqual([]);
});

test('500자가 넘는 문장은 보내지 않는다', () => {
  expect([canSend('가'.repeat(500)), canSend('가'.repeat(501))]).toEqual([true, false]);
});
