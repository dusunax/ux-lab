// 폴라로이드 사진: 인화지, 사진, 펜 그림을 세 겹으로 나눠 그리고 저장할 때 합친다.
import type { CameraSounds } from '../audio/ambient';
import { $ } from '../dom';
import type { SkySnapshot } from '../sky/constellation';
import { type Aim, clamp } from './lens';
import { createCanvas, drawSpark, type Meteor, paintMeteor, paintSky, pen2d } from './sky';

// 실제 폴라로이드의 비율: 전체 88×107mm, 사진 79×79mm
const WIDTH = 340;
const HEIGHT = (WIDTH * 107) / 88;
const DENSITY = 3;
const PICTURE = 924;
const PICTURE_EDGE = 17.39;
const PICTURE_SIZE = 305.23;
const CAPTION_Y = 353;
const TITLE_MAX = 200;
const VOID = '5, 7, 13';
const TAU = Math.PI * 2;

const INKS = ['#17161a', '#f7f5f0', '#2447b8'];
const TIPS = ['17161a', 'ffffff', '2c56d8'];
const GLITTER_INK = 2;
const ERASER = INKS.length;
const ERASER_SIZE = 10;
const GLITTER_COLORS = ['#8db2ff', '#dbe8ff', '#43d3ff', '#fff', '#a394ff', '#0f2c8a'];

interface Dot { x: number; y: number; t: number; w: number }
interface Fleck { x: number; y: number; size: number; opacity: number; color: string; star: boolean }
interface Stroke { ink: number; dots: Dot[]; flecks: Fleck[] }

export interface Shot { aim: Aim; sky: SkySnapshot; title: string; nameSize: number; date: Date; meteor: { meteor: Meteor; progress: number } | null }

const pad = (n: number) => String(n).padStart(2, '0');
const dateParts = (date: Date) => [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())];

interface Spot { x: number; y: number }
// spot이 from에서 to까지 그은 선에서 reach 안에 있는가
export function touches(spot: Spot, from: Spot, to: Spot, reach: number): boolean {
  const [dx, dy] = [to.x - from.x, to.y - from.y];
  const along = clamp(((spot.x - from.x) * dx + (spot.y - from.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
  return Math.hypot(spot.x - from.x - dx * along, spot.y - from.y - dy * along) < reach;
}

export function initPrint(sounds: CameraSounds) {
  const sheet = $<HTMLCanvasElement>('#cam-sheet');
  const picture = $<HTMLCanvasElement>('#cam-picture');
  const drawing = $<HTMLCanvasElement>('#cam-drawing');
  const pens = [...document.querySelectorAll<HTMLButtonElement>('.cam-pen')];
  [sheet, drawing].forEach((canvas) => { canvas.width = WIDTH * DENSITY; canvas.height = HEIGHT * DENSITY; });
  const sheetPen = pen2d(sheet);
  const top = pen2d(drawing);
  // 반짝이는 잉크 위에 올리므로 잉크와 따로 둔다
  const inkLayer = createCanvas(drawing.width, drawing.height);
  const inkPen = pen2d(inkLayer);
  [sheetPen, top, inkPen].forEach((pen) => pen.scale(DENSITY, DENSITY));

  let strokes: Stroke[] = [];
  let active: { pointer: number; stroke: Stroke } | null = null;
  let ink = 0;
  let frame = 0;
  let shotDate = new Date();

  function drawSheet({ title, date }: Shot) {
    const pen = sheetPen;
    const day = dateParts(date).join('.');
    const paper = pen.createLinearGradient(0, 0, 0, HEIGHT);
    paper.addColorStop(0, '#f6eddf');
    paper.addColorStop(1, '#eee2d0');
    pen.clearRect(0, 0, WIDTH, HEIGHT);
    pen.fillStyle = paper;
    pen.beginPath();
    pen.roundRect(0, 0, WIDTH, HEIGHT, 3);
    pen.fill();

    pen.textAlign = 'left';
    pen.fillStyle = '#2b2926';
    let size = 24;
    const setFont = () => { pen.font = `${size}px 'Do Hyeon', sans-serif`; };
    setFont();
    while (pen.measureText(title).width > TITLE_MAX && size > 10) {
      size -= 1;
      setFont();
    }
    pen.fillText(title, PICTURE_EDGE, CAPTION_Y);
    const from = PICTURE_EDGE + pen.measureText(title).width + 16;
    const right = PICTURE_EDGE + PICTURE_SIZE;
    pen.fillStyle = '#6f6656';
    pen.font = "13px 'IBM Plex Sans KR', sans-serif";
    pen.textAlign = 'right';
    pen.fillText(day, right, CAPTION_Y);
    const to = right - pen.measureText(day).width - 16;
    if (to - from < 30) return; // 제목이 길면 장식을 넣을 자리가 없다
    const middle = (from + to) / 2;
    const y = CAPTION_Y - 8;
    pen.strokeStyle = 'rgba(166, 122, 62, 0.55)';
    pen.lineWidth = 0.8;
    pen.beginPath();
    pen.moveTo(from, y);
    pen.lineTo(middle - 10, y);
    pen.moveTo(middle + 10, y);
    pen.lineTo(to, y);
    pen.stroke();
    drawSpark(pen, middle, y, 6.5, '#a67a3e');
  }

  function drawPicture({ aim, sky, title, nameSize, meteor }: Shot) {
    picture.width = PICTURE;
    picture.height = PICTURE;
    const pen = pen2d(picture);
    paintSky(pen, PICTURE, aim, sky, title, nameSize);
    if (meteor) paintMeteor(pen, PICTURE, meteor.meteor, meteor.progress);
    const half = PICTURE / 2;
    const edge = pen.createRadialGradient(half, half, 268, half, half, 434);
    edge.addColorStop(0, `rgba(${VOID}, 0)`);
    edge.addColorStop(0.72, `rgba(${VOID}, 0.42)`);
    edge.addColorStop(1, `rgb(${VOID})`);
    pen.fillStyle = edge;
    pen.fillRect(0, 0, PICTURE, PICTURE);
  }

  function drawSegment({ ink: used, dots }: Stroke, i: number) {
    const before = dots[Math.max(0, i - 1)];
    const dot = dots[i];
    const after = dots[Math.min(dots.length - 1, i + 1)];
    inkPen.globalCompositeOperation = used === ERASER ? 'destination-out' : 'source-over';
    inkPen.strokeStyle = INKS[used] ?? '#000';
    inkPen.lineCap = 'round';
    inkPen.lineJoin = 'round';
    inkPen.lineWidth = dot.w;
    inkPen.beginPath();
    inkPen.moveTo((before.x + dot.x) / 2, (before.y + dot.y) / 2);
    // 한 점만 찍어도 보이게 끝을 살짝 어긋나게 한다
    inkPen.quadraticCurveTo(dot.x, dot.y, (dot.x + after.x) / 2, (dot.y + after.y) / 2 + 0.01);
    inkPen.stroke();
  }

  // 반짝이는 잉크보다 위에 그리므로, 나중에 그은 획이나 지우개가 지나간 자리의 반짝이는 없앤다
  function coverFlecks(stroke: Stroke, from: Dot, to: Dot) {
    for (const under of strokes) {
      if (under === stroke) break;
      under.flecks = under.flecks.filter((f) => !touches(f, from, to, to.w / 2));
    }
  }

  function addFlecks({ ink: used, flecks }: Stroke, from: Dot, to: Dot) {
    if (used !== GLITTER_INK) return;
    const count = Math.max(4, Math.round(Math.hypot(to.x - from.x, to.y - from.y) * to.w * 0.8));
    for (let i = 0; i < count; i += 1) {
      const along = Math.random();
      const angle = Math.random() * TAU;
      const spread = Math.sqrt(Math.random()) * (to.w / 2 - 0.35);
      const opacity = 0.22 + 0.78 * Math.max(0, Math.cos(Math.random() * TAU)) ** 3;
      flecks.push({
        x: from.x + (to.x - from.x) * along + Math.cos(angle) * spread,
        y: from.y + (to.y - from.y) * along + Math.sin(angle) * spread,
        size: 0.3 + Math.random() ** 2,
        opacity,
        color: GLITTER_COLORS[Math.floor(Math.random() * GLITTER_COLORS.length)],
        star: opacity > 0.55 && Math.random() < 0.08,
      });
    }
  }

  function drawTop() {
    frame = 0;
    top.clearRect(0, 0, WIDTH, HEIGHT);
    top.drawImage(inkLayer, 0, 0, WIDTH, HEIGHT);
    strokes.forEach(({ flecks }) => flecks.forEach((f) => {
      top.globalAlpha = f.opacity;
      top.fillStyle = f.color;
      top.fillRect(f.x - f.size / 2, f.y - f.size / 2, f.size, f.size);
      if (!f.star) return;
      const length = 4 * f.opacity;
      top.fillStyle = '#fff';
      top.fillRect(f.x - length / 2, f.y - 0.18, length, 0.36);
      top.fillRect(f.x - 0.18, f.y - length / 2, 0.36, length);
    }));
    top.globalAlpha = 1;
  }
  const queueTop = () => { if (!frame) frame = requestAnimationFrame(drawTop); };

  function wipe() {
    strokes = [];
    active = null;
    inkPen.clearRect(0, 0, WIDTH, HEIGHT);
    queueTop();
  }

  function dotAt(event: PointerEvent): Dot {
    const box = drawing.getBoundingClientRect();
    return { x: ((event.clientX - box.left) * WIDTH) / box.width, y: ((event.clientY - box.top) * HEIGHT) / box.height, t: event.timeStamp, w: ink === ERASER ? ERASER_SIZE : 6.4 };
  }

  drawing.addEventListener('pointerdown', (event) => {
    if (active || event.button) return;
    drawing.setPointerCapture(event.pointerId);
    const dot = dotAt(event);
    const stroke: Stroke = { ink, dots: [dot], flecks: [] };
    active = { pointer: event.pointerId, stroke };
    strokes.push(stroke);
    drawSegment(stroke, 0);
    coverFlecks(stroke, dot, dot);
    addFlecks(stroke, dot, dot);
    sounds.draw(0.2, ink);
    queueTop();
  });
  drawing.addEventListener('pointermove', (event) => {
    if (active?.pointer !== event.pointerId) return;
    const { stroke } = active;
    const { dots } = stroke;
    const moves = event.getCoalescedEvents?.() ?? [];
    (moves.length ? moves : [event]).forEach((move) => {
      const dot = dotAt(move);
      const last = dots[dots.length - 1];
      const distance = Math.hypot(dot.x - last.x, dot.y - last.y);
      if (distance < 0.8) return;
      const speed = distance / Math.max(1, dot.t - last.t);
      sounds.draw(speed, stroke.ink);
      if (stroke.ink !== ERASER) dot.w = last.w + (clamp(7 - speed * 1.4, 4.8, 7) - last.w) * 0.3; // 빨리 그으면 가늘어진다
      dots.push(dot);
      drawSegment(stroke, dots.length - 2);
      drawSegment(stroke, dots.length - 1);
      coverFlecks(stroke, last, dot);
      addFlecks(stroke, last, dot);
    });
    queueTop();
  });
  const endStroke = (event: PointerEvent) => {
    if (active?.pointer !== event.pointerId) return;
    active = null;
    sounds.lift();
  };
  (['pointerup', 'pointercancel', 'lostpointercapture'] as const).forEach((type) => drawing.addEventListener(type, endStroke));

  $('#cam-wipe').addEventListener('click', () => {
    if (!strokes.length) return;
    sounds.wipe();
    wipe();
  });

  $('#cam-save').addEventListener('click', () => {
    const photo = createCanvas(sheet.width, sheet.height);
    const pen = pen2d(photo);
    pen.scale(DENSITY, DENSITY);
    pen.drawImage(sheet, 0, 0, WIDTH, HEIGHT);
    pen.drawImage(picture, PICTURE_EDGE, PICTURE_EDGE, PICTURE_SIZE, PICTURE_SIZE);
    pen.drawImage(drawing, 0, 0, WIDTH, HEIGHT);
    const link = document.createElement('a');
    link.download = `밤하늘-${dateParts(shotDate).join('-')}.png`;
    link.href = photo.toDataURL();
    link.click();
    sounds.save();
  });

  function hold(next: number) {
    ink = next;
    pens.forEach((button, i) => {
      button.setAttribute('aria-checked', String(i === ink));
      button.tabIndex = i === ink ? 0 : -1;
    });
    const nib = `<svg xmlns='http://www.w3.org/2000/svg' width='32' height='32'><path d='M2 30l3-8 5 5z' fill='#${TIPS[ink]}' stroke='#888'/><path d='M5 22L22 5l5 5L10 27z' fill='#${TIPS[ink]}' stroke='#c9ced4'/></svg>`;
    const rubber = "<svg xmlns='http://www.w3.org/2000/svg' width='32' height='32'><circle cx='16' cy='16' r='7' fill='#fff' fill-opacity='.35' stroke='#444' stroke-width='1.5'/></svg>";
    const [image, spot] = ink === ERASER ? [rubber, '16 16'] : [nib, '2 30'];
    drawing.style.cursor = `url("data:image/svg+xml,${encodeURIComponent(image)}") ${spot}, crosshair`;
  }
  pens.forEach((button, i) => {
    button.addEventListener('click', () => {
      hold(i);
      sounds.pick(i);
    });
    button.addEventListener('keydown', (event) => {
      const step = ({ ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 } as Record<string, number>)[event.key];
      if (!step) return;
      event.preventDefault();
      hold((i + step + pens.length) % pens.length);
      pens[ink].focus();
    });
  });
  hold(0);

  return {
    develop(shot: Shot) {
      shotDate = shot.date;
      wipe();
      drawSheet(shot);
      drawPicture(shot);
    },
    focus: () => pens[ink].focus({ preventScroll: true }),
  };
}
