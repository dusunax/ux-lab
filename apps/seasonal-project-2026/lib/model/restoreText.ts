// 별자리를 되돌릴 때 사라진 글도 함께 되살린다. 그 뒤에 쓴 글은 지우지 않는다.
import { splitSentences } from '../analysis/graph';

// 별자리를 지우게 만든 고침 하나
export interface TextEdit {
  before: string;
  after: string;
  count: number; // 이 고침으로 지운 별자리 수
}

interface Restored {
  text: string;
  marks: [from: number, to: number][]; // 되살린 부분
}

// 앞뒤의 같은 부분을 뺀, 바뀐 자리
function changed(from: string, to: string) {
  const limit = Math.min(from.length, to.length);
  let start = 0;
  while (start < limit && from[start] === to[start]) start += 1;
  let tail = 0;
  while (tail < limit - start && from[from.length - 1 - tail] === to[to.length - 1 - tail]) tail += 1;
  return { start, fromEnd: from.length - tail, toEnd: to.length - tail };
}

// from~to를 넣을 글로 바꾸고, 넣은 자리를 표시한다. 앞서 표시한 자리는 길이가 바뀐 만큼 민다
function put({ text, marks }: Restored, from: number, to: number, added: string): Restored {
  const shift = added.length - (to - from);
  const lead = added.length - added.trimStart().length;
  const moved = marks.map(([a, b]): [number, number] => (a >= to ? [a + shift, b + shift] : [a, b]));
  const mark: [number, number] = [from + lead, from + added.trimEnd().length];
  return { text: text.slice(0, from) + added + text.slice(to), marks: [...moved, mark].sort((a, b) => a[0] - b[0]) };
}

const isGap = (char: string | undefined) => char === undefined || /\s/.test(char);

// 고친 자리를 고치기 전으로 돌린다. 새로 쓴 글이 있으면 지우지 않도록 null
function revert(state: Restored, { before, after }: TextEdit, all: boolean): Restored | null {
  const cut = changed(before, after);
  const removed = before.slice(cut.start, cut.fromEnd);
  if (after.slice(cut.start, cut.toEnd).trim()) return null;
  if (!all && splitSentences(removed).length > 1) return null;
  const later = changed(after, state.text);
  let shift = 0;
  if (later.start < cut.toEnd) {
    if (later.fromEnd > cut.start) return null;
    shift = state.text.length - after.length;
  }
  const from = cut.start + shift;
  const to = cut.toEnd + shift;
  // 그사이 바로 옆에 쓴 글과 붙지 않게 띄운다
  const lead = isGap(before[cut.start - 1]) && !isGap(state.text[from - 1]) ? ' ' : '';
  const trail = isGap(before[cut.fromEnd]) && !isGap(removed.at(-1)) && !isGap(state.text[to]) ? ' ' : '';
  return put(state, from, to, lead + removed + trail);
}

// 문장의 자리. 다른 문장 안에 든 같은 말을 집지 않게 앞에서부터 문장 차례대로 찾는다
function find(text: string, sentence: string): number {
  let at = 0;
  for (const s of splitSentences(text)) {
    at = text.indexOf(s, at);
    if (s === sentence) return at;
    at += s.length;
  }
  return -1;
}

// 문장 하나를 원래 앞뒤에 있던 문장 옆에 넣는다
function insert(state: Restored, before: string, sentence: string): Restored {
  const now = new Set(splitSentences(state.text));
  if (now.has(sentence)) return state;
  const all = splitSentences(before);
  const index = all.indexOf(sentence);
  const at = find(before, sentence);
  const gap = (space: string | undefined) => (space?.includes('\n') ? '\n' : ' ');
  const previous = all.slice(0, index).reverse().find((s) => now.has(s));
  if (previous) {
    const end = find(state.text, previous) + previous.length;
    return put(state, end, end, gap(before.slice(0, at).match(/\s+$/)?.[0]) + sentence);
  }
  const next = all.slice(index + 1).find((s) => now.has(s));
  if (next) {
    const start = find(state.text, next);
    return put(state, start, start, sentence + gap(before.slice(at + sentence.length).match(/^\s+/)?.[0]));
  }
  const end = state.text.length;
  return put(state, end, end, (state.text.trim() ? '\n' : '') + sentence);
}

export function restoreText(current: string, items: readonly { edit: TextEdit; sentences: readonly string[] }[]): Restored {
  let state: Restored = { text: current, marks: [] };
  // 나중에 고친 것부터 거꾸로 돌린다
  for (const edit of [...new Set(items.map((item) => item.edit))].reverse()) {
    const own = items.filter((item) => item.edit === edit);
    const sentences = [...new Set(own.flatMap((item) => item.sentences))];
    state = revert(state, edit, own.length === edit.count)
      ?? splitSentences(edit.before).filter((s) => sentences.includes(s)).reduce((next, s) => insert(next, edit.before, s), state);
  }
  return state;
}

// 글을 통째로 바꾸기 전으로 돌린다. 그 뒤에 쓴 글이 있으면 뒤에 남긴다
export function textBefore(before: string, after: string, current: string): string {
  return current.trim() && current !== after ? `${before}\n${current}` : before;
}
