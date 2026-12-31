// 밤하늘 배경음: 음원 파일 없이 Web Audio로 그 자리에서 만든다.
//
// - 패드: 낮게 깔리는 열린 화음이 천천히 숨 쉬고, 30초마다 다른 화음으로 미끄러진다.
// - 반짝임: 몇 초에 한 번 높은 종소리가 멀리서 울린다.
// - 별 소리: 별을 고르거나 새 별이 뜨면 그 별의 종류에 맞는 음이 하나 울린다.
//   같은 별은 언제나 같은 음이다(이름으로 음을 정한다).
// - 효과음: 열쇠를 꽂고 돌리거나 스위치를 젖히거나 유리 덮개를 여닫거나 글자를 칠 때 짧은 잡음과 낮은 울림으로 딸깍거린다.
// - 사진기: 테두리와 셔터는 딸깍거리고, 사진이 움직이거나 펜이 스칠 때는 바람 같은 잡음을 낸다.
// 효과음을 뺀 모든 음은 D장조 5음계(레 미 파# 라 시) 안에서만 골라, 언제 겹쳐도 어울린다.
import type { MentionType } from '../analysis/types';

const SCALE = [0, 2, 4, 7, 9]; // D를 0으로 둔 반음 거리
const ROOT_HZ = 146.83; // D3
const MASTER_GAIN = 0.5;
const FADE_S = 2.5;
const CHORD_EVERY_MS = 30000;
const CHORD_GLIDE_S = 8;
const TWINKLE_MIN_MS = 3500;
const TWINKLE_SPREAD_MS = 5500;
// 별 소리(0.08~0.18)보다 한참 작게, 멀리서 들리는 정도로
const TWINKLE_GAIN = 0.01;
const REVERB_S = 4.5;
// 새 별이 한꺼번에 많이 떠도(예시 글 붙여 넣기) 몇 음만 차례로 울린다
const ARRIVAL_MAX = 3;
const ARRIVAL_GAP_S = 0.16;
// 고를 때 소리 대비 새 별 소리의 크기
const ARRIVAL_GAIN = 2;
// 새 별이 잇달아 뜨면 한 음씩 점점 커진다. 이 시간 동안 새 별이 없으면 처음 크기로 돌아간다
const STREAK_RESET_MS = 5000;
const STREAK_PEAK = 1.8; // 가장 커졌을 때, 첫 음 대비
const STREAK_STEPS = 6; // 몇 번째 음에서 가장 커지는가
// 키를 누르고 있거나 입력 이벤트가 겹쳐 와도 소리가 뭉치지 않게 한다
const TYPE_GAP_MS = 45;
// 화면에서 열쇠가 다 돌아가는 때와 맞춘다
const KEY_TURN_S = 0.42;
// 화면에서 유리 덮개가 패널에 닿아 보이는 때와 맞춘다
const COVER_SHUT_S = 0.45;
// 배율을 빨리 돌려도 눈금 소리가 뭉치지 않게 한다
const NOTCH_GAP_MS = 28;
const PEN_SPARKLE_GAP_MS = 90;

// 두 화음을 오간다: Dsus2(레·라·미) ↔ Bm7 느낌(시·파#·레). 반음 거리, ROOT 기준
const CHORDS = [
  [-12, -5, 0, 2, 7],
  [-15, -8, -3, 0, 4],
];

// 별 종류마다 음역과 음색을 다르게 한다
const VOICES: Record<MentionType, { octave: number; wave: OscillatorType; attack: number; decay: number; gain: number; bell?: boolean }> = {
  time: { octave: 2, wave: 'sine', attack: 0.005, decay: 3.2, gain: 0.16, bell: true },
  emotion: { octave: 1, wave: 'triangle', attack: 0.06, decay: 3.6, gain: 0.12 },
  person: { octave: 1, wave: 'sine', attack: 0.02, decay: 2.6, gain: 0.15 },
  place: { octave: 0, wave: 'sine', attack: 0.04, decay: 4, gain: 0.18 },
  topic: { octave: 2, wave: 'sine', attack: 0.01, decay: 2, gain: 0.08 },
};

const hz = (semitones: number) => ROOT_HZ * 2 ** (semitones / 12);

// 이름 → 5음계 안의 한 음. 같은 이름은 늘 같은 음이 된다
function degreeOf(label: string): number {
  let hash = 0;
  for (const ch of label) hash = (hash * 31 + ch.codePointAt(0)!) >>> 0;
  return SCALE[hash % SCALE.length];
}

// 짧은 잔향: 소리가 사라지는 노이즈를 만들어 공간을 흉내 낸다
function makeReverb(ctx: AudioContext): ConvolverNode {
  const length = Math.floor(ctx.sampleRate * REVERB_S);
  const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let c = 0; c < 2; c += 1) {
    const data = impulse.getChannelData(c);
    for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 3;
  }
  const convolver = ctx.createConvolver();
  convolver.buffer = impulse;
  return convolver;
}

// 마지막으로 통과한 때부터 gapMs가 지나야 다시 통과시킨다
export function createGate(gapMs: number) {
  let last = -Infinity;
  return (now: number) => {
    if (now - last < gapMs) return false;
    last = now;
    return true;
  };
}

export interface CameraSounds {
  // 배율 눈금을 지날 때. 숫자를 지나면 더 크게(true) 울린다
  notch(onNumber: boolean): void;
  shutter(): void;
  // 사진이 올라오거나(true) 내려갈 때(false)
  slide(up: boolean): void;
  meteor(): void;
  pick(pen: number): void;
  // 펜을 긋거나 지우개(3)로 문지르는 동안. 빠를수록 커진다
  draw(speed: number, pen: number): void;
  lift(): void;
  wipe(): void;
  save(): void;
}

export interface Ambient {
  readonly camera: CameraSounds;
  readonly supported: boolean;
  readonly on: boolean;
  setOn(on: boolean): void;
  // 별 하나를 울린다(고를 때)
  star(type: MentionType, label: string): void;
  // 새로 뜬 별들을 차례로 울린다
  arrive(stars: { type: MentionType; label: string }[]): void;
  // 글자를 칠 때
  type(): void;
  // 열쇠를 꽂아 돌리거나(true), 되돌려 뺄 때(false)
  key(inserted: boolean): void;
  // 스위치를 올리거나(true) 내릴 때(false)
  flip(up: boolean): void;
  // 유리 덮개를 열거나(true) 닫을 때(false)
  cover(open: boolean): void;
  // 잠겨 있어 움직이지 않을 때
  stuck(): void;
}

export function createAmbient(): Ambient {
  const supported = typeof window !== 'undefined' && 'AudioContext' in window;
  let ctx: AudioContext | null = null;
  let master: GainNode;
  let dry: GainNode;
  let wet: GainNode;
  let padVoices: OscillatorNode[][] = [];
  let on = false;
  let chord = 0;
  let chordTimer: ReturnType<typeof setInterval> | undefined;
  let twinkleTimer: ReturnType<typeof setTimeout> | undefined;
  let suspendTimer: ReturnType<typeof setTimeout> | undefined;
  let streak = 0;
  let lastArrival = 0;
  let noise: AudioBuffer;
  let penGain: GainNode;
  let penTone: BiquadFilterNode;
  const typeGate = createGate(TYPE_GAP_MS);
  const notchGate = createGate(NOTCH_GAP_MS);
  const sparkleGate = createGate(PEN_SPARKLE_GAP_MS);

  function lfo(target: AudioParam, rate: number, depth: number) {
    const osc = ctx!.createOscillator();
    const gain = ctx!.createGain();
    osc.frequency.value = rate;
    gain.gain.value = depth;
    osc.connect(gain).connect(target);
    osc.start();
  }

  function buildPad() {
    const filter = ctx!.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 800;
    filter.Q.value = 0.4;
    lfo(filter.frequency, 0.04, 350);
    const padGain = ctx!.createGain();
    padGain.gain.value = 0.07;
    filter.connect(padGain);
    padGain.connect(dry);
    padGain.connect(wet);

    padVoices = CHORDS[0].map((semitone, i) => {
      const voiceGain = ctx!.createGain();
      voiceGain.gain.value = 0.5;
      // 화음 음마다 다른 빠르기로 커졌다 작아져 숨 쉬는 느낌을 낸다
      lfo(voiceGain.gain, 0.05 + i * 0.017, 0.35);
      voiceGain.connect(filter);
      // 살짝 어긋난 두 소리를 겹쳐 두께를 만든다
      return [-5, 5].map((cents) => {
        const osc = ctx!.createOscillator();
        osc.type = i === 0 ? 'sine' : 'triangle';
        osc.frequency.value = hz(semitone);
        osc.detune.value = cents;
        osc.connect(voiceGain);
        osc.start();
        return osc;
      });
    });
  }

  function nextChord() {
    chord = (chord + 1) % CHORDS.length;
    const t = ctx!.currentTime;
    padVoices.forEach((pair, i) => pair.forEach((osc) => {
      osc.frequency.setTargetAtTime(hz(CHORDS[chord][i]), t, CHORD_GLIDE_S / 3);
    }));
  }

  function setup() {
    // iPhone은 Web Audio를 무음 스위치에 따라 끈다. 재생용 세션으로 알려 버튼으로 켠 소리는 들리게 한다(Safari 16.4+)
    const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
    if (session) session.type = 'playback';
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = 0;
    // 리미터: 새 별 소리가 겹쳐 커져도 소리가 찢어지지 않게 큰 순간만 눌러 준다.
    // 평소 크기는 문턱 아래라 건드리지 않는다
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -6;
    limiter.knee.value = 4;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.25;
    master.connect(limiter).connect(ctx.destination);
    dry = ctx.createGain();
    dry.gain.value = 0.6;
    dry.connect(master);
    wet = ctx.createGain();
    wet.gain.value = 0.9;
    wet.connect(makeReverb(ctx)).connect(master);
    noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.2), ctx.sampleRate);
    noise.getChannelData(0).forEach((_, i, data) => { data[i] = Math.random() * 2 - 1; });
    buildPad();
    buildPen();
  }

  // 음 하나: 빠르게 올라갔다 천천히 사라진다. bell이면 맑은 배음을 더한다
  function note(freq: number, { wave, attack, decay, gain, bell }: Omit<(typeof VOICES)[MentionType], 'octave'>, when = 0) {
    if (!ctx || !on) return;
    const t = ctx.currentTime + when;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(gain, t + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    env.connect(dry);
    env.connect(wet);
    const partials: [number, number][] = bell ? [[1, 1], [2.76, 0.3], [5.4, 0.12]] : [[1, 1]];
    partials.forEach(([ratio, level]) => {
      const osc = ctx!.createOscillator();
      const g = ctx!.createGain();
      osc.type = wave;
      osc.frequency.value = freq * ratio;
      g.gain.value = level;
      osc.connect(g).connect(env);
      osc.start(t);
      osc.stop(t + attack + decay + 0.1);
    });
  }

  // 딸깍: 잡음의 한 음역만 남겨 아주 짧게 낸다. body를 주면 그 높이의 낮은 울림을 더한다
  function click(freq: number, gain: number, decay: number, { when = 0, body }: { when?: number; body?: number } = {}) {
    if (!ctx || !on) return;
    const t = ctx.currentTime + when;
    const env = ctx.createGain();
    env.gain.setValueAtTime(gain, t);
    env.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    env.connect(dry);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    filter.Q.value = 1.2;
    filter.connect(env);
    const source = ctx.createBufferSource();
    source.buffer = noise;
    source.connect(filter);
    source.start(t);
    source.stop(t + decay);
    if (!body) return;
    const osc = ctx.createOscillator();
    osc.frequency.value = body;
    osc.connect(env);
    osc.start(t);
    osc.stop(t + decay);
  }

  // 쇠나 유리의 맑은 울림: 서로 어긋난 높은 음을 겹친다. 높은 음일수록 작고 짧다
  function ring(freqs: number[], gain: number, decay: number, when: number) {
    freqs.forEach((freq, i) => note(freq, { wave: 'sine', attack: 0.002, decay: decay / (1 + i * 0.3), gain: gain / (i + 1) }, when));
  }

  // 스윽: 잡음의 높이를 옮기며 커졌다 사라진다
  function sweep(from: number, to: number, gain: number, duration: number, when = 0) {
    if (!ctx || !on) return;
    const t = ctx.currentTime + when;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(gain, t + duration * 0.35);
    env.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    env.connect(dry);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 0.9;
    filter.frequency.setValueAtTime(from, t);
    filter.frequency.exponentialRampToValueAtTime(to, t + duration);
    filter.connect(env);
    const source = ctx.createBufferSource();
    source.buffer = noise;
    source.loop = true;
    source.connect(filter);
    source.start(t);
    source.stop(t + duration);
  }

  // 펜이 종이를 스치는 소리는 긋는 내내 이어져야 해서, 늘 흐르는 잡음의 크기만 바꾼다
  function buildPen() {
    penGain = ctx!.createGain();
    penGain.gain.value = 0;
    penGain.connect(dry);
    penTone = ctx!.createBiquadFilter();
    penTone.type = 'bandpass';
    penTone.Q.value = 0.9;
    penTone.connect(penGain);
    const source = ctx!.createBufferSource();
    source.buffer = noise;
    source.loop = true;
    source.connect(penTone);
    source.start();
  }

  const chime = (degree: number, octave: number, gain: number, decay: number, when = 0) => (
    note(hz(SCALE[degree] + octave * 12), { ...VOICES.time, gain, decay }, when));

  const camera: CameraSounds = {
    notch(onNumber) {
      if (!onNumber && !notchGate(performance.now())) return;
      if (onNumber) click(1500, 0.8, 0.05, { body: 210 });
      else click(2900, 0.32, 0.018);
    },
    shutter() {
      // 거울이 올라가고, 셔터가 열렸다 닫힌다
      click(700, 1, 0.05, { body: 150 });
      sweep(1800, 4200, 0.5, 0.2, 0.06);
      click(2300, 1, 0.035, { when: 0.27, body: 260 });
      click(1300, 0.9, 0.06, { when: 0.36, body: 170 });
      sweep(3600, 1500, 0.4, 0.2, 0.38);
    },
    slide(up) {
      sweep(up ? 500 : 1700, up ? 1900 : 420, 0.7, up ? 0.42 : 0.36);
      click(up ? 420 : 300, 0.6, 0.1, { when: up ? 0.4 : 0.3, body: up ? 130 : 95 });
    },
    meteor() {
      sweep(5200, 1600, 0.16, 0.9);
      chime(3, 4, 0.03, 1.6, 0.1);
      chime(1, 4, 0.024, 1.8, 0.28);
    },
    pick(pen) {
      click(2100, 0.7, 0.03, { body: 330 + pen * 60 });
      click(3400, 0.45, 0.02, { when: 0.055 });
    },
    draw(speed, pen) {
      if (!ctx || !on) return;
      const t = ctx.currentTime;
      penTone.frequency.setTargetAtTime((pen === 3 ? 1200 : 2600 + pen * 650) + speed * 500, t, 0.03);
      penGain.gain.cancelScheduledValues(t);
      penGain.gain.setTargetAtTime(Math.min(0.3, 0.05 + speed * 0.14), t, 0.02);
      penGain.gain.setTargetAtTime(0, t + 0.07, 0.03); // 멈추면 저절로 잦아든다
      if (pen === 2 && Math.random() < 0.3 && sparkleGate(performance.now())) chime(Math.floor(Math.random() * SCALE.length), 4, 0.018, 0.7);
    },
    lift() {
      if (!ctx) return;
      penGain.gain.cancelScheduledValues(ctx.currentTime);
      penGain.gain.setTargetAtTime(0, ctx.currentTime, 0.02);
    },
    wipe: () => [0, 0.11, 0.22].forEach((when, i) => sweep(i % 2 ? 1300 : 2000, i % 2 ? 2100 : 1200, 0.7, 0.12, when)),
    save() {
      click(1500, 0.7, 0.04, { body: 240 });
      chime(0, 3, 0.16, 1.4, 0.08);
      chime(3, 3, 0.14, 1.8, 0.2);
    },
  };

  function twinkle() {
    const semitone = SCALE[Math.floor(Math.random() * SCALE.length)] + 24 + 12 * Math.floor(Math.random() * 2);
    note(hz(semitone), { ...VOICES.time, gain: TWINKLE_GAIN, decay: 2.8 });
    twinkleTimer = setTimeout(twinkle, TWINKLE_MIN_MS + Math.random() * TWINKLE_SPREAD_MS);
  }

  function starFreq(type: MentionType, label: string) {
    return hz(degreeOf(label) + VOICES[type].octave * 12);
  }

  // 화음·종소리 예약. 오디오가 멈춘 동안 돌면 멈춘 시각에 음이 쌓여 다시 켤 때 한꺼번에 울리므로,
  // 오디오를 멈출 때는 반드시 함께 멈춘다
  function startTimers() {
    stopTimers();
    chordTimer = setInterval(nextChord, CHORD_EVERY_MS);
    twinkleTimer = setTimeout(twinkle, TWINKLE_MIN_MS);
  }
  function stopTimers() {
    clearInterval(chordTimer);
    clearTimeout(twinkleTimer);
  }

  function setOn(next: boolean) {
    if (!supported || next === on) return;
    on = next;
    if (on) {
      if (!ctx) setup();
      clearTimeout(suspendTimer);
      void ctx!.resume();
      const t = ctx!.currentTime;
      master.gain.cancelScheduledValues(t);
      master.gain.setTargetAtTime(MASTER_GAIN, t, FADE_S / 3);
      startTimers();
      return;
    }
    stopTimers();
    if (!ctx) return;
    const t = ctx.currentTime;
    master.gain.cancelScheduledValues(t);
    master.gain.setTargetAtTime(0, t, FADE_S / 4);
    // 소리가 다 줄어든 뒤 멈춰 기기 자원을 아낀다
    suspendTimer = setTimeout(() => { if (!on) void ctx?.suspend(); }, FADE_S * 1000);
  }

  // 탭을 떠나면 잠시 멈추고, 돌아오면 이어서 울린다
  if (supported) {
    document.addEventListener('visibilitychange', () => {
      if (!ctx || !on) return;
      if (document.hidden) {
        stopTimers();
        void ctx.suspend();
      } else {
        void ctx.resume();
        startTimers();
      }
    });
  }

  return {
    supported,
    camera,
    get on() {
      return on;
    },
    setOn,
    star(type, label) {
      note(starFreq(type, label), VOICES[type]);
    },
    arrive(stars) {
      if (!on || stars.length === 0) return;
      const now = performance.now();
      if (now - lastArrival > STREAK_RESET_MS) streak = 0;
      lastArrival = now;
      stars.slice(0, ARRIVAL_MAX).forEach(({ type, label }, i) => {
        const swell = 1 + (STREAK_PEAK - 1) * Math.min(streak / (STREAK_STEPS - 1), 1);
        streak += 1;
        note(starFreq(type, label), { ...VOICES[type], gain: VOICES[type].gain * ARRIVAL_GAIN * swell }, i * ARRIVAL_GAP_S);
      });
    },
    type() {
      if (!on || !typeGate(performance.now())) return;
      // 청축처럼 날카롭게 걸린 뒤 바닥을 치고, 손을 떼면 작게 되돌아온다. 글자마다 조금씩 다르게 울린다
      const vary = 0.9 + Math.random() * 0.2;
      click(5200 * vary, 0.6, 0.014);
      click(2300 * vary, 0.55, 0.035, { when: 0.014, body: 230 * vary });
      ring([3300 * vary, 5100 * vary], 0.02, 0.07, 0.014);
      click(4300 * vary, 0.22, 0.012, { when: 0.075 });
    },
    key(inserted) {
      // 꽂을 때는 열쇠 이가 핀을 스치는 소리가 먼저 난다
      if (inserted) [0.03, 0.08, 0.12, 0.17].forEach((when, i) => click(3600 + i * 350, 0.26, 0.03, { when }));
      const turn = inserted ? KEY_TURN_S : 0.09;
      click(2400, 0.34, 0.04, { when: turn - 0.09 });
      click(900, 0.6, 0.12, { when: turn, body: 120 });
      if (inserted) return;
      // 뺀 열쇠를 쇠 패널에 내려놓으면 두 번 튕기고 멎는다
      [0.18, 0.26, 0.31].forEach((when, i) => {
        const level = 0.5 ** i;
        click(5600, 0.25 * level, 0.02, { when });
        ring([2780, 4430, 6910, 9150].map((freq) => freq * (1 + i * 0.03)), 0.06 * level, 0.5 - i * 0.12, when);
      });
    },
    flip(up) {
      click(up ? 2600 : 2000, 0.4, 0.03);
      click(up ? 1300 : 1000, 0.45, 0.07, { when: 0.035, body: up ? 210 : 160 });
    },
    cover(open) {
      // 열 때는 걸쇠가 풀리며 유리가 가볍게 울리고, 닫을 때는 다 내려온 뒤 부딪힌다
      const when = open ? 0.02 : COVER_SHUT_S;
      click(open ? 2200 : 1100, open ? 0.3 : 0.5, open ? 0.04 : 0.09, { when, body: open ? undefined : 140 });
      ring([2350, 3920, 6150], open ? 0.03 : 0.05, 0.35, when);
    },
    stuck() {
      [0, 0.09].forEach((when, i) => click(650, 0.6 - i * 0.2, 0.06, { when, body: 95 }));
    },
  };
}
