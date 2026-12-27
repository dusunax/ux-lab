// 조종 패널의 관측 이름표: 밤하늘 가운데 큰 글자이자 이야기 제목이다. 입력하는 대로 바꾸고 저장한다.
// 비운 채로 나가면 기본값으로 돌아간다.
import { DEFAULT_TITLE, normalizeTitle, titleOrDefault } from '../model/storyTitle';
import { setCenterText } from '../sky/backdrop';
import { readStored, store, STORAGE_KEYS } from '../storage';

// 글자창 폭에 맞춰 글자 수가 많을수록 글자를 줄인다
const FONT_MAX = 14;
const FONT_MIN = 8;
const FONT_STEP = 0.5;

export const storedTitle = () => titleOrDefault(readStored(STORAGE_KEYS.target));

// onRename은 사용자가 제목을 바꿨을 때만 부른다
export function initTargetLabel(input: HTMLInputElement, sky: SVGSVGElement, onRename: (title: string) => void) {
  function fit() {
    let size = FONT_MAX;
    input.style.fontSize = `${size}px`;
    while (size > FONT_MIN && input.scrollWidth > input.clientWidth) {
      size -= FONT_STEP;
      input.style.fontSize = `${size}px`;
    }
  }

  function show(text: string) {
    fit();
    setCenterText(sky, text);
    store(STORAGE_KEYS.target, text);
  }

  function set(title: string) {
    input.value = title;
    show(title);
  }

  function rename(title: string) {
    set(title);
    onRename(title);
  }

  set(storedTitle());
  document.fonts?.ready.then(fit); // 글꼴이 늦게 오면 폭이 달라진다

  input.addEventListener('input', () => {
    show(input.value.trim());
    const title = normalizeTitle(input.value);
    if (title) onRename(title);
  });
  input.addEventListener('blur', () => {
    if (!normalizeTitle(input.value)) rename(DEFAULT_TITLE);
  });
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') input.blur();
  });

  return {
    get title() {
      return titleOrDefault(input.value);
    },
    set,
    rename,
  };
}
