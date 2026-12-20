// 접안렌즈 너머 배경: 배경 별밭, 십자선, 눈금 다이얼(1~12월). 그래프 데이터와 무관한 정적 레이어다.

const SVG_NS = 'http://www.w3.org/2000/svg';
const MONTHS = 12;
const MINOR_TICKS_PER_MONTH = 5;
const FIELD_DENSITY = 1 / 1600;
const FIELD_MAX = 420;
const TWINKLE_EVERY = 5;
const TWINKLE_MAX_DELAY_S = 6;
const FIELD_SEED = 2026;
const GRID_RATIOS = [0.27, 0.54];
const CROSS_GAP = 0.06;

// 밤하늘 크기와 접안렌즈 고리. k는 별 사이 거리를 늘리고 줄이는 배율이다.
export interface View {
  w: number;
  h: number;
  cx: number;
  cy: number;
  r: number;
  k: number;
}

type SvgAttrs = Record<string, string | number>;

export function svgEl<K extends keyof SVGElementTagNameMap>(name: K, attrs: SvgAttrs = {}, parent?: Element): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NS, name);
  Object.entries(attrs).forEach(([k, v]) => node.setAttribute(k, String(v)));
  if (parent) parent.appendChild(node);
  return node;
}

export function monthAngle(month: number): number {
  return ((month - 1) / MONTHS) * Math.PI * 2 - Math.PI / 2;
}

// 새로고침해도 같은 하늘이 보이도록 시드 고정 난수를 쓴다.
function seededRandom(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function drawField(layer: SVGGElement, view: View) {
  layer.replaceChildren();
  const random = seededRandom(FIELD_SEED);
  const drift = svgEl('g', { class: 'field-drift' }, layer);
  drift.style.transformOrigin = `${view.cx}px ${view.cy}px`;
  const count = Math.min(FIELD_MAX, Math.round(view.w * view.h * FIELD_DENSITY));
  const span = Math.hypot(view.w, view.h);
  for (let i = 0; i < count; i += 1) {
    const star = svgEl('circle', {
      cx: (view.cx + (random() - 0.5) * span).toFixed(1),
      cy: (view.cy + (random() - 0.5) * span).toFixed(1),
      r: (0.3 + random() ** 3 * 1.1).toFixed(2),
      class: i % TWINKLE_EVERY === 0 ? 'dust twinkle' : 'dust',
    }, drift);
    star.style.opacity = (0.15 + random() * 0.55).toFixed(2);
    star.style.animationDelay = `${(random() * TWINKLE_MAX_DELAY_S).toFixed(2)}s`;
  }
}

function point(view: View, month: number, radius: number) {
  const a = monthAngle(month);
  return { x: view.cx + Math.cos(a) * radius, y: view.cy + Math.sin(a) * radius };
}

function drawReticle(layer: SVGGElement, view: View) {
  const { cx, cy, r } = view;
  GRID_RATIOS.forEach((ratio) => svgEl('circle', { cx, cy, r: r * ratio, class: 'grid' }, layer));
  const gap = r * CROSS_GAP;
  const lines: [number, number, number, number][] = [
    [cx - r, cy, cx - gap, cy], [cx + gap, cy, cx + r, cy], [cx, cy - r, cx, cy - gap], [cx, cy + gap, cx, cy + r],
  ];
  lines
    .forEach(([x1, y1, x2, y2]) => svgEl('line', { x1, y1, x2, y2, class: 'cross' }, layer));
}

function drawDial(layer: SVGGElement, view: View) {
  const { r } = view;
  svgEl('circle', { cx: view.cx, cy: view.cy, r, class: 'ring-line' }, layer);
  svgEl('circle', { cx: view.cx, cy: view.cy, r: r + 10, class: 'ring-outer' }, layer);
  const total = MONTHS * MINOR_TICKS_PER_MONTH;
  for (let i = 0; i < total; i += 1) {
    const month = 1 + i / MINOR_TICKS_PER_MONTH;
    const major = i % MINOR_TICKS_PER_MONTH === 0;
    const a = point(view, month, r);
    const b = point(view, month, r + (major ? 10 : 4));
    svgEl('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, class: major ? 'ring-tick' : 'ring-minor' }, layer);
  }
  for (let m = 1; m <= MONTHS; m += 1) {
    const label = point(view, m, r + 26);
    const text = svgEl('text', { x: label.x, y: label.y, class: 'ring-label', 'data-month': m }, layer);
    text.textContent = `${m}월`;
  }
}

// 밤하늘 가운데 큰 글자. 조종 패널의 관측 이름표로 바꾼다.
let centerText = '2026';

// 네 글자를 넘으면 렌즈 안에 들어가도록 글자를 줄인다
const YEAR_FIT_CHARS = 4;

export function setCenterText(svg: SVGSVGElement, text: string) {
  centerText = text;
  svg.style.setProperty('--year-scale', String(Math.min(1, YEAR_FIT_CHARS / Math.max(1, [...text].length))));
  svg.querySelectorAll('.ring-year').forEach((el) => { el.textContent = text; });
}

export function drawDialLayer(layer: SVGGElement, view: View) {
  layer.replaceChildren();
  drawReticle(layer, view);
  const year = svgEl('text', { x: view.cx, y: view.cy, class: 'ring-year' }, layer);
  year.textContent = centerText;
  drawDial(layer, view);
}
