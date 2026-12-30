import { expect, it } from 'vitest';
import { fitPaperWidth } from './layout';

it('창이 좁으면 일지를 창에 맞게 줄이고, 넓으면 고른 폭을 그대로 쓴다', () => {
  expect(fitPaperWidth(700, 900)).toBe(540);
  expect(fitPaperWidth(700, 1440)).toBe(700);
});

it('일지는 최소 폭보다 좁아지지 않는다', () => {
  expect(fitPaperWidth(420, 375)).toBe(320);
});
