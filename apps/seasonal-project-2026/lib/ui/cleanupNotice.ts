// 지운 별자리 알림. 별자리 목록 버튼 바로 위에 뜨고, 닫을 때까지 남는다.
// 다른 탭이나 기기에서 쓰는 중에 지워졌을 수도 있어, 닫기 전에는 되돌릴 수 있다.
import { $, create } from '../dom';

const MAX_NAMES = 3;

export function cleanupMessage(names: readonly string[]): string {
  const rest = names.length - MAX_NAMES;
  return `지운 별자리: ${names.slice(0, MAX_NAMES).join(', ')}${rest > 0 ? ` 외 ${rest}개` : ''}`;
}

export function showCleanupNotice(names: readonly string[], onUndo: () => void) {
  const holder = $('#cleanup-notice');
  const button = (text: string, onClick: () => void, className = '') => {
    const element = create('button', { text, className });
    element.type = 'button';
    element.addEventListener('click', onClick);
    return element;
  };
  const closeButton = button('확인', () => {
    holder.replaceChildren();
    $('#clist-btn').focus(); // 누른 버튼이 사라지므로 옆의 목록 버튼으로 옮긴다
  });
  const undoButton = button('되돌리기', () => {
    onUndo();
    message.textContent = '별자리를 되돌렸어요. 다음에 열 때도 가운데 별이 없으면 다시 지워요.';
    namesLine.remove();
    undoButton.remove();
    closeButton.focus();
  }, 'ghost');
  const message = create('p', { text: '가운데 별이 글에서 사라진 별자리를 지웠어요.' });
  const namesLine = create('p', { className: 'cleanup-names', text: cleanupMessage(names) });
  holder.replaceChildren(create('div', { className: 'cleanup-notice' }, [
    message,
    namesLine,
    create('div', { className: 'cleanup-actions' }, [closeButton, undoButton]),
  ]));
}
