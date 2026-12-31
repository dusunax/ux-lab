// 렌즈와 사진에 밤하늘을 그린다. 화면의 SVG를 그대로 확대하면 흐려지므로, 별과 선의 자리만 가져와 캔버스에 새로 그린다.
import type { SkySnapshot } from '../sky/constellation';
import { type Aim, clamp, magnify, RING_RADIUS, VIEW_RADIUS } from './lens';
import { paintNames } from './names';

export type Pen2d = CanvasRenderingContext2D;

const TAU = Math.PI * 2;
const UNIT_SIZE = 744; // 선 굵기와 별 크기를 정할 때 기준으로 삼은 캔버스 폭
const STAR_RATIO = 0.28; // 고리 안의 별보다 작게 그려 실제 하늘처럼 보이게 한다
const STAR_MIN = 2;
const TITLE_SIZE = 179;
const TITLE_FIT_CHARS = 4;
const RAYS_FROM = 1.8; // 이 배율부터 별에 빛줄기가 보인다
const EDGE_COLOR = 'rgba(201, 214, 255, 0.5)';
const NAMED_EDGE_COLOR = 'rgba(242, 205, 115, 0.6)';

const EDGE_STYLES = {
  none: { width: 1.1, dash: [] },
  with: { width: 1.1, dash: [] },
  at: { width: 1.1, dash: [5, 4] },
  when: { width: 1.6, dash: [0.1, 5] },
  cause: { width: 1.1, dash: [7, 3, 1, 3] },
};

// 렌즈 위의 자리: 가운데 0, 가장자리 1
export interface Meteor { startedAt: number; duration: number; x: number; y: number; dx: number; dy: number }

export function newMeteor(startedAt: number): Meteor {
  const side = Math.random() < 0.5 ? -1 : 1;
  const angle = ((24 + Math.random() * 28) * Math.PI) / 180;
  return {
    startedAt,
    duration: 900 + Math.random() * 400,
    x: -side * (0.35 + Math.random() * 0.4),
    y: -0.75 + Math.random() * 0.35,
    dx: side * Math.cos(angle) * 1.45,
    dy: Math.sin(angle) * 1.45,
  };
}

export function createCanvas(width: number, height = width): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

export function pen2d(canvas: HTMLCanvasElement): Pen2d {
  const pen = canvas.getContext('2d');
  if (!pen) throw new Error('캔버스를 쓸 수 없다');
  return pen;
}

// 네 갈래 별
export function drawSpark(pen: Pen2d, x: number, y: number, radius: number, color: string) {
  const waist = radius * 0.12;
  pen.fillStyle = color;
  pen.beginPath();
  pen.moveTo(x, y - radius);
  pen.quadraticCurveTo(x + waist, y - waist, x + radius, y);
  pen.quadraticCurveTo(x + waist, y + waist, x, y + radius);
  pen.quadraticCurveTo(x - waist, y + waist, x - radius, y);
  pen.quadraticCurveTo(x - waist, y - waist, x, y - radius);
  pen.fill();
}

const fade = (hex: string, opacity: number) => `${hex}${Math.round(opacity * 255).toString(16).padStart(2, '0')}`;

// 고리 가운데가 (0, 0), 고리 반지름이 RING_RADIUS인 자리로 바꾼다
export function normalize({ cx, cy, r, dust, edges, stars }: SkySnapshot): SkySnapshot {
  const scale = RING_RADIUS / (r || RING_RADIUS);
  const x = (value: number) => (value - cx) * scale;
  const y = (value: number) => (value - cy) * scale;
  return {
    cx: 0,
    cy: 0,
    r: RING_RADIUS,
    dust: dust.map((d) => ({ ...d, x: x(d.x), y: y(d.y) })),
    edges: edges.map((e) => ({ ...e, x1: x(e.x1), y1: y(e.y1), x2: x(e.x2), y2: y(e.y2) })),
    stars: stars.map((s) => ({ ...s, x: x(s.x), y: y(s.y) })),
  };
}

// nameSize: 별 이름의 글자 크기. 캔버스 폭의 배수이고, 0이면 이름을 적지 않는다
export function paintSky(pen: Pen2d, size: number, aim: Aim, sky: SkySnapshot, title: string, nameSize: number) {
  const scale = magnify(aim.step);
  const zoom = (size / 2) * (scale / VIEW_RADIUS);
  const unit = size / UNIT_SIZE;
  const line = unit * scale ** 0.4;
  const X = (x: number) => (x - aim.x) * zoom + size / 2;
  const Y = (y: number) => (y - aim.y) * zoom + size / 2;
  const inView = (x: number, y: number, pad: number) => x > -pad && x < size + pad && y > -pad && y < size + pad;

  const night = pen.createRadialGradient(X(0), Y(0), 0, X(0), Y(0), 400 * zoom);
  night.addColorStop(0, '#1a2550');
  night.addColorStop(0.75, '#0c1230');
  night.addColorStop(1, '#080c1c');
  pen.fillStyle = night;
  pen.fillRect(0, 0, size, size);

  // 확대하면 큰 글자가 별보다 눈에 띄어 서서히 지운다
  const titleSize = TITLE_SIZE * Math.min(1, TITLE_FIT_CHARS / Math.max(1, [...title].length));
  pen.fillStyle = `rgba(241, 236, 226, ${0.04 * clamp((4 - scale) / 2.5, 0, 1)})`;
  pen.font = `${titleSize * zoom}px 'Do Hyeon', sans-serif`;
  pen.textAlign = 'center';
  pen.textBaseline = 'middle';
  pen.fillText(title, X(0), Y(0));
  pen.textBaseline = 'alphabetic';

  paintDial(pen, X, Y, zoom, line);

  sky.dust.forEach(({ x, y, r, opacity }) => {
    if (!inView(X(x), Y(y), 9)) return;
    pen.fillStyle = `rgba(223, 230, 255, ${Math.min(1, opacity * 1.5)})`;
    pen.beginPath();
    pen.arc(X(x), Y(y), r * unit * scale ** 0.5, 0, TAU);
    pen.fill();
  });

  sky.edges.forEach(({ x1, y1, x2, y2, relation, named }) => {
    const { width, dash } = EDGE_STYLES[named ? 'with' : relation ?? 'none'];
    pen.lineWidth = width * line;
    pen.lineCap = relation === 'when' ? 'round' : 'butt';
    pen.setLineDash(dash.map((d) => d * line));
    pen.strokeStyle = named ? NAMED_EDGE_COLOR : EDGE_COLOR;
    pen.beginPath();
    pen.moveTo(X(x1), Y(y1));
    pen.lineTo(X(x2), Y(y2));
    pen.stroke();
  });
  pen.setLineDash([]);
  pen.lineCap = 'butt';

  pen.save();
  pen.globalCompositeOperation = 'lighter';
  sky.stars.forEach(({ x, y, r, color }) => {
    const radius = Math.max(STAR_MIN, r * STAR_RATIO) * unit * scale ** 0.8;
    if (inView(X(x), Y(y), radius * 11)) paintStar(pen, X(x), Y(y), radius, color, clamp((scale - RAYS_FROM) / 3, 0, 1));
  });
  pen.restore();
  if (nameSize) paintNames(pen, sky.stars, X, Y, nameSize * size);
}

function paintDial(pen: Pen2d, X: (x: number) => number, Y: (y: number) => number, zoom: number, line: number) {
  const circle = (radius: number, opacity: number, dash: number[]) => {
    pen.strokeStyle = `rgba(201, 168, 106, ${opacity})`;
    pen.setLineDash(dash);
    pen.beginPath();
    pen.arc(X(0), Y(0), radius * zoom, 0, TAU);
    pen.stroke();
  };
  pen.lineWidth = line;
  circle(RING_RADIUS * 0.27, 0.24, [line, 5 * line]);
  circle(RING_RADIUS * 0.54, 0.24, [line, 5 * line]);
  circle(RING_RADIUS, 0.5, []);
  circle(RING_RADIUS + 10, 0.2, []);

  pen.strokeStyle = 'rgba(201, 168, 106, 0.3)';
  pen.beginPath();
  [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([x, y]) => {
    pen.moveTo(X(x * RING_RADIUS * 0.06), Y(y * RING_RADIUS * 0.06));
    pen.lineTo(X(x * RING_RADIUS), Y(y * RING_RADIUS));
  });
  for (let i = 0; i < 60; i += 1) {
    const [x, y] = [Math.cos((i * TAU) / 60), Math.sin((i * TAU) / 60)];
    const from = RING_RADIUS - (i % 5 ? 4 : 10);
    pen.moveTo(X(x * from), Y(y * from));
    pen.lineTo(X(x * RING_RADIUS), Y(y * RING_RADIUS));
  }
  pen.stroke();
}

function paintStar(pen: Pen2d, x: number, y: number, radius: number, color: string, rays: number) {
  const reach = radius * 5.5;
  const glow = pen.createRadialGradient(x, y, 0, x, y, reach);
  glow.addColorStop(0, '#fff');
  glow.addColorStop(0.13, color);
  glow.addColorStop(0.26, fade(color, 0.36));
  glow.addColorStop(0.55, fade(color, 0.1));
  glow.addColorStop(1, fade(color, 0));
  pen.fillStyle = glow;
  pen.fillRect(x - reach, y - reach, reach * 2, reach * 2);
  if (!rays) return;
  const length = radius * (5 + rays * 3);
  const thick = radius * 0.09;
  [[1, 0], [0, 1]].forEach(([dx, dy]) => {
    const ray = pen.createLinearGradient(x - dx * length, y - dy * length, x + dx * length, y + dy * length);
    ray.addColorStop(0, fade(color, 0));
    ray.addColorStop(0.5, `rgba(255, 255, 255, ${0.75 * rays})`);
    ray.addColorStop(1, fade(color, 0));
    pen.fillStyle = ray;
    pen.beginPath();
    pen.moveTo(x - dx * length, y - dy * length);
    pen.lineTo(x + dy * thick, y + dx * thick);
    pen.lineTo(x + dx * length, y + dy * length);
    pen.lineTo(x - dy * thick, y - dx * thick);
    pen.fill();
  });
}

// progress: 나타날 때 0, 사라질 때 1
export function paintMeteor(pen: Pen2d, size: number, { x, y, dx, dy }: Meteor, progress: number) {
  const half = size / 2;
  const at = (p: number) => [half + (x + dx * p) * half, half + (y + dy * p) * half];
  const light = Math.min(1, progress * 6, (1 - progress) * 3);
  const [headX, headY] = at(progress);
  const [tailX, tailY] = at(Math.max(0, progress - 0.34 * Math.min(1, progress * 3)));
  const length = Math.hypot(headX - tailX, headY - tailY) || 1;
  const width = size * 0.0032;
  const [nx, ny] = [(-(headY - tailY) / length) * width, ((headX - tailX) / length) * width];

  pen.save();
  pen.globalCompositeOperation = 'lighter';
  const tail = pen.createLinearGradient(tailX, tailY, headX, headY);
  tail.addColorStop(0, 'rgba(150, 185, 255, 0)');
  tail.addColorStop(0.7, `rgba(190, 212, 255, ${0.45 * light})`);
  tail.addColorStop(1, `rgba(255, 255, 255, ${light})`);
  pen.fillStyle = tail;
  pen.beginPath();
  pen.moveTo(tailX, tailY);
  pen.lineTo(headX + nx, headY + ny);
  pen.arc(headX, headY, width, Math.atan2(ny, nx), Math.atan2(-ny, -nx), true);
  pen.fill();

  const reach = size * 0.022;
  const head = pen.createRadialGradient(headX, headY, 0, headX, headY, reach);
  head.addColorStop(0, `rgba(255, 255, 255, ${light})`);
  head.addColorStop(0.2, `rgba(214, 228, 255, ${0.6 * light})`);
  head.addColorStop(1, 'rgba(150, 185, 255, 0)');
  pen.fillStyle = head;
  pen.fillRect(headX - reach, headY - reach, reach * 2, reach * 2);
  pen.restore();
}
