// 고른 별이 상세 패널이나 버튼에 가려지면 하늘을 옮겨 보여 준다.
import { $ } from '../dom';

interface Point { x: number; y: number }
interface Box { left: number; top: number; right: number; bottom: number }

const STAR_PAD = 16; // 별의 빛까지 보이게 두는 여유
const NONE: Point = { x: 0, y: 0 };

// covers: 패널 말고 하늘을 가리는 것
export function panToShow(star: Point, pan: Point, panel: Box, covers: readonly Box[]): Point {
  const visible = (at: Point) => {
    const [x, y] = [star.x + at.x, star.y + at.y];
    return x > STAR_PAD && y > STAR_PAD && ![panel, ...covers].some((box) => (
      x > box.left - STAR_PAD && x < box.right + STAR_PAD && y > box.top - STAR_PAD && y < box.bottom + STAR_PAD));
  };
  const kept = [pan, NONE].find(visible);
  if (kept) return kept;
  if (panel.left > panel.top) return { x: panel.left / 2 - star.x, y: 0 };
  // 패널 위에서 위쪽에 붙은 것과 아래쪽에 붙은 것 사이
  const above = covers.filter((box) => box.top < panel.top);
  const top = Math.max(0, ...above.filter((box) => box.top < panel.top / 2).map((box) => box.bottom));
  const bottom = Math.min(panel.top, ...above.filter((box) => box.top >= panel.top / 2).map((box) => box.top));
  return { x: 0, y: (top + bottom) / 2 - star.y };
}

export function initSkyPan(spotOf: (id: string) => Point | null) {
  const wrap = $('.sky-wrap');
  const panel = $('#detail');
  const guide = $('#guide');
  let current: string | null = null;
  let pan = NONE;

  function follow() {
    // 모바일에서 밤하늘 버튼이 패널 위로 비켜 설 수 있게 패널 높이를 알린다. 비켜 선 자리를 재야 하므로 맨 먼저 한다
    wrap.style.setProperty('--detail-h', `${panel.offsetHeight}px`);
    const star = current === null ? null : spotOf(current);
    const { left, top } = wrap.getBoundingClientRect();
    const boxOf = (element: Element): Box => {
      const box = element.getBoundingClientRect();
      return { left: box.left - left, top: box.top - top, right: box.right - left, bottom: box.bottom - top };
    };
    const covers = [...wrap.querySelectorAll('.legend, .sky-tools, .account-btn, #guide, #search')].filter((e) => e.getClientRects().length);
    pan = star && !panel.hidden ? panToShow(star, pan, boxOf(panel), covers.map(boxOf)) : NONE;
    wrap.style.setProperty('--pan', `${pan.x}px ${pan.y}px`);
  }
  const observer = new ResizeObserver(follow);
  [panel, guide].forEach((element) => observer.observe(element));

  return {
    follow,
    show(id: string | null) {
      current = id;
      follow();
    },
  };
}
