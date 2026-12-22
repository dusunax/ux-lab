// 별자리 목록: 이름 지은 별자리를 모아 보여 준다. 누르면 그 별자리를 고르고, 지우기로 별자리를 지운다.
// 가운데 별이 지금 글에 없으면 흐리게 두고 고를 수 없게 한다(그 말을 다시 쓰면 돌아온다).
import type { Graph } from '../analysis/types';
import { $, create } from '../dom';
import type { ConstellationRecord } from '../model/constellations';
import { catalogId } from '../sky/catalog';

interface ListOptions {
  getGraph: () => Graph;
  onPick: (anchor: string) => void;
  onRemove: (id: string) => void;
}

export interface ConstellationList {
  setConstellations(records: readonly ConstellationRecord[]): void;
  refresh(): void;
  close(): void;
  readonly isOpen: boolean;
}

export function initConstellationList({ getGraph, onPick, onRemove }: ListOptions): ConstellationList {
  const panel = $('#clist');
  const button = $('#clist-btn');
  const items = $('#clist-items');
  const empty = $('#clist-empty');
  let records: readonly ConstellationRecord[] = [];

  function render() {
    if (panel.hidden) return;
    const graph = getGraph();
    const present = new Set(graph.nodes.map((n) => n.id));
    // 하늘에 있는 별자리를 먼저, 그 안에서는 이름 순
    const entries = [...records].sort((a, b) =>
      Number(present.has(b.anchor)) - Number(present.has(a.anchor)) || a.name.localeCompare(b.name, 'ko'));
    items.replaceChildren(...entries.map(({ id, name, anchor, members }) => {
      const here = present.has(anchor);
      const type = graph.nodes.find((n) => n.id === anchor)?.type ?? 'topic';
      // 고정 구성원 중 지금 하늘에 있는 별 수. 빠진 별이 있으면 함께 적는다
      const lit = members.filter((m) => present.has(m)).length;
      const count = members.length && lit < members.length ? `별 ${lit}/${members.length}개` : `별 ${members.length || 1}개`;
      const pickButton = create('button', { className: 'clist-pick' }, [
        create('strong', { text: name }),
        create('span', { className: 'clist-meta', text: here ? `${anchor} · ${catalogId(anchor)} · ${count}` : `${anchor} · 지금 하늘에 없음` }),
      ]);
      pickButton.type = 'button';
      pickButton.disabled = !here;
      pickButton.addEventListener('click', () => {
        onPick(anchor);
        close(); // 상세 패널과 겹치지 않게 닫는다
      });
      const removeButton = create('button', { className: 'clist-remove', text: '지우기' });
      removeButton.type = 'button';
      removeButton.setAttribute('aria-label', `${name} 이름 지우기`);
      removeButton.addEventListener('click', () => onRemove(id));
      return create('li', { className: `t-${type}${here ? '' : ' absent'}` }, [pickButton, removeButton]);
    }));
    empty.hidden = records.length > 0;
  }

  function setOpen(open: boolean) {
    panel.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
    render();
  }
  function close() {
    if (!panel.hidden) setOpen(false);
  }

  button.addEventListener('click', () => setOpen(panel.hidden));
  $('#clist-close').addEventListener('click', () => {
    close();
    button.focus();
  });

  return {
    setConstellations(next) {
      records = next;
      render();
    },
    refresh: render,
    close,
    get isOpen() {
      return !panel.hidden;
    },
  };
}
