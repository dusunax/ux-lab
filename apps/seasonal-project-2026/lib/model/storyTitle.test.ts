import { expect, test } from 'vitest';
import { titleOrDefault, titleForAdded } from './storyTitle';

test('쓸 수 없는 제목은 기본 제목으로 저장한다', () => {
  expect(titleOrDefault(' 루루  이야기 ')).toBe('루루 이야기');
  for (const title of ['', '  ', '가'.repeat(11), null, '줄\n바꿈']) expect(titleOrDefault(title)).toBe('2026');
});

test('이미 이야기가 있는 계정에 더할 때는 기본 제목끼리 겹치지 않게 한다', () => {
  expect(titleForAdded('2026', 0)).toBe('2026');
  expect(titleForAdded('2026', 1)).toBe('새 이야기');
  expect(titleForAdded('여름', 1)).toBe('여름');
});
