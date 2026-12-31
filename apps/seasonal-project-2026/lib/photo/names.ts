// 별 옆에 적는 이름
import type { SkySnapshot } from '../sky/constellation';
import { RING_RADIUS } from './lens';
import type { Pen2d } from './sky';

const COLOR = '#f1ece2';
const OUTLINE = 'rgba(8, 12, 28, 0.85)';
const GAP = 0.6; // 별과 이름 사이. 글자 크기의 배수
const FLIP_FROM = RING_RADIUS * 0.6; // 이보다 오른쪽에 있는 별은 이름이 렌즈 밖으로 잘리지 않게 왼쪽에 적는다

const SPACE = 0.4; // 나란한 이름이 한 단어로 읽히지 않게 띄우는 폭

interface Box { x: number; y: number; w: number; h: number }

export function withoutOverlap<T extends Box>(boxes: readonly T[]): T[] {
  const kept: T[] = [];
  boxes.forEach((a) => {
    if (kept.every((b) => a.x + a.w < b.x || b.x + b.w < a.x || a.y + a.h < b.y || b.y + b.h < a.y)) kept.push(a);
  });
  return kept;
}

export function paintNames(pen: Pen2d, stars: SkySnapshot['stars'], X: (x: number) => number, Y: (y: number) => number, fontSize: number) {
  pen.save();
  pen.font = `${fontSize}px 'Do Hyeon', sans-serif`;
  pen.textAlign = 'left';
  pen.textBaseline = 'middle';
  pen.lineJoin = 'round';
  pen.lineWidth = fontSize * 0.28;
  pen.strokeStyle = OUTLINE;
  pen.fillStyle = COLOR;
  // 화면 밖의 별까지 함께 견줘야 하늘을 옮길 때 이름이 나타났다 사라지지 않는다
  const boxes = [...stars].sort((a, b) => b.r - a.r).map(({ name, x, y }) => {
    const w = pen.measureText(name).width;
    const gap = GAP * fontSize;
    return { name, x: x > FLIP_FROM ? X(x) - gap - w : X(x) + gap, y: Y(y) - fontSize / 2, w: w + SPACE * fontSize, h: fontSize };
  });
  withoutOverlap(boxes).forEach(({ name, x, y }) => {
    pen.strokeText(name, x, y + fontSize / 2);
    pen.fillText(name, x, y + fontSize / 2);
  });
  pen.restore();
}
