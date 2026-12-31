// 렌즈를 감싼 황동 테두리와 배율 눈금판. 캔버스 폭은 FRAME이고 가운데가 (0, 0)이다.
import { drawSpark, type Pen2d, pen2d, createCanvas } from './sky';

export const FRAME = 640;
export const GLASS_RADIUS = 250;
export const NUMBER_RADIUS = 276; // 배율 숫자가 놓이는 원
export const STEP_ANGLE = 60; // 눈금 하나만큼 배율을 바꿀 때 테두리가 도는 각도
const HALF = FRAME / 2;
const DENSITY = 2;
const TAU = Math.PI * 2;

export const radians = (degrees: number) => (degrees * Math.PI) / 180;

function layer(): [HTMLCanvasElement, Pen2d] {
  const canvas = createCanvas(FRAME * DENSITY);
  const pen = pen2d(canvas);
  pen.scale(DENSITY, DENSITY);
  pen.translate(HALF, HALF);
  return [canvas, pen];
}

function spoke(pen: Pen2d, angle: number, from: number, to: number) {
  pen.beginPath();
  pen.moveTo(Math.cos(angle) * from, Math.sin(angle) * from);
  pen.lineTo(Math.cos(angle) * to, Math.sin(angle) * to);
  pen.stroke();
}

// 빛을 받는 테두리. 돌려도 빛은 제자리에 있어야 해서 눈금과 따로 그린다
function drawBrass() {
  const [canvas, pen] = layer();
  const ring = (outer: number, inner: number, fill: string | CanvasGradient) => {
    pen.fillStyle = fill;
    pen.beginPath();
    pen.arc(0, 0, outer, 0, TAU);
    pen.arc(0, 0, inner, 0, TAU, true);
    pen.fill();
  };
  const brass = (start: number) => {
    const shine = pen.createConicGradient(start, 0, 0);
    ([[0, '#8d6a30'], [0.09, '#c9a258'], [0.15, '#f0d79a'], [0.21, '#b88f45'], [0.36, '#5f4319'], [0.5, '#94702f'],
      [0.6, '#d6b46c'], [0.66, '#a07a37'], [0.85, '#4e3613'], [1, '#8d6a30']] as const).forEach(([at, color]) => shine.addColorStop(at, color));
    return shine;
  };
  ring(318, 315.5, brass(2.6));
  ring(315.5, 314, '#1d1206');
  ring(314, 302, brass(3.1));
  ring(302, 300.5, '#1d1206');
  ring(300.5, 298, brass(2.6));
  const plate = pen.createLinearGradient(0, -298, 0, 298);
  plate.addColorStop(0, '#141d3e');
  plate.addColorStop(1, '#0a1027');
  ring(298, 254, plate);
  ring(254, 250, brass(3.6));
  ring(250.4, 249.4, '#04060f');

  [[-128, 10], [-28, 8]].forEach(([degrees, size]) => {
    const [x, y] = [Math.cos(radians(degrees)) * 309, Math.sin(radians(degrees)) * 309];
    const glint = pen.createRadialGradient(x, y, 0, x, y, 34);
    glint.addColorStop(0, 'rgba(255, 226, 160, 0.6)');
    glint.addColorStop(1, 'rgba(255, 200, 110, 0)');
    pen.save();
    pen.beginPath();
    pen.arc(0, 0, 318, 0, TAU);
    pen.arc(0, 0, 298, 0, TAU, true);
    pen.clip();
    pen.fillStyle = glint;
    pen.fillRect(x - 34, y - 34, 68, 68);
    pen.restore();
    drawSpark(pen, x, y, size, '#fff4d4');
  });
  return canvas;
}

function drawTicks() {
  const [canvas, pen] = layer();
  pen.strokeStyle = 'rgba(28, 17, 4, 0.42)';
  pen.lineWidth = 2;
  for (let i = 0; i < 240; i += 1) spoke(pen, (i * TAU) / 240, 303, 313);
  pen.strokeStyle = 'rgba(233, 222, 196, 0.5)';
  pen.lineWidth = 1.5;
  for (let degrees = 0; degrees < 360; degrees += 3) {
    const past = (degrees + 270) % STEP_ANGLE;
    // 숫자와 별 모양이 놓이는 자리는 비운다
    if (Math.min(past, STEP_ANGLE - past) < 11 || past === STEP_ANGLE / 2) continue;
    spoke(pen, radians(degrees), 292, 282);
  }
  return canvas;
}

export function createEyepiece(canvas: HTMLCanvasElement) {
  canvas.width = FRAME * DENSITY;
  canvas.height = FRAME * DENSITY;
  const pen = pen2d(canvas);
  pen.scale(DENSITY, DENSITY);
  const brass = drawBrass();
  const ticks = drawTicks();

  // iris: 0이면 열리고 1이면 닫힌다
  return (turn: number, power: number, iris: number) => {
    pen.clearRect(0, 0, FRAME, FRAME);
    pen.save();
    pen.translate(HALF, HALF);
    pen.save();
    pen.beginPath();
    pen.arc(0, 0, GLASS_RADIUS, 0, TAU);
    pen.clip();
    const shade = pen.createRadialGradient(0, 0, GLASS_RADIUS * 0.7, 0, 0, GLASS_RADIUS);
    shade.addColorStop(0, 'rgba(0, 0, 0, 0)');
    shade.addColorStop(0.8, 'rgba(2, 4, 14, 0.3)');
    shade.addColorStop(1, 'rgba(0, 0, 0, 0.9)');
    pen.fillStyle = shade;
    pen.fillRect(-GLASS_RADIUS, -GLASS_RADIUS, GLASS_RADIUS * 2, GLASS_RADIUS * 2);
    pen.strokeStyle = 'rgba(240, 214, 143, 0.5)';
    pen.lineWidth = 1;
    for (let i = 0; i < 4; i += 1) spoke(pen, (i * TAU) / 4, 14, 30);
    if (iris > 0.01) {
      pen.fillStyle = '#020306';
      pen.beginPath();
      pen.arc(0, 0, GLASS_RADIUS, 0, TAU);
      pen.arc(0, 0, GLASS_RADIUS * (1 - iris), 0, TAU, true);
      pen.fill();
    }
    pen.restore();
    pen.drawImage(brass, -HALF, -HALF, FRAME, FRAME);
    pen.save();
    pen.rotate(radians(turn));
    pen.drawImage(ticks, -HALF, -HALF, FRAME, FRAME);
    pen.restore();
    for (let i = 0; i < 6; i += 1) {
      const angle = radians(i * STEP_ANGLE + turn);
      drawSpark(pen, Math.cos(angle) * NUMBER_RADIUS, Math.sin(angle) * NUMBER_RADIUS, 10, '#f3d596');
    }
    pen.beginPath();
    pen.roundRect(-46, NUMBER_RADIUS - 18, 92, 36, 18);
    pen.fillStyle = '#0d1533';
    pen.fill();
    pen.strokeStyle = '#ecc885';
    pen.lineWidth = 1.6;
    pen.stroke();
    pen.fillStyle = '#fff3d6';
    pen.font = "600 21px 'IBM Plex Sans KR', sans-serif";
    pen.textAlign = 'center';
    pen.fillText(`${power}×`, 0, NUMBER_RADIUS + 7.5);
    pen.restore();
  };
}
