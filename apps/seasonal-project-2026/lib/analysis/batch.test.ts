import { expect, test } from 'vitest';
import { canSend, contextAfter, contextBefore, takeBatch } from './batch';

test('앞에서부터 40문장, 합계 1,000자까지 고른다', () => {
  expect(takeBatch(Array(61).fill('짧다.'))).toHaveLength(40);
  expect(takeBatch(Array(5).fill('가'.repeat(400)))).toHaveLength(2);
  expect(takeBatch(['가'.repeat(500), '나'.repeat(500), '다'])).toHaveLength(2);
  expect(takeBatch([])).toEqual([]);
});

test('문장 수 상한을 줄여도 합계 1,000자를 지킨다', () => {
  expect(takeBatch(Array(61).fill('짧다.'), 10)).toHaveLength(10);
  expect(takeBatch(Array(5).fill('가'.repeat(400)), 10)).toHaveLength(2);
});

test('500자가 넘는 문장은 보내지 않는다', () => {
  expect([canSend('가'.repeat(500)), canSend('가'.repeat(501))]).toEqual([true, false]);
});

test('참고할 문장은 바로 앞 세 개까지고, 500자가 넘는 문장은 뺀다', () => {
  const all = ['하나', '둘', '셋', '넷', '다섯'];
  expect(contextBefore(all, 4)).toEqual(['둘', '셋', '넷']);
  expect(contextBefore(all, 1)).toEqual(['하나']);
  expect(contextBefore(all, 0)).toEqual([]);
  expect(contextBefore(['하나', '가'.repeat(501), '셋'], 2)).toEqual(['하나']);
});

test('뒤 문장은 읽을 문장과 합쳐 40문장, 1,000자까지만 함께 보낸다', () => {
  const all = Array.from({ length: 60 }, (_, i) => `${i}`);
  expect(contextAfter(all, all.slice(5, 15))).toEqual(all.slice(15, 45));
  expect(contextAfter(all, all.slice(58))).toEqual([]);
  expect(contextAfter(['가', '나'.repeat(501), '다'.repeat(500), '라'.repeat(500)], ['가'])).toEqual(['다'.repeat(500)]);
});
