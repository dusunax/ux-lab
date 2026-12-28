import { describe, expect, test } from 'vitest';
import { afterAction, DONE, firstPage, INTRO, NAME, PICK, SOUND, WRITE } from './guide';

describe('firstPage', () => {
  test('처음 온 브라우저에는 처음부터 보여 준다', () => {
    expect(firstPage(null, false)).toBe(INTRO);
  });
  test('이미 글이 있거나 안내를 마쳤으면 저절로 열지 않는다', () => {
    expect(firstPage(null, true)).toBeNull();
    expect(firstPage('done', false)).toBeNull();
    expect(firstPage('done', true)).toBeNull();
  });
  test('보던 중에 새로고침하면 이어서 보여 준다', () => {
    expect(firstPage('open', false)).toBe(INTRO);
    expect(firstPage('open', true)).toBe(PICK);
  });
});

describe('afterAction', () => {
  test('안내한 것을 직접 하면 다음으로 넘어간다', () => {
    expect(afterAction(WRITE, 'write')).toBe(PICK);
    expect(afterAction(PICK, 'pick')).toBe(NAME);
    expect(afterAction(NAME, 'name')).toBe(DONE);
  });
  test('소개를 보다가 바로 글을 쓰면 별 누르기부터 안내한다', () => {
    expect(afterAction(INTRO, 'write')).toBe(PICK);
    expect(afterAction(SOUND, 'write')).toBe(PICK);
  });
  test('안내보다 먼저 하면 그만큼 건너뛴다', () => {
    expect(afterAction(WRITE, 'pick')).toBe(NAME);
    expect(afterAction(PICK, 'name')).toBe(DONE);
  });
  test('소개를 보는 중에 별을 누르거나, 지나간 것을 다시 해도 그대로 있다', () => {
    expect(afterAction(INTRO, 'pick')).toBe(INTRO);
    expect(afterAction(SOUND, 'name')).toBe(SOUND);
    expect(afterAction(NAME, 'write')).toBe(NAME);
    expect(afterAction(DONE, 'write')).toBe(DONE);
  });
});
