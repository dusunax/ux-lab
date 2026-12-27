// 로그인 버튼과 팝업, 그리고 계정과 브라우저의 글이 다를 때 무엇을 남길지 묻는 창.
import type { AiStatus, AiUsage } from '../analysis/types';
import { $ } from '../dom';
import { normalizeUsername } from '../model/username';

export type AccountState = 'hidden' | 'signed-out' | 'signed-in';
export type Keep = 'account' | 'browser';
type SavedAt = Record<Keep, string | null | undefined>;

const KEEP_COPY = {
  conflict: {
    title: '어느 글을 남길까요?',
    message: '계정과 이 브라우저에 서로 다른 글이 있어요. 고르지 않은 글은 되돌릴 수 없어요. ‘나중에’를 누르면 둘 다 그대로 남아요.',
    account: '계정의 글',
    browser: '이 브라우저의 글',
  },
  add: {
    title: '이 브라우저의 글을 추가할까요?',
    message: '계정에 없는 글이 이 브라우저에 있어요. 지운 글은 되돌릴 수 없어요. ‘나중에’를 누르면 그대로 남아요.',
    account: '지우기',
    browser: '새 이야기로 추가',
  },
};

interface AccountOptions {
  onOpen: () => void;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onDelete: () => void;
  onToggleAi: (on: boolean) => Promise<void>;
  // 저장한 이름이나 저장하지 못한 이유를 돌려준다. 로그인이 풀렸으면 null이고, 알림은 부른 쪽이 띄운다
  onRename: (username: string) => Promise<{ username: string } | { error: string } | null>;
}

function formatTime(iso: string | null | undefined): string {
  const date = new Date(iso ?? '');
  return Number.isNaN(date.getTime()) ? '알 수 없어요'
    : date.toLocaleString('ko-KR', { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit' });
}

// 다 쓰기 전에는 100%로, 쓴 뒤에는 0%로 보이지 않게 한다
export function usagePercent({ used, limit }: AiUsage): number {
  return used > 0 ? Math.max(1, Math.floor((used / limit) * 100)) : 0;
}

export function initAccount({ onOpen, onSignIn, onSignOut, onDelete, onToggleAi, onRename }: AccountOptions) {
  const openButton = $<HTMLButtonElement>('#account-btn');
  const popup = $('#account');
  const title = $('#account-title');
  const editButton = $<HTMLButtonElement>('#username-edit');
  const form = $<HTMLFormElement>('#username-form');
  const nameInput = $<HTMLInputElement>('#username-input');
  const saveButton = $<HTMLButtonElement>('#username-save');
  const cancelButton = $<HTMLButtonElement>('#username-cancel');
  const nameError = $('#username-error');
  const signInButton = $<HTMLButtonElement>('#sign-in');
  const signOutButton = $<HTMLButtonElement>('#sign-out');
  const deleteButton = $<HTMLButtonElement>('#delete-account');
  const aiSwitch = $<HTMLInputElement>('#ai-on');
  const signedOut = $('#signed-out');
  const signedIn = $('#signed-in');
  const message = $('#account-message');
  const dialog = $<HTMLDialogElement>('#keep-dialog');

  // 팝업을 닫아 두었어도 알림을 놓치지 않게 연다. 쓰던 글의 커서는 그대로 둔다
  const reveal = () => {
    if (message.textContent && !openButton.hidden && !popup.matches(':popover-open')) popup.showPopover();
  };

  const bind = (button: HTMLButtonElement, action: () => Promise<void>, pending?: string) => {
    const label = button.textContent;
    button.addEventListener('click', async () => {
      button.disabled = true; // 끝나기 전에 두 번 누르지 않게 한다
      message.textContent = '';
      if (pending) button.textContent = pending;
      try {
        await action();
      } finally {
        if (pending) button.textContent = label;
        button.disabled = false;
      }
    });
  };
  bind(signInButton, onSignIn);
  bind(signOutButton, onSignOut, '로그아웃하는 중이에요');
  deleteButton.addEventListener('click', onDelete);
  aiSwitch.addEventListener('change', async () => {
    message.textContent = '';
    aiSwitch.disabled = true;
    await onToggleAi(aiSwitch.checked);
    aiSwitch.disabled = false;
    if (popupOpen) aiSwitch.focus(); // 잠근 동안 잃은 포커스를 되돌린다
  });

  // 버튼에는 아이콘만 있어 이름을 따로 붙인다. 마우스를 올려도 같은 말이 보인다
  const describe = () => {
    const text = openButton.dataset.state === 'signed-in' ? `내 계정, ${title.textContent}(으)로 로그인됨` : '로그인';
    openButton.setAttribute('aria-label', text);
    openButton.title = text;
  };

  // 이름 입력 오류는 계정 알림(message)과 따로 둔다. 이름을 고쳐도 계정 알림이 지워지지 않게 한다
  const showNameError = (text: string) => {
    nameError.textContent = text;
    nameInput.setAttribute('aria-invalid', String(Boolean(text)));
  };
  let saving = false;
  const setSaving = (on: boolean) => {
    saving = on;
    saveButton.disabled = on;
    cancelButton.disabled = on; // 이미 보낸 이름은 취소할 수 없다
    nameInput.readOnly = on;
  };
  const editing = (on: boolean) => {
    showNameError('');
    form.hidden = !on;
    title.hidden = on;
    editButton.hidden = on || openButton.dataset.state !== 'signed-in';
  };
  editButton.addEventListener('click', () => {
    nameInput.value = title.textContent ?? '';
    editing(true);
    nameInput.select();
  });
  cancelButton.addEventListener('click', () => {
    editing(false);
    editButton.focus();
  });
  let popupOpen = false;
  // toggle은 조금 늦게 와서, 열자마자 누른 Esc를 놓치지 않게 beforetoggle로 적는다
  popup.addEventListener('beforetoggle', (event) => {
    popupOpen = (event as ToggleEvent).newState === 'open';
    if (popupOpen) onOpen();
  });
  popup.addEventListener('toggle', () => {
    // 고치다가 팝업을 닫으면 그만둔 것으로 본다. 저장하는 중이면 결과를 보고 정한다
    if (!popupOpen && !saving) editing(false);
  });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (saving) return;
    const next = normalizeUsername(nameInput.value);
    showNameError(next ? '' : '이름은 1~20자로 쓰고, 보이지 않는 글자는 빼 주세요.');
    if (!next) return nameInput.focus();
    setSaving(true);
    const result = next === title.textContent ? { username: next } : await onRename(next);
    setSaving(false);
    if (!result || openButton.dataset.state !== 'signed-in') return;
    if ('error' in result) {
      showNameError(result.error);
      if (!popupOpen) popup.showPopover(); // 저장하는 동안 닫았어도 실패는 알린다
      return;
    }
    title.textContent = result.username;
    describe();
    editing(false);
    if (popupOpen) editButton.focus();
  });

  return {
    get isOpen() {
      return popupOpen;
    },
    show(state: AccountState, username = '') {
      openButton.hidden = state === 'hidden';
      openButton.dataset.state = state;
      title.textContent = state === 'signed-in' ? username : '로그인';
      describe();
      editing(false);
      reveal(); // 버튼이 나타나기 전에 온 알림
      signedOut.hidden = state !== 'signed-out';
      signedIn.hidden = state !== 'signed-in';
      deleteButton.hidden = state !== 'signed-in';
    },
    showAi({ enabled = false, on = false, usage }: AiStatus) {
      $('#ai').hidden = !enabled;
      aiSwitch.checked = on;
      $('#ai-note').hidden = on;
      $('#ai-usage').hidden = !on || !usage;
      if (!usage) return;
      const percent = usagePercent(usage);
      $('#ai-usage-ring').style.strokeDasharray = `${percent} 100`;
      $('#ai-usage-title').textContent = percent < 100 ? `오늘 사용량: ${percent}%` : '오늘 사용량을 다 썼어요';
    },
    notify(text: string) {
      message.textContent = text;
      reveal();
    },
    // savedAt이 있으면 둘 중 하나를 고르고, 없으면 브라우저의 글을 더할지 묻는다. '나중에'를 누르거나 Esc로 닫으면 null
    askKeep(savedAt: SavedAt | null): Promise<Keep | null> {
      const copy = KEEP_COPY[savedAt ? 'conflict' : 'add'];
      $('#keep-title').textContent = copy.title;
      $('#keep-message').textContent = copy.message;
      $('#keep-account').textContent = copy.account;
      $('#keep-browser').textContent = copy.browser;
      $('#keep-times').hidden = !savedAt;
      $('#keep-account-at').textContent = formatTime(savedAt?.account);
      $('#keep-browser-at').textContent = formatTime(savedAt?.browser);
      return new Promise((resolve) => {
        dialog.addEventListener('close', () => {
          const value = dialog.returnValue;
          resolve(value === 'account' || value === 'browser' ? value : null);
        }, { once: true });
        dialog.returnValue = '';
        dialog.showModal();
      });
    },
  };
}
