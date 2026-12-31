import { expect, it } from 'vitest';
import { withoutOverlap } from './names';

const box = (x: number, y: number) => ({ x, y, w: 40, h: 12 });

it('겹치는 이름은 앞에 있는 것만 남긴다', () => {
  const [first, touching, apart, below] = [box(0, 0), box(30, 5), box(80, 0), box(0, 20)];
  expect(withoutOverlap([first, touching, apart, below])).toEqual([first, apart, below]);
});
