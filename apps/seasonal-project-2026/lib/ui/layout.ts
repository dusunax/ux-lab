// 데스크톱: 일지 영역 너비를 손잡이로 조절한다. 모바일: 일지를 아래쪽 서랍으로 접고 편다.

const MOBILE_QUERY = '(max-width: 820px)';
const PAPER_DEFAULT = 420;
const PAPER_MIN = 320;
const PAPER_MAX = 720;
const PAPER_MAX_RATIO = 0.6;
const KEY_STEP = 16;
const TAP_TOLERANCE = 6;
// 접힌 위치에서 이 비율 이상 끌어 올리면 연다(열린 상태에서는 이만큼 내리면 닫는다)
const SNAP_RATIO = 0.3;

import { readStored, store, STORAGE_KEYS } from '../storage';

const readWidth = () => Number(readStored(STORAGE_KEYS.paperWidth)) || PAPER_DEFAULT;
const saveWidth = (width: number) => store(STORAGE_KEYS.paperWidth, String(width));

const maxPaperWidth = (windowWidth: number) => Math.max(PAPER_MIN, Math.min(PAPER_MAX, windowWidth * PAPER_MAX_RATIO));

export const fitPaperWidth = (width: number, windowWidth: number) =>
  Math.round(Math.min(maxPaperWidth(windowWidth), Math.max(PAPER_MIN, width)));

export function initResizeHandle(layout: HTMLElement, handle: HTMLElement) {
  let width = readWidth();

  const fitted = () => fitPaperWidth(width, window.innerWidth);

  function show() {
    layout.style.setProperty('--paper-width', `${fitted()}px`);
    handle.setAttribute('aria-valuemin', String(PAPER_MIN));
    handle.setAttribute('aria-valuemax', String(Math.round(maxPaperWidth(window.innerWidth))));
    handle.setAttribute('aria-valuenow', String(fitted()));
  }

  function apply(next: number, persist = true) {
    width = fitPaperWidth(next, window.innerWidth);
    show();
    if (persist) saveWidth(width);
  }

  handle.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    handle.setPointerCapture(event.pointerId);
    layout.classList.add('resizing');
  });
  handle.addEventListener('pointermove', (event) => {
    if (!handle.hasPointerCapture(event.pointerId)) return;
    apply(event.clientX - layout.getBoundingClientRect().left, false);
  });
  // 끊겨도(pointercancel·포인터 놓침) 끝낸다. lostpointercapture는 pointerup 뒤에도 오므로 한 번만 처리한다.
  function endResize() {
    if (!layout.classList.contains('resizing')) return;
    layout.classList.remove('resizing');
    saveWidth(width);
  }
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((type) => handle.addEventListener(type, endResize));
  handle.addEventListener('dblclick', () => apply(PAPER_DEFAULT));
  handle.addEventListener('keydown', (event) => {
    const step = ({ ArrowLeft: -KEY_STEP, ArrowRight: KEY_STEP } as Record<string, number>)[event.key];
    if (!step) return;
    event.preventDefault();
    apply(fitted() + step);
  });
  window.addEventListener('resize', show);
  show();
}

interface DrawerParts {
  paper: HTMLElement;
  body: HTMLElement;
  handle: HTMLElement;
  closeButton: HTMLElement;
  scrim: HTMLElement;
  onToggle: (open: boolean) => void;
}

export interface Drawer {
  open(): void;
  close(): void;
  // 모바일에서 서랍이 열려 화면을 덮고 있는가
  readonly isOpen: boolean;
}

export function initDrawer({ paper, body, handle, closeButton, scrim, onToggle }: DrawerParts): Drawer {
  // 모듈을 불러올 때가 아니라 시작할 때 읽는다(서버 렌더링에는 window가 없다)
  const mobile = window.matchMedia(MOBILE_QUERY);
  let open = false;
  let drag: { startY: number; base: number; offset: number | null } | null = null;

  const closedOffset = () => paper.offsetHeight - parseFloat(getComputedStyle(paper).getPropertyValue('--peek'));

  function setOpen(next: boolean) {
    open = next;
    paper.classList.toggle('open', open);
    paper.style.transform = '';
    handle.setAttribute('aria-expanded', String(open));
    scrim.hidden = !open || !mobile.matches;
    // 접혀 있는 동안에는 화면 밖 내용에 포커스가 가지 않게 한다
    body.inert = mobile.matches && !open;
    onToggle(open && mobile.matches);
  }

  handle.addEventListener('pointerdown', (event) => {
    if (!mobile.matches) return;
    handle.setPointerCapture(event.pointerId);
    drag = { startY: event.clientY, base: open ? 0 : closedOffset(), offset: null };
    paper.classList.add('dragging');
  });
  handle.addEventListener('pointermove', (event) => {
    if (!drag) return;
    const dy = event.clientY - drag.startY;
    if (drag.offset === null && Math.abs(dy) < TAP_TOLERANCE) return;
    drag.offset = Math.min(closedOffset(), Math.max(0, drag.base + dy));
    paper.style.transform = `translateY(${drag.offset}px)`;
  });
  handle.addEventListener('pointerup', () => {
    if (!drag) return;
    const { offset } = drag;
    drag = null;
    paper.classList.remove('dragging');
    if (offset === null) {
      setOpen(!open);
      return;
    }
    const closed = closedOffset();
    setOpen(open ? offset < closed * SNAP_RATIO : offset < closed * (1 - SNAP_RATIO));
  });
  // 끌다가 끊기면 끌기 전 상태로 되돌린다
  function cancelDrag() {
    if (!drag) return;
    drag = null;
    paper.classList.remove('dragging');
    setOpen(open);
  }
  handle.addEventListener('pointercancel', cancelDrag);
  handle.addEventListener('lostpointercapture', cancelDrag);
  // 키보드(Enter·Space)로 누른 경우: 포인터 이벤트 없이 click만 온다
  handle.addEventListener('click', (event) => {
    if (event.detail === 0) setOpen(!open);
  });
  scrim.addEventListener('click', () => setOpen(false));
  closeButton.addEventListener('click', () => {
    setOpen(false);
    handle.focus(); // 닫기 버튼은 서랍과 함께 사라진다
  });
  mobile.addEventListener('change', () => setOpen(false));
  // 휴대폰 키보드는 화면을 줄이지 않고 아래쪽을 덮는다. 덮인 높이만큼 서랍 안을 줄여 알림이 키보드 위에 오게 한다
  const visible = window.visualViewport;
  function fitKeyboard() {
    const covered = visible && visible.scale === 1 ? window.innerHeight - visible.offsetTop - visible.height : 0; // 확대했을 때는 키보드가 아니다
    paper.style.setProperty('--covered', `${Math.max(0, covered)}px`);
  }
  visible?.addEventListener('resize', fitKeyboard);
  visible?.addEventListener('scroll', fitKeyboard);
  setOpen(false);
  return {
    open: () => setOpen(true),
    close: () => setOpen(false),
    get isOpen() {
      return open && mobile.matches;
    },
  };
}

// 조종 패널은 데스크톱에서는 일지 아래에, 모바일에서는 밤하늘 쪽 팝업에 둔다. 요소를 그대로 옮겨 스위치 상태를 지킨다.
export function initPanelPlace(panel: HTMLElement, body: HTMLElement, popup: HTMLDialogElement, button: HTMLElement) {
  const mobile = window.matchMedia(MOBILE_QUERY);
  function place() {
    popup.close();
    (mobile.matches ? popup : body).append(panel);
  }
  mobile.addEventListener('change', place);
  button.addEventListener('click', () => popup.showModal());
  popup.addEventListener('click', (event) => {
    if (event.target === popup) popup.close(); // 패널 바깥
  });
  place();
}

export function initFullscreen(target: HTMLElement, button: HTMLElement) {
  if (!document.fullscreenEnabled) {
    button.hidden = true;
    return;
  }
  button.addEventListener('click', async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await target.requestFullscreen();
    } catch (error) {
      console.error('전체 화면 전환 실패:', error);
    }
  });
  document.addEventListener('fullscreenchange', () => {
    const on = document.fullscreenElement === target;
    button.setAttribute('aria-pressed', String(on));
  });
}
