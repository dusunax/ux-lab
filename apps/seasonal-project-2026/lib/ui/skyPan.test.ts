import { expect, it } from 'vitest';
import { panToShow } from './skyPan';

const none = { x: 0, y: 0 };

it('패널에 가려지지 않은 별은 하늘을 그대로 둔다', () => {
  const panel = { left: 24, top: 300, right: 351, bottom: 590 };
  expect(panToShow({ x: 180, y: 200 }, none, panel, [])).toEqual(none);
});

it('휴대폰에서는 고른 별을 패널 위의 빈 하늘 가운데로 올린다', () => {
  const panel = { left: 24, top: 300, right: 351, bottom: 590 };
  const legend = { left: 16, top: 16, right: 359, bottom: 80 };
  const tools = { left: 200, top: 256, right: 359, bottom: 292 };
  expect(panToShow({ x: 180, y: 400 }, none, panel, [legend, tools])).toEqual({ x: 0, y: 168 - 400 });
});

it('버튼에 가려진 별도 올린다', () => {
  const panel = { left: 24, top: 300, right: 351, bottom: 590 };
  const tools = { left: 200, top: 256, right: 359, bottom: 292 };
  expect(panToShow({ x: 220, y: 270 }, none, panel, [tools])).toEqual({ x: 0, y: 128 - 270 });
});

it('PC에서는 고른 별을 패널 왼쪽의 빈 하늘 가운데로 옮긴다', () => {
  const panel = { left: 440, top: 300, right: 780, bottom: 776 };
  expect(panToShow({ x: 500, y: 500 }, none, panel, [])).toEqual({ x: 220 - 500, y: 0 });
});

it('옮긴 하늘에서 보이는 별을 고르면 다시 움직이지 않는다', () => {
  const panel = { left: 24, top: 300, right: 351, bottom: 590 };
  const pan = { x: 0, y: -200 };
  expect(panToShow({ x: 180, y: 400 }, pan, panel, [])).toBe(pan);
});

it('하늘을 옮긴 탓에 화면 밖으로 나간 별은 다시 데려온다', () => {
  const panel = { left: 24, top: 300, right: 351, bottom: 590 };
  expect(panToShow({ x: 180, y: 100 }, { x: 0, y: -200 }, panel, [])).toEqual(none);
});
