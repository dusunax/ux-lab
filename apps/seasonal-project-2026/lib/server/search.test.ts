import { afterEach, expect, test, vi } from 'vitest';
import { closestTo, exampleQuestions, rankMemories } from './search';

afterEach(() => vi.unstubAllGlobals());

const found = Array.from({ length: 10 }, (_, i) => ({ story: 's', title: '여행', text: `문장 ${i}`, input: `문장 ${i}`, emotions: i === 1 ? ['뿌듯함'] : [] }));
const scored = (scores: number[]) => vi.stubGlobal('fetch', vi.fn(async () => Response.json({
  results: scores.map((relevance_score, index) => ({ index, relevance_score })),
})));

test('뜻이 가까운 순서로 여덟 개만 돌려준다', async () => {
  scored([0.81, 0.9, 0.82, 0.83, 0.84, 0.85, 0.86, 0.87, 0.88, 0.8]);
  const ranked = await rankMemories('검색어', found);
  expect(ranked[0]).toEqual({ story: 's', title: '여행', text: '문장 1', emotions: ['뿌듯함'] });
  expect(ranked.map((r) => r.text)).toEqual([1, 8, 7, 6, 5, 4, 3, 2].map((i) => `문장 ${i}`));
});

test('1위보다 점수가 많이 낮은 문장은 뺀다', async () => {
  scored([0.4, 0.29, 0.27, 0.1]);
  expect((await rankMemories('검색어', found)).map((r) => r.text)).toEqual(['문장 0', '문장 1']);
});

test('가장 가까운 문장도 기준에 못 미치면 비운다', async () => {
  scored(Array(10).fill(0.069));
  expect(await rankMemories('검색어', found)).toEqual([]);
});

test('찾은 문장이 없으면 재정렬을 부르지 않는다', async () => {
  scored([]);
  expect(await rankMemories('검색어', [])).toEqual([]);
  expect(fetch).not.toHaveBeenCalled();
});

test('감정, 사람, 장소에서 하나씩 골라 질문을 만든다', () => {
  expect(exampleQuestions([
    { type: 'emotion', label: '즐거움' }, { type: 'emotion', label: '감사' },
    { type: 'person', label: '팀장님' }, { type: 'place', label: '부산' },
  ])).toEqual(['즐거움을 느꼈던 순간은?', '팀장님과 함께한 순간은?', '부산에서 있었던 일은?']);
});

test('빠진 종류는 남은 말로 채우고, 받침에 맞는 조사를 붙인다', () => {
  expect(exampleQuestions([
    { type: 'person', label: '친구' }, { type: 'emotion', label: '감사' }, { type: 'emotion', label: '낯섦' },
  ])).toEqual(['친구와 함께한 순간은?', '감사를 느꼈던 순간은?', '낯섦을 느꼈던 순간은?']);
  expect(exampleQuestions([])).toEqual([]);
});

// 모든 문장이 한쪽(첫 축)으로 쏠려 있어, 보정하지 않으면 서로 다 비슷해 보인다
const vector = (x: number, y: number) => [10, x, y];

test('모든 글에 깔린 비슷함을 빼고 가까운 순서로 고른다', () => {
  const vectors = [vector(3, 0), vector(2.9, 0.5), vector(-3, 0.5), vector(2.5, 1), vector(-3, -2), vector(-2.4, 0)];
  expect(closestTo(0, vectors)).toEqual([1, 3]);
});

test('세 개까지만 고르고, 고른 문장과 같은 자리는 뺀다', () => {
  const near = [vector(3, 0), vector(3, 0.1), vector(3, 0.2), vector(3, 0.3), vector(3, 0.4)];
  expect(closestTo(0, [...near, ...near.map(([, x, y]) => vector(-x, -y))])).toEqual([1, 2, 3]);
});

test('조금만 비슷한 문장은 고르지 않는다', () => {
  // 평균이 0이라 첫 문장과의 코사인이 그대로 0.28이다
  const weak = [vector(1, 0), vector(0.28, 0.96), vector(-1, 0), vector(-0.28, -0.96)];
  expect(closestTo(0, weak)).toEqual([]);
});

test('견줄 문장이 없으면 비운다', () => {
  expect(closestTo(0, [vector(1, 0)])).toEqual([]);
  expect(closestTo(0, [vector(1, 0), vector(1, 0)])).toEqual([]);
});
