// 처음 온 사람에게 보여 주는 안내.
import { $ } from '../dom';
import { readStored, store, STORAGE_KEYS } from '../storage';

export const [INTRO, SOUND, WRITE, PICK, NAME, DONE] = [0, 1, 2, 3, 4, 5];
export type GuideAction = 'write' | 'pick' | 'name';

// 저절로 열 쪽. 열지 않으면 null
export function firstPage(saved: string | null, hasText: boolean): number | null {
  if (saved === 'open') return hasText ? PICK : INTRO;
  return saved === null && !hasText ? INTRO : null;
}

export function afterAction(page: number, action: GuideAction): number {
  if (page < WRITE && action !== 'write') return page;
  return Math.max(page, { write: PICK, pick: NAME, name: DONE }[action]);
}

const PAGES = [
  { title: '글 속의 말이 별이 돼요', text: '같은 문장에 나온 말끼리 선으로 이어져요.', next: '다음' },
  { title: '소리를 켜고 시작해 보세요', text: '잔잔한 배경음이 흐르고, 별마다 다른 소리가 나요.', next: '소리 켜고 시작', alt: '소리 없이' },
  { title: '한 문장을 써 보세요', text: "떠오르는 말이 없으면 일지의 '예시 보기'를 눌러도 좋아요.", next: '일지 쓰기', alt: '다음' },
  { title: '별을 하나 눌러 보세요', text: '그 말이 나온 문장과 이어진 별을 볼 수 있어요.', alt: '다음' },
  { title: '별자리에 이름을 지어 보세요', text: "별을 누른 뒤 '별자리 이름 짓기'를 눌러 보세요.", alt: '다음' },
  { title: '안내가 끝났어요', text: '안내는 물음표 버튼으로 다시 볼 수 있어요.', alt: '닫기' },
];

interface GuideParts {
  sound: { readonly supported: boolean; readonly on: boolean };
  turnOnSound: () => void;
  onWrite: () => void;
  onReopen: () => void; // 안내를 가리는 것을 치운다
}

export function initGuide({ sound, turnOnSound, onWrite, onReopen }: GuideParts) {
  const box = $('#guide');
  const openButton = $('#guide-btn');
  const next = $('#guide-next');
  const alt = $('#guide-alt');
  let page = INTRO;

  function show(to: number) {
    page = to;
    const { title, text, next: nextLabel, alt: altLabel } = PAGES[page];
    box.dataset.page = String(page);
    box.classList.toggle('intro', page < WRITE);
    $('#guide-step').textContent = page >= WRITE && page < DONE ? `길잡이 ${page - WRITE + 1} / 3` : '';
    $('#guide-title').textContent = title;
    $('#guide-text').textContent = text;
    next.textContent = nextLabel ?? '';
    next.hidden = !nextLabel;
    alt.textContent = altLabel ?? '';
    alt.hidden = !altLabel;
    box.querySelectorAll('.guide-steps circle, .guide-steps line').forEach((mark) => {
      mark.classList.toggle('on', page - WRITE >= Number((mark as SVGElement).dataset.at));
    });
    box.hidden = false;
    openButton.setAttribute('aria-expanded', 'true');
    store(STORAGE_KEYS.guide, page === DONE ? 'done' : 'open');
  }
  function close() {
    box.hidden = true;
    openButton.setAttribute('aria-expanded', 'false');
    store(STORAGE_KEYS.guide, 'done');
  }
  function leave() {
    close();
    openButton.focus();
  }

  next.addEventListener('click', () => {
    if (page === WRITE) return onWrite();
    if (page === SOUND) turnOnSound();
    show(page === INTRO && sound.supported && !sound.on ? SOUND : WRITE);
  });
  alt.addEventListener('click', () => (page === DONE ? leave() : show(page + 1)));
  $('#guide-close').addEventListener('click', leave);
  openButton.addEventListener('click', () => {
    if (!box.hidden) return close();
    onReopen();
    show(INTRO);
  });

  return {
    start(hasText: boolean) {
      const first = firstPage(readStored(STORAGE_KEYS.guide), hasText);
      if (first !== null && box.hidden) show(first);
    },
    did(action: GuideAction) {
      if (box.hidden) return;
      const to = afterAction(page, action);
      if (to === page) return;
      show(to);
      if (action === 'name') $('#guide-title').textContent = '별자리에 이름을 지었어요';
    },
    close,
    get isOpen() {
      return !box.hidden;
    },
  };
}
