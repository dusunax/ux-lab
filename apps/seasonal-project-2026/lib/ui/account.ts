// 로그인 버튼과 팝업, 그리고 계정과 브라우저의 글이 다를 때 무엇을 남길지 묻는 창.
import { $ } from '../dom';

export type AccountState = 'hidden' | 'signed-out' | 'signed-in';
export type Keep = 'account' | 'browser';

interface AccountOptions {
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
}

export function initAccount({ onSignIn, onSignOut }: AccountOptions) {
  const openButton = $<HTMLButtonElement>('#account-btn');
  const popup = $('#account');
  const title = $('#account-title');
  const signInButton = $<HTMLButtonElement>('#sign-in');
  const signOutButton = $<HTMLButtonElement>('#sign-out');
  const signedOut = $('#signed-out');
  const signedIn = $('#signed-in');
  const message = $('#account-message');
  const dialog = $<HTMLDialogElement>('#keep-dialog');

  // 팝업을 닫아 두었어도 알림을 놓치지 않게 연다. 쓰던 글의 커서는 그대로 둔다
  const reveal = () => {
    if (message.textContent && !openButton.hidden && !popup.matches(':popover-open')) popup.showPopover();
  };

  const bind = (button: HTMLButtonElement, action: () => Promise<void>) => {
    button.addEventListener('click', async () => {
      button.disabled = true; // 끝나기 전에 두 번 누르지 않게 한다
      message.textContent = '';
      try {
        await action();
      } finally {
        button.disabled = false;
      }
    });
  };
  bind(signInButton, onSignIn);
  bind(signOutButton, onSignOut);

  // 버튼에는 아이콘만 있어 이름을 따로 붙인다. 마우스를 올려도 같은 말이 보인다
  const describe = () => {
    const text = openButton.dataset.state === 'signed-in' ? '내 계정, 로그인됨' : '로그인';
    openButton.setAttribute('aria-label', text);
    openButton.title = text;
  };

  return {
    show(state: AccountState) {
      openButton.hidden = state === 'hidden';
      openButton.dataset.state = state;
      title.textContent = state === 'signed-in' ? '내 계정' : '로그인';
      describe();
      reveal(); // 버튼이 나타나기 전에 온 알림
      signedOut.hidden = state !== 'signed-out';
      signedIn.hidden = state !== 'signed-in';
    },
    notify(text: string) {
      message.textContent = text;
      reveal();
    },
    // '나중에'를 누르거나 Esc로 닫으면 null
    askKeep(): Promise<Keep | null> {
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
