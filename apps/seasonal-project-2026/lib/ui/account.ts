// 로그인·로그아웃 버튼과, 계정과 브라우저의 글이 다를 때 무엇을 남길지 묻는 창.
import { $ } from '../dom';

export type AccountState = 'hidden' | 'signed-out' | 'signed-in';
export type Keep = 'account' | 'browser';

interface AccountOptions {
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
}

export function initAccount({ onSignIn, onSignOut }: AccountOptions) {
  const box = $('#account');
  const signInButton = $<HTMLButtonElement>('#sign-in');
  const signOutButton = $<HTMLButtonElement>('#sign-out');
  const message = $('#account-message');
  const dialog = $<HTMLDialogElement>('#keep-dialog');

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

  return {
    show(state: AccountState) {
      box.hidden = state === 'hidden';
      signInButton.hidden = state !== 'signed-out';
      signOutButton.hidden = state !== 'signed-in';
    },
    notify(text: string) {
      message.textContent = text;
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
