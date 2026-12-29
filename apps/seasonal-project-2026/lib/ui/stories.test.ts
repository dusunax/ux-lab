import { describe, expect, test } from 'vitest';
import { currentFirst, placeMenu } from './stories';

describe('currentFirst', () => {
  const items = [{ id: 'a', title: '집' }, { id: 'b', title: '여행' }, { id: 'c', title: '가족' }];
  test('지금 연 이야기를 맨 위로 올리고 나머지 순서는 지킨다', () => {
    expect(currentFirst(items, 'c').map(({ id }) => id)).toEqual(['c', 'a', 'b']);
  });
  test('지금 연 이야기가 목록에 없으면 그대로 둔다', () => {
    expect(currentFirst(items, 'x')).toEqual(items);
  });
});

describe('placeMenu', () => {
  test('버튼 아래에 두고 화면 아래로 넘치지 않게 높이를 줄인다', () => {
    expect(placeMenu(278, { top: 0, bottom: 568 })).toEqual({ top: 284, maxHeight: 272 });
  });
  test('키보드가 아래를 덮으면 그 위로 올린다', () => {
    expect(placeMenu(278, { top: 0, bottom: 407 })).toEqual({ top: 155, maxHeight: 240 });
  });
  test('올려도 자리가 모자라면 보이는 곳의 맨 위에 맞춘다', () => {
    expect(placeMenu(278, { top: 50, bottom: 250 })).toEqual({ top: 62, maxHeight: 176 });
  });
});
