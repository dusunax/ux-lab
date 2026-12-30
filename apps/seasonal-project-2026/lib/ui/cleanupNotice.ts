// 지운 별자리 알림. 별자리 목록 버튼 바로 위에 뜨고, 닫을 때까지 남는다. 모바일에서 서랍이 밤하늘을 가리면 입력창 아래에 뜬다.
// 한 줄에 별자리 하나씩 두고 줄마다 되돌릴 수 있다. 떠 있는 동안 더 지워지면 줄을 더한다.
// 글을 통째로 바꿨을 때도 같은 자리에서 되돌린다. 그 뒤에 별자리가 더 지워지면 줄을 아래에 더한다.
import { $, create } from '../dom';
import type { ConstellationRecord } from '../model/constellations';
import type { TextEdit } from '../model/restoreText';

// 지운 별자리와, 함께 사라진 글
export interface Removed {
  record: ConstellationRecord;
  sentences: string[]; // 중심별이 나온 문장
  edit: TextEdit;
}

const STAR = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1Q8.8 7.2 15 8 8.8 8.8 8 15 7.2 8.8 1 8 7.2 7.2 8 1z" /></svg>';

const CLOSE = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" /></svg>';

export function cleanupMessage(count: number): string {
  return `중심별이 사라진 별자리${count > 1 ? ` ${count}개` : ''}를 지웠어요.`;
}

export function initCleanupNotice(onUndo: (removed: Removed[]) => void) {
  let inPaper = false;
  const holder = () => $(inPaper ? '#cleanup-notice-paper' : '#cleanup-notice');
  // 누른 버튼이 사라진 뒤 포커스를 옮길 곳. 서랍이 열려 있으면 목록 버튼은 가려져 있다.
  // 입력창에 바로 주면 휴대폰 키보드가 올라와 되돌린 글을 가리므로, 입력창을 감싼 칸에 준다
  const nearby = () => $(inPaper ? '.journal' : '#clist-btn');
  const rows = new Map<string, { item: Removed; row: HTMLLIElement }>();
  const button = (text: string, onClick: () => void, className = '') => {
    const element = create('button', { text, className });
    element.type = 'button';
    element.addEventListener('click', onClick);
    return element;
  };

  let offered: { text: string; onUndo: () => string | null } | null = null;
  const undoOffer = button('되돌리기', () => {
    if (!offered) return;
    const problem = offered.onUndo();
    offered = problem ? { ...offered, text: problem } : null;
    render();
    if (!problem) nearby().focus({ preventScroll: true });
  }, 'cleanup-undo');

  const message = create('p');
  const listMessage = create('p');
  const list = create('ul', { className: 'cleanup-list' });
  const undoAll = button('모두 되돌리기', () => undo([...rows.keys()]), 'cleanup-undo cleanup-undo-all');
  const closeButton = button('', () => {
    clear();
    nearby().focus();
  }, 'cleanup-close');
  closeButton.innerHTML = CLOSE;
  closeButton.setAttribute('aria-label', '알림 닫기');
  const box = create('div', { className: 'cleanup-notice' }, [
    create('div', { className: 'cleanup-head' }, [message, undoOffer, closeButton]),
    listMessage,
    list,
    undoAll,
  ]);

  function render() {
    if (!rows.size && !offered) return box.remove();
    message.textContent = offered?.text ?? cleanupMessage(rows.size);
    listMessage.textContent = offered && rows.size ? cleanupMessage(rows.size) : '';
    undoOffer.hidden = !offered;
    undoAll.hidden = rows.size < 2;
    if (!box.isConnected) holder().append(box);
  }

  function take(ids: string[]): Removed[] {
    const taken = ids.map((id) => rows.get(id)!);
    taken.forEach(({ item, row }) => {
      row.remove();
      rows.delete(item.record.id);
    });
    render();
    return taken.map(({ item }) => item);
  }

  function undo(ids: string[]) {
    const index = [...rows.keys()].indexOf(ids[0]);
    onUndo(take(ids));
    // 누른 버튼이 사라지므로 같은 자리의 다음 줄, 없으면 위 줄, 다 되돌렸으면 가까운 곳으로 옮긴다
    const rest = list.querySelectorAll('button');
    (rest[Math.min(index, rest.length - 1)] ?? nearby()).focus({ preventScroll: true });
  }

  function clear() {
    offered = null;
    take([...rows.keys()]);
  }

  return {
    // 되돌리지 못하면 onUndo가 이유를 돌려준다
    offer(text: string, onUndo: () => string | null) {
      clear();
      offered = { text, onUndo };
      render();
    },
    add(removed: readonly Removed[]) {
      removed.forEach((item) => {
        const { record } = item;
        const star = create('span', { className: 'cleanup-star' });
        star.innerHTML = STAR;
        const undoButton = button('되돌리기', () => undo([record.id]), 'cleanup-undo');
        undoButton.setAttribute('aria-label', `${record.name} 되돌리기`);
        const row = create('li', {}, [
          create('strong', { text: record.name }), star, create('span', { className: 'cleanup-anchor', text: record.anchor }), undoButton,
        ]);
        rows.set(record.id, { item, row });
        list.append(row);
      });
      render();
    },
    // 중심별이 다시 뜬 줄을 빼고, 뺀 별자리를 돌려준다
    takeBack(present: ReadonlySet<string>): ConstellationRecord[] {
      return take([...rows.keys()].filter((id) => present.has(rows.get(id)!.item.record.anchor))).map(({ record }) => record);
    },
    clear,
    place(paper: boolean) {
      inPaper = paper;
      if (box.isConnected) holder().append(box);
    },
  };
}
