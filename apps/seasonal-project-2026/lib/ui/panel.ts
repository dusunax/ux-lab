// 조종 패널: 열쇠를 꽂아 돌려야 유리 덮개가 열리고, 덮개를 열어야 스위치를 조작할 수 있다.
// 상태: locked(열쇠 없음) → keyed(열쇠 꽂고 돌림) → open(덮개 열림)

const NUDGE_CLASS = 'nudge';

function nudge(element: HTMLElement) {
  element.classList.remove(NUDGE_CLASS);
  void element.offsetWidth; // 같은 애니메이션을 다시 재생하려고 리플로우를 일으킨다
  element.classList.add(NUDGE_CLASS);
}

interface PanelParts {
  box: HTMLElement;
  lock: HTMLElement;
  hook: HTMLElement;
  cover: HTMLElement;
  // 덮개가 열려야 조작할 수 있는 것들(스위치, 관측 이름표)
  controls: (HTMLButtonElement | HTMLInputElement)[];
  onKey: (keyed: boolean) => void;
  onCover: (open: boolean) => void;
  onStuck: () => void;
}

export function initPanel({ box, lock, hook, cover, controls, onKey, onCover, onStuck }: PanelParts) {
  let keyed = false;
  let open = false;

  function render() {
    box.dataset.state = open ? 'open' : keyed ? 'keyed' : 'locked';
    lock.setAttribute('aria-pressed', String(keyed));
    lock.setAttribute('aria-label', keyed ? '열쇠 빼기' : '열쇠 꽂기');
    cover.setAttribute('aria-expanded', String(open));
    cover.setAttribute('aria-disabled', String(!keyed));
    cover.setAttribute('aria-label', open ? '유리 덮개 닫기' : '유리 덮개 열기');
    controls.forEach((control) => { control.disabled = !open; });
  }

  // 덮개가 열린 채로는 열쇠를 뺄 수 없다
  function toggleKey() {
    if (open) {
      nudge(cover);
      onStuck();
      return;
    }
    keyed = !keyed;
    render();
    onKey(keyed);
  }

  // 열쇠 없이 덮개를 들면 자물쇠가 흔들린다
  function toggleCover() {
    if (!keyed) {
      nudge(lock);
      onStuck();
      return;
    }
    open = !open;
    render();
    onCover(open);
  }

  lock.addEventListener('click', toggleKey);
  hook.addEventListener('click', toggleKey);
  cover.addEventListener('click', toggleCover);
  [lock, cover].forEach((el) => el.addEventListener('animationend', () => el.classList.remove(NUDGE_CLASS)));
  render();
}

export function bindSwitch(button: HTMLElement, apply: (on: boolean) => void) {
  button.addEventListener('click', () => {
    const on = button.getAttribute('aria-checked') !== 'true';
    button.setAttribute('aria-checked', String(on));
    apply(on);
  });
}
