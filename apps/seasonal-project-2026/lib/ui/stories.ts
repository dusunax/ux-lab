// 로그인했을 때 일지 위에 보이는 이야기 버튼과 목록. 고르기, 만들기, 제목 바꾸기, 삭제를 부른다.
import { $, create } from '../dom';
import type { StoryItem } from '../model/remoteStore';
import { MAX_TITLE, normalizeTitle } from '../model/storyTitle';
import { svgEl } from '../sky/backdrop';

interface StoriesOptions {
  onPick: (id: string) => void;
  onCreate: (title: string) => void;
  onRename: (title: string) => void;
  onDelete: (title: string) => void;
}

const BUTTON_GAP = 6;
const EDGE_GAP = 12;
const MIN_HEIGHT = 240;

export function currentFirst(items: StoryItem[], id: string): StoryItem[] {
  return [...items.filter((item) => item.id === id), ...items.filter((item) => item.id !== id)];
}

// view는 키보드에 덮이지 않은 화면의 위아래 끝이다
export function placeMenu(buttonBottom: number, view: { top: number; bottom: number }) {
  const end = view.bottom - EDGE_GAP;
  const top = Math.max(view.top + EDGE_GAP, Math.min(buttonBottom + BUTTON_GAP, end - MIN_HEIGHT));
  return { top, maxHeight: end - top };
}

function createStar() {
  const star = svgEl('svg', { viewBox: '0 0 16 16', 'aria-hidden': 'true' });
  svgEl('path', { d: 'M8 1.5c.8 4.2 2.3 5.7 6.5 6.5-4.2.8-5.7 2.3-6.5 6.5-.8-4.2-2.3-5.7-6.5-6.5 4.2-.8 5.7-2.3 6.5-6.5z' }, star);
  return star;
}

export function initStories({ onPick, onCreate, onRename, onDelete }: StoriesOptions) {
  const bar = $('#story-bar');
  const openButton = $<HTMLButtonElement>('#story-btn');
  const menu = $('#story-menu');
  const list = $('#story-list');
  const newButton = $<HTMLButtonElement>('#story-new');
  const tools = $('#story-tools');
  const renameButton = $<HTMLButtonElement>('#story-rename');
  const deleteButton = $<HTMLButtonElement>('#story-delete');
  const form = $<HTMLFormElement>('#story-form');
  const input = $<HTMLInputElement>('#story-title-input');
  let items: StoryItem[] = [];
  let currentId = '';
  let onSubmit: (title: string) => void = () => {};

  input.maxLength = MAX_TITLE;
  const currentTitle = () => items.find((item) => item.id === currentId)?.title ?? '';
  const isOpen = () => menu.matches(':popover-open');

  function createRow({ id, title }: StoryItem) {
    const button = create('button', { className: 'story-pick' }, [createStar(), create('span', { text: title })]);
    button.type = 'button';
    button.addEventListener('click', () => {
      menu.hidePopover();
      if (id !== currentId) onPick(id);
    });
    if (id !== currentId) return create('li', {}, [button]);
    button.setAttribute('aria-current', 'true');
    return create('li', { className: 'current' }, [button, tools]);
  }

  function render() {
    $('#story-title').textContent = currentTitle();
    deleteButton.hidden = items.length < 2;
    form.hidden = true;
    newButton.hidden = false;
    menu.append(form, tools); // 목록을 새로 그려도 사라지지 않게 먼저 꺼내 둔다
    list.replaceChildren(...currentFirst(items, currentId).map(createRow));
  }

  function ask(label: string, ok: string, value: string, action: (title: string) => void) {
    form.hidden = false;
    $('#story-form-ok').textContent = ok;
    input.setAttribute('aria-label', `${label}, ${MAX_TITLE}자까지`);
    input.placeholder = label;
    input.value = value;
    onSubmit = action;
    input.focus();
    input.select();
  }
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const title = normalizeTitle(input.value);
    if (title) onSubmit(title);
  });
  newButton.addEventListener('click', () => {
    render();
    newButton.hidden = true;
    ask('새 이야기 제목', '만들기', '', onCreate);
  });
  renameButton.addEventListener('click', () => {
    render();
    $('.current', list).replaceChildren(form);
    ask('이야기 제목', '바꾸기', currentTitle(), (title) => {
      if (title === currentTitle()) render();
      else onRename(title);
      renameButton.focus();
    });
  });
  deleteButton.addEventListener('click', (event) => {
    if (event.detail > 1) return; // 제목 바꾸기를 두 번 누르면 그 자리에 나타난 이 버튼에 닿는다
    menu.hidePopover();
    onDelete(currentTitle());
  });

  function place() {
    const view = window.visualViewport?.scale === 1 ? window.visualViewport : null; // 확대했을 때는 키보드가 아니다
    const top = view?.offsetTop ?? 0;
    const { left, bottom } = openButton.getBoundingClientRect();
    const placed = placeMenu(bottom, { top, bottom: top + (view?.height ?? window.innerHeight) });
    menu.style.left = `${left}px`;
    menu.style.top = `${placed.top}px`;
    menu.style.maxHeight = `${placed.maxHeight}px`;
  }
  menu.addEventListener('beforetoggle', (event) => {
    if ((event as ToggleEvent).newState !== 'open') return;
    render();
    place();
  });
  const placeOpen = () => { if (isOpen()) place(); };
  window.visualViewport?.addEventListener('resize', placeOpen);
  window.visualViewport?.addEventListener('scroll', placeOpen);

  return {
    get isOpen() {
      return isOpen();
    },
    show(next: StoryItem[], id: string) {
      items = next;
      currentId = id;
      bar.hidden = false;
      render();
    },
    hide() {
      bar.hidden = true;
      if (isOpen()) menu.hidePopover();
    },
    rename(title: string) {
      items = items.map((item) => (item.id === currentId ? { ...item, title } : item));
      render();
    },
    open() {
      menu.showPopover();
      $('[aria-current]', list).focus();
    },
    focus() {
      if (isOpen()) menu.hidePopover();
      openButton.focus();
    },
  };
}
