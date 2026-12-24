// 지운 별자리 알림. 별자리 목록 버튼 바로 위에 뜨고, 닫을 때까지 남는다.
import { $, create } from '../dom';

const MAX_NAMES = 3;

export function cleanupMessage(names: readonly string[]): string {
  const rest = names.length - MAX_NAMES;
  return `지운 별자리: ${names.slice(0, MAX_NAMES).join(', ')}${rest > 0 ? ` 외 ${rest}개` : ''}`;
}

export function showCleanupNotice(names: readonly string[]) {
  const holder = $('#cleanup-notice');
  const closeButton = create('button', { text: '확인' });
  closeButton.type = 'button';
  closeButton.addEventListener('click', () => {
    holder.replaceChildren();
    $('#clist-btn').focus(); // 누른 버튼이 사라지므로 옆의 목록 버튼으로 옮긴다
  });
  holder.replaceChildren(create('div', { className: 'cleanup-notice' }, [
    create('p', { text: '가운데 별이 글에서 사라진 별자리를 지웠어요.' }),
    create('p', { className: 'cleanup-names', text: cleanupMessage(names) }),
    closeButton,
  ]));
}
