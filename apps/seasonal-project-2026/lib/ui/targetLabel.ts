// 조종 패널의 관측 이름표: 입력하는 대로 밤하늘 가운데 큰 글자를 바꾸고 저장한다.
// 비운 채로 나가면 기본값으로 돌아간다.
import { setCenterText } from '../sky/backdrop';
import { readStored, store, STORAGE_KEYS } from '../storage';

const DEFAULT_TARGET = '2026';
// 글자창 폭에 맞춰 글자 수가 많을수록 글자를 줄인다
const FONT_MAX = 14;
const FONT_MIN = 8;
const FONT_STEP = 0.5;

export function initTargetLabel(input: HTMLInputElement, sky: SVGSVGElement) {
  function fit() {
    let size = FONT_MAX;
    input.style.fontSize = `${size}px`;
    while (size > FONT_MIN && input.scrollWidth > input.clientWidth) {
      size -= FONT_STEP;
      input.style.fontSize = `${size}px`;
    }
  }

  function apply(text: string) {
    fit();
    setCenterText(sky, text);
    store(STORAGE_KEYS.target, text);
  }

  input.value = readStored(STORAGE_KEYS.target) ?? DEFAULT_TARGET;
  setCenterText(sky, input.value);
  fit();
  document.fonts?.ready.then(fit); // 글꼴이 늦게 오면 폭이 달라진다

  input.addEventListener('input', () => apply(input.value.trim()));
  input.addEventListener('blur', () => {
    if (input.value.trim()) return;
    input.value = DEFAULT_TARGET;
    apply(DEFAULT_TARGET);
  });
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') input.blur();
  });
}
