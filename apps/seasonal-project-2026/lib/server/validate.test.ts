import { describe, expect, test } from 'vitest';
import { parseSaveVersion, validStoryKey } from './validate';

describe('parseSaveVersion', () => {
  test('본 적 있는 버전과 새 버전을 받는다', () => {
    expect(parseSaveVersion({ base: ['', 'a'], version: 'b' })).toEqual({ base: ['', 'a'], version: 'b' });
  });
  test.each([
    {}, { version: 'b' }, { base: ['a'] }, { base: 'a', version: 'b' }, { base: [1], version: 'b' },
    { base: ['a'], version: '' }, { base: ['a'], version: 'x'.repeat(65) }, { base: Array(101).fill('a'), version: 'b' },
  ])('버전이 없거나 모양이 다르면 거절한다 %#', (body) => {
    expect(parseSaveVersion(body)).toBeNull();
  });
});

test('이야기 id는 저장소 id를 벗어날 글자를 받지 않는다', () => {
  expect(['2026', '3f0c9a52-1111-4222-8333-444455556666'].every(validStoryKey)).toBe(true);
  expect(['', 'a:b', 'a/b', 'a#1', ' ', 'x'.repeat(65), null, 2026].some(validStoryKey)).toBe(false);
});
