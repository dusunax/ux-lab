import { describe, expect, test } from 'vitest';
import { parseSaveVersion } from './validate';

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
