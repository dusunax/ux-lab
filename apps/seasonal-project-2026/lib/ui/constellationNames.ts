// 별자리 이름 짓기: 고른 별과 선으로 이어진 별들을 한 별자리로 보고 이름을 붙인다.
// 구성원은 이름 지을 때의 모습으로 고정해 저장한다(lib/model/constellations.ts). 가운데 별 하나에 별자리 하나다.
import type { GraphNode } from '../analysis/types';
import { $ } from '../dom';
import {
  type ConstellationRecord,
  fillMembers,
  newId,
  readConstellations,
  removeAbsent,
  restoreRemoved,
  writeConstellations,
} from '../model/constellations';

export const NAME_MAX = 20;
const SUFFIX = '자리';

// 추천 이름: 가운데 별 이름에 '자리'를 붙인다. 이미 '자리'로 끝나면 그대로 쓴다
export function suggestName(label: string): string {
  return label.endsWith(SUFFIX) ? label : `${label}${SUFFIX}`;
}

interface NamesOptions {
  // 가운데 별과 선으로 이어진 별들. 그 별이 지금 하늘에 없으면 null
  membersOf: (anchor: string) => string[] | null;
  onChange: (records: readonly ConstellationRecord[]) => void;
}

export function initConstellationNames({ membersOf, onChange }: NamesOptions) {
  const { records, migrated, writable } = readConstellations();
  const show = $('#cname-show');
  const text = $('#cname-text');
  const editButton = $<HTMLButtonElement>('#cname-edit');
  const form = $<HTMLFormElement>('#cname-form');
  const input = $<HTMLInputElement>('#cname-input');
  let current: GraphNode | null = null;

  input.maxLength = NAME_MAX;

  const byAnchor = (anchor: string) => records.find((r) => r.anchor === anchor);

  function save() {
    if (writable) writeConstellations(records);
    onChange(records);
  }

  function render() {
    if (!current) return;
    const name = byAnchor(current.id)?.name;
    form.hidden = true;
    show.hidden = false;
    show.classList.toggle('named', Boolean(name));
    text.textContent = name ?? '';
    editButton.textContent = name ? '이름 고치기' : '별자리 이름 짓기';
  }

  function startEditing() {
    if (!current) return;
    input.value = byAnchor(current.id)?.name ?? suggestName(current.label);
    show.hidden = true;
    form.hidden = false;
    input.focus();
    input.select();
  }

  function removeAt(index: number) {
    if (index >= 0) records.splice(index, 1);
  }

  editButton.addEventListener('click', startEditing);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!current) return;
    const name = input.value.trim().slice(0, NAME_MAX);
    const existing = byAnchor(current.id);
    if (!name) {
      // 비워서 지으면 별자리를 지운다
      removeAt(records.indexOf(existing!));
    } else if (existing) {
      existing.name = name; // 이름만 고치고 구성원은 그대로 둔다
    } else {
      records.push({
        id: newId(),
        kind: 'constellation',
        name,
        anchor: current.id,
        members: membersOf(current.id) ?? [current.id],
        createdAt: new Date().toISOString(),
      });
    }
    save();
    render();
    editButton.focus();
  });
  input.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    // 고치기만 취소하고 별 선택은 그대로 둔다
    event.stopPropagation();
    render();
    editButton.focus();
  });
  $('#cname-cancel').addEventListener('click', () => {
    render();
    editButton.focus();
  });

  if (migrated && writable) writeConstellations(records);
  onChange(records);

  return {
    // 고른 별이 바뀔 때마다 그 별자리의 이름 칸을 보여 준다
    showFor(node: GraphNode | null) {
      const changed = node?.id !== current?.id;
      current = node;
      if (changed) render();
    },
    // 그래프가 바뀌면 옛 저장값의 비어 있는 구성원을 채운다
    graphChanged() {
      if (fillMembers(records, membersOf)) save();
    },
    // 다른 저장소(Neo4j)의 값으로 통째로 바꾼다
    replaceAll(next: readonly ConstellationRecord[]) {
      records.splice(0, records.length, ...next.map((r) => ({ ...r, kind: 'constellation' as const })));
      save();
      render();
    },
    // 가운데 별이 하늘에 없는 별자리를 지우고, 지운 별자리를 돌려준다
    removeAbsent(present: ReadonlySet<string>): ConstellationRecord[] {
      const removed = removeAbsent(records, present);
      if (removed.length) save();
      return removed;
    },
    restore(removed: readonly ConstellationRecord[]) {
      restoreRemoved(records, removed);
      save();
      render();
    },
    remove(id: string) {
      const record = records.find((r) => r.id === id);
      removeAt(records.indexOf(record!));
      save();
      if (record && current?.id === record.anchor) render();
    },
  };
}
