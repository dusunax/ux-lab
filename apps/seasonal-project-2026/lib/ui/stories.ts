// 로그인했을 때 일지 위에 보이는 이야기 버튼과 목록. 고르기, 만들기, 제목 바꾸기, 삭제를 부른다.
import { $, create } from '../dom';
import type { StoryItem } from '../model/remoteStore';
import { MAX_TITLE, normalizeTitle } from '../model/storyTitle';

interface StoriesOptions {
  onPick: (id: string) => void;
  onCreate: (title: string) => void;
  onRename: (title: string) => void;
  onDelete: (title: string) => void;
}

export function initStories({ onPick, onCreate, onRename, onDelete }: StoriesOptions) {
  const bar = $('#story-bar');
  const openButton = $<HTMLButtonElement>('#story-btn');
  const menu = $('#story-menu');
  const list = $('#story-list');
  const deleteButton = $<HTMLButtonElement>('#story-delete');
  const dialog = $<HTMLDialogElement>('#story-dialog');
  const input = $<HTMLInputElement>('#story-title-input');
  let items: StoryItem[] = [];
  let currentId = '';
  let onSubmit: (title: string) => void = () => {};

  input.maxLength = MAX_TITLE;
  const current = () => items.find((item) => item.id === currentId);

  function render() {
    $('#story-title').textContent = current()?.title ?? '';
    deleteButton.disabled = items.length < 2;
    list.replaceChildren(...items.map(({ id, title }) => {
      const button = create('button', { text: title });
      button.type = 'button';
      if (id === currentId) button.setAttribute('aria-current', 'true');
      button.addEventListener('click', () => {
        menu.hidePopover();
        if (id !== currentId) onPick(id);
      });
      return create('li', {}, [button]);
    }));
  }

  function askTitle(heading: string, ok: string, value: string, action: (title: string) => void) {
    menu.hidePopover();
    $('#story-dialog-title').textContent = heading;
    $('#story-dialog-ok').textContent = ok;
    input.value = value;
    onSubmit = action;
    dialog.returnValue = '';
    dialog.showModal();
    input.select();
  }
  dialog.addEventListener('close', () => {
    const title = normalizeTitle(input.value);
    if (dialog.returnValue === 'ok' && title) onSubmit(title);
  });
  $('#story-dialog-cancel').addEventListener('click', () => dialog.close());
  $('#story-new').addEventListener('click', () => askTitle('새 이야기', '만들기', '', onCreate));
  $('#story-rename').addEventListener('click', () => askTitle('제목 바꾸기', '바꾸기', current()?.title ?? '', onRename));
  deleteButton.addEventListener('click', () => {
    menu.hidePopover();
    onDelete(current()?.title ?? '');
  });
  menu.addEventListener('beforetoggle', (event) => {
    if ((event as ToggleEvent).newState !== 'open') return;
    const { left, bottom } = openButton.getBoundingClientRect();
    menu.style.left = `${left}px`;
    menu.style.top = `${bottom + 6}px`;
  });

  return {
    get isOpen() {
      return menu.matches(':popover-open');
    },
    show(next: StoryItem[], id: string) {
      items = next;
      currentId = id;
      bar.hidden = false;
      render();
    },
    hide() {
      bar.hidden = true;
      if (menu.matches(':popover-open')) menu.hidePopover();
    },
    rename(title: string) {
      items = items.map((item) => (item.id === currentId ? { ...item, title } : item));
      render();
    },
    focus() {
      openButton.focus();
    },
  };
}
