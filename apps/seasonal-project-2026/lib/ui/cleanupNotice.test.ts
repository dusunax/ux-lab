import { expect, it } from 'vitest';
import { cleanupMessage } from './cleanupNotice';

it('여러 개를 지웠을 때만 개수를 적는다', () => {
  expect(cleanupMessage(1)).toBe('중심별이 사라진 별자리를 지웠어요.');
  expect(cleanupMessage(3)).toBe('중심별이 사라진 별자리 3개를 지웠어요.');
});
