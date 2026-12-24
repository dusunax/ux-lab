// 되돌릴 수 없는 동작 앞의 확인 팝업. 예시 보기, 모두 지우기, 계정 삭제가 같은 팝업을 문구만 바꿔 쓴다.
import { $ } from '../dom';

export interface ConfirmCopy {
  title: string;
  lines: string[];
  ok: string;
}

export function createConfirm() {
  const dialog = $<HTMLDialogElement>('#confirm-dialog');
  let onConfirm: (() => void) | null = null;
  let returnFocus: HTMLElement | null = null;

  dialog.addEventListener('close', () => {
    const action = onConfirm;
    onConfirm = null;
    if (dialog.returnValue === 'ok') action?.();
    else returnFocus?.focus();
  });
  // 팝업 바깥(배경)을 누르면 취소
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close('cancel');
  });

  return function confirmThen({ title, lines, ok }: ConfirmCopy, trigger: HTMLElement, action: () => void) {
    $('#confirm-title').textContent = title;
    $('#confirm-message').replaceChildren(...lines.flatMap((line, i) => (i ? [document.createElement('br'), line] : [line])));
    $('#confirm-ok').textContent = ok;
    onConfirm = action;
    returnFocus = trigger;
    dialog.returnValue = '';
    dialog.showModal();
  };
}
