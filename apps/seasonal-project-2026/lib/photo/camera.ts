// 망원경 사진기: 렌즈로 밤하늘을 들여다보고, 찍은 사진을 인화해 보여 준다.
import type { CameraSounds } from '../audio/ambient';
import { $ } from '../dom';
import type { SkySnapshot } from '../sky/constellation';
import { bindSwitch } from '../ui/panel';
import { createEyepiece, FRAME, GLASS_RADIUS, NUMBER_RADIUS, radians, STEP_ANGLE } from './eyepiece';
import { type Aim, clamp, clampAim, LAST_STEP, magnify, meteorDelay, nextNumber, POWERS, stepFor, VIEW_RADIUS, zoomTo } from './lens';
import { initPrint } from './print';
import { type Meteor, newMeteor, normalize, paintMeteor, paintSky, pen2d } from './sky';

const GLASS_PIXELS = 1000;
const DRAG_TOLERANCE = 4;
const BLUR_MAX = 5;
const KEY_MOVE = 0.12;
const SHUTTER_OPEN_MS = 330;
const SHUTTER_DONE_MS = 620;
const METEOR_CHECK_MS = 500;
const NAME_PIXELS = 13;
const START: Aim = { x: 0, y: 0, step: 0 };

interface Touch { x: number; y: number; angle: number; onRim: boolean; moved: number }

interface CameraParts {
  takeSky(): SkySnapshot;
  getTitle(): string;
  namesShown(): boolean;
  flip(up: boolean): void;
  sounds: CameraSounds;
}

export function initCamera({ takeSky, getTitle, namesShown, flip, sounds }: CameraParts) {
  const dialog = $<HTMLDialogElement>('#cam');
  const scope = $('#cam-scope');
  const stage = $('#cam-stage');
  const glass = $<HTMLCanvasElement>('#cam-glass');
  const eyepiece = $<HTMLCanvasElement>('#cam-eyepiece');
  const names = $('#cam-names');
  const slider = $<HTMLInputElement>('#cam-zoom');
  const shotBox = $('#cam-shot');
  const picture = $('#cam-picture');
  const recall = $('#cam-recall');
  const powers = [...document.querySelectorAll<HTMLButtonElement>('.cam-power')];
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  const print = initPrint(sounds);

  let drawEyepiece: ReturnType<typeof createEyepiece> | null = null;
  let sky: SkySnapshot = { cx: 0, cy: 0, r: 0, dust: [], edges: [], stars: [] };
  let title = '';
  let target = START;
  let current = START;
  let nameSize = 0;
  let iris = 0;
  let irisTarget = 0;
  let blur = 0;
  let frame = 0;
  let lastFrame = 0;
  let timers: ReturnType<typeof setTimeout>[] = [];
  let shooting = false;

  let meteor: Meteor | null = null;
  let meteorIn = Math.random() * meteorDelay();
  let meteorTimer: ReturnType<typeof setInterval> | undefined;

  const meteorProgress = () => (meteor ? (performance.now() - meteor.startedAt) / meteor.duration : 1);
  const wake = () => { if (!frame && dialog.open) frame = requestAnimationFrame(tick); };

  function placePowers(turn: number) {
    powers.forEach((button, i) => {
      const degrees = 90 - STEP_ANGLE * i + turn;
      const [x, y] = [Math.cos(radians(degrees)) * NUMBER_RADIUS, Math.sin(radians(degrees)) * NUMBER_RADIUS];
      button.style.left = `${((x + FRAME / 2) / FRAME) * 100}%`;
      button.style.top = `${((y + FRAME / 2) / FRAME) * 100}%`;
      // 위쪽 숫자가 뒤집혀 보이지 않게 옆을 지날 때 방향을 바꾸고, 아래 가운데에서는 지금 배율에 자리를 내준다
      const fromBottom = Math.abs(((((degrees - 90 + 540) % 360) + 360) % 360) - 180);
      button.style.rotate = `${y < 0 ? degrees + 90 : degrees - 90}deg`;
      button.style.opacity = String(Math.min(1, Math.abs(Math.sin(radians(degrees))) / 0.35) * clamp((fromBottom - 13) / 6, 0, 1));
    });
  }

  // 렌즈가 작은 휴대폰에서도 같은 크기로 읽히게 한다
  const measureNames = () => { nameSize = names.getAttribute('aria-checked') === 'true' ? NAME_PIXELS / glass.clientWidth : 0; };
  bindSwitch(names, (on) => {
    flip(on);
    wake();
  });

  function tick(now: number) {
    measureNames();
    const elapsed = lastFrame ? Math.min(50, now - lastFrame) : 16.7;
    lastFrame = now;
    const ease = calm.matches ? 1 : 1 - 0.88 ** (elapsed / 16.7);
    const stepGap = target.step - current.step;
    const before = Math.floor(current.step * 10 + 1e-6);
    current = {
      x: current.x + (target.x - current.x) * ease,
      y: current.y + (target.y - current.y) * ease,
      step: Math.abs(stepGap * (1 - ease)) < 0.002 ? target.step : current.step + stepGap * ease,
    };
    const after = Math.floor(current.step * 10 + 1e-6);
    if (after !== before) sounds.notch(Math.floor(after / 10) !== Math.floor(before / 10));
    iris += (irisTarget - iris) * (calm.matches ? 1 : 0.25);
    // 배율이 빨리 바뀔 때만 초점이 잠깐 풀린다
    blur = calm.matches ? 0 : Math.max(blur * 0.92 ** (elapsed / 16.7), Math.min(BLUR_MAX, Math.abs(stepGap) * 4));
    glass.style.filter = blur > 0.15 ? `blur(${blur.toFixed(1)}px)` : '';

    const pen = pen2d(glass);
    paintSky(pen, GLASS_PIXELS, current, sky, title, nameSize);
    const progress = meteorProgress();
    if (meteor && progress < 1) paintMeteor(pen, GLASS_PIXELS, meteor, progress);
    else meteor = null;
    const turn = STEP_ANGLE * current.step;
    drawEyepiece?.(turn, Math.round(POWERS[0] * magnify(current.step)), iris);
    placePowers(turn);

    const drift = Math.hypot(target.x - current.x, target.y - current.y) * magnify(current.step);
    const moving = drift > 0.1 || target.step !== current.step || Math.abs(irisTarget - iris) > 0.004 || blur > 0.15 || meteor;
    frame = moving ? requestAnimationFrame(tick) : 0;
    if (!frame) lastFrame = 0;
  }

  function aimAt(next: Aim) {
    target = clampAim(next);
    slider.value = String(target.step);
    slider.setAttribute('aria-valuetext', `${Math.round(POWERS[0] * magnify(target.step))}배`);
    powers.forEach((button, i) => button.setAttribute('aria-pressed', String(Math.abs(target.step - i) < 0.05)));
    wake();
  }
  const zoom = (step: number, at?: { x: number; y: number }) => aimAt(zoomTo(target, step, sky.stars, at));

  powers.forEach((button, i) => button.addEventListener('click', () => zoom(i)));
  $('#cam-out').addEventListener('click', () => zoom(nextNumber(target.step, -1)));
  $('#cam-in').addEventListener('click', () => zoom(nextNumber(target.step, 1)));
  slider.addEventListener('input', () => zoom(Number(slider.value)));

  // 렌즈 가운데에서 잰 자리. 렌즈 가장자리가 1이다
  function lensPoint({ clientX, clientY }: { clientX: number; clientY: number }) {
    const box = stage.getBoundingClientRect();
    const radius = (box.width * GLASS_RADIUS) / FRAME;
    const x = (clientX - box.left - box.width / 2) / radius;
    const y = (clientY - box.top - box.height / 2) / radius;
    return { x, y, onRim: Math.hypot(x, y) > 1, angle: (Math.atan2(y, x) * 180) / Math.PI };
  }

  eyepiece.addEventListener('wheel', (event) => {
    event.preventDefault();
    const point = lensPoint(event);
    // 트랙패드로 오므리고 벌리면 ctrl을 누른 휠로 온다
    const step = clamp(-event.deltaY * (event.ctrlKey ? 0.02 : 0.004), -0.3, 0.3);
    zoom(target.step + step, point.onRim ? undefined : point);
  }, { passive: false });

  const touches = new Map<number, Touch>();
  let spread = 0;
  const measureSpread = () => {
    const [a, b] = [...touches.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  stage.addEventListener('pointerdown', (event) => {
    if (event.button) return;
    const { angle, onRim } = lensPoint(event);
    touches.set(event.pointerId, { x: event.clientX, y: event.clientY, angle, onRim, moved: 0 });
    if (touches.size === 2) spread = measureSpread();
  });
  stage.addEventListener('pointermove', (event) => {
    const touch = touches.get(event.pointerId);
    if (!touch) {
      stage.classList.toggle('on-rim', lensPoint(event).onRim);
      return;
    }
    const dx = event.clientX - touch.x;
    const dy = event.clientY - touch.y;
    touch.moved += Math.hypot(dx, dy);
    if (touch.moved < DRAG_TOLERANCE) return;
    // 누르자마자 잡으면 배율 숫자가 눌리지 않는다
    if (!stage.hasPointerCapture(event.pointerId)) stage.setPointerCapture(event.pointerId);
    if (touches.size === 1 && touch.onRim) {
      const { angle } = lensPoint(event);
      const turned = ((angle - touch.angle + 540) % 360) - 180;
      touch.angle = angle;
      zoom(target.step + turned / STEP_ANGLE);
    } else if (touches.size === 1) {
      const perPixel = VIEW_RADIUS / magnify(target.step) / ((stage.clientWidth * GLASS_RADIUS) / FRAME);
      aimAt({ ...target, x: target.x - dx * perPixel, y: target.y - dy * perPixel });
    }
    touch.x = event.clientX;
    touch.y = event.clientY;
    if (touches.size !== 2 || !spread) return;
    const [a, b] = [...touches.values()];
    const next = measureSpread();
    zoom(stepFor((magnify(target.step) * next) / spread), lensPoint({ clientX: (a.x + b.x) / 2, clientY: (a.y + b.y) / 2 }));
    spread = next;
  });
  const release = ({ pointerId }: PointerEvent) => {
    touches.delete(pointerId);
    spread = 0;
  };
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', release);

  eyepiece.addEventListener('keydown', (event) => {
    const move = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, number[]>)[event.key];
    const reach = (VIEW_RADIUS / magnify(target.step)) * KEY_MOVE;
    if (move) aimAt({ ...target, x: target.x + move[0] * reach, y: target.y + move[1] * reach });
    else if (event.key === '+' || event.key === '=') zoom(target.step + 0.5);
    else if (event.key === '-') zoom(target.step - 0.5);
    else return;
    event.preventDefault();
  });

  // none: 아직 안 찍음, up: 렌즈 위에 펼침, tucked: 아래에 숨김
  function placeShot(state: 'none' | 'up' | 'tucked') {
    dialog.dataset.shot = state;
    if (state !== 'up') picture.classList.remove('fresh');
    scope.inert = state === 'up';
  }
  function lift() {
    placeShot('up');
    sounds.slide(true);
    print.focus();
  }
  function tuck() {
    placeShot('tucked');
    sounds.slide(false);
    eyepiece.focus({ preventScroll: true });
  }
  recall.addEventListener('click', lift);
  // 끝까지 누르고 뗀 다음에 숨기면, 뗀 자리에 있던 배율 숫자나 셔터가 눌리지 않는다
  $('#cam-dim').addEventListener('click', tuck);

  function shoot() {
    if (shooting) return;
    shooting = true;
    sounds.shutter();
    const progress = meteorProgress();
    // 막 나타나거나 사라지는 때 눌러도 사진에서 별똥별을 알아볼 수 있게 한다
    const caught = meteor && progress < 1 ? { meteor, progress: clamp(progress, 0.25, 0.7) } : null;
    const shot = { aim: { ...current }, sky, title, nameSize, date: new Date(), meteor: caught };
    irisTarget = 1;
    wake();
    timers = [
      setTimeout(() => {
        irisTarget = 0;
        wake();
      }, SHUTTER_OPEN_MS),
      setTimeout(() => {
        shooting = false;
        print.develop(shot);
        // 숨겨 둔 앞 사진이 올라오는 것처럼 보이지 않게, 처음 자리에서 다시 올린다
        shotBox.style.transition = 'none';
        placeShot('none');
        picture.classList.add('fresh');
        void shotBox.offsetWidth;
        shotBox.style.transition = '';
        lift();
      }, SHUTTER_DONE_MS),
    ];
  }
  $('#cam-shutter').addEventListener('click', shoot);

  function checkMeteor() {
    if (document.hidden || shooting || dialog.dataset.shot === 'up' || calm.matches) return;
    meteorIn -= METEOR_CHECK_MS;
    if (meteorIn > 0) return;
    meteorIn = meteorDelay();
    meteor = newMeteor(performance.now());
    sounds.meteor();
    wake();
  }

  function back() {
    if (dialog.dataset.shot === 'up') tuck();
    else dialog.close();
  }
  $('#cam-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation(); // 사진기 밑에 열려 있는 것까지 닫지 않는다
    back();
  });
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    back();
  });
  dialog.addEventListener('close', () => {
    cancelAnimationFrame(frame);
    clearInterval(meteorTimer);
    timers.forEach(clearTimeout);
    touches.clear();
    frame = 0;
    lastFrame = 0;
    iris = 0;
    irisTarget = 0;
    meteor = null;
    shooting = false;
    if (dialog.dataset.shot === 'up') placeShot('tucked');
  });

  return {
    open() {
      if (dialog.open) return;
      if (!drawEyepiece) {
        glass.width = GLASS_PIXELS;
        glass.height = GLASS_PIXELS;
        drawEyepiece = createEyepiece(eyepiece);
      }
      sky = normalize(takeSky());
      title = getTitle();
      names.setAttribute('aria-checked', String(namesShown()));
      dialog.showModal();
      eyepiece.focus({ preventScroll: true });
      meteorTimer = setInterval(checkMeteor, METEOR_CHECK_MS);
      current = START;
      blur = 0;
      aimAt(START);
      // 캔버스는 글꼴을 스스로 받아오지 않는다. 사진을 찍기 전에 받아 둔다
      const letters = title + sky.stars.map(({ name }) => name).join('');
      ["24px 'Do Hyeon'", "13px 'IBM Plex Sans KR'", "600 21px 'IBM Plex Sans KR'"].forEach((font) => {
        document.fonts?.load(font, `${letters}0123456789.×`).then(wake, () => {});
      });
    },
  };
}
