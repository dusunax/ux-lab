import { describe, expect, it } from 'vitest';
import { restoreText, textBefore, type TextEdit } from './restoreText';

const edit = (before: string, after: string, count = 1): TextEdit => ({ before, after, count });
// 되돌린 글과, 배경색을 줄 부분의 글자
const run = (current: string, items: { edit: TextEdit; sentences: string[] }[]) => {
  const { text, marks } = restoreText(current, items);
  return [text, ...marks.map(([from, to]) => text.slice(from, to))];
};

describe('restoreText', () => {
  it('지운 말만 되살린다', () => {
    const e = edit('여행을 갔다. 바다를 봤다. 산에 갔다.', '여행을 갔다. 를 봤다. 산에 갔다.');
    expect(run(e.after, [{ edit: e, sentences: ['바다를 봤다.'] }])).toEqual([e.before, '바다']);
  });

  it('지운 문장을 제자리에 되살린다', () => {
    const e = edit('여행을 갔다. 바다를 봤다. 산에 갔다.', '여행을 갔다. 산에 갔다.');
    expect(run(e.after, [{ edit: e, sentences: ['바다를 봤다.'] }])).toEqual([e.before, '바다를 봤다.']);
  });

  it('다른 말로 바꿨으면 바꾼 글을 남기고 문장을 되살린다', () => {
    const e = edit('바다를 봤다.', '하늘을 봤다.');
    expect(run(e.after, [{ edit: e, sentences: ['바다를 봤다.'] }])).toEqual(['하늘을 봤다.\n바다를 봤다.', '바다를 봤다.']);
  });

  it('지우면서 마침표 없이 이어 쓴 글도 남긴다', () => {
    const e = edit('여행을 갔다. 바다를 봤다.', '여행을 갔다. 친구와 이야기를 나누었다');
    expect(run(e.after, [{ edit: e, sentences: ['바다를 봤다.'] }])[0]).toBe('여행을 갔다. 바다를 봤다. 친구와 이야기를 나누었다');
  });

  it('다른 문장 안에 같은 말이 있어도 문장을 쪼개지 않는다', () => {
    const e = edit('바다 여행을 갔다\n바다\n산에 갔다\n집에 왔다', '바다 여행을 갔다\n바다', 2);
    expect(run(e.after, [{ edit: e, sentences: ['산에 갔다'] }])[0]).toBe('바다 여행을 갔다\n바다\n산에 갔다');
  });

  it('지운 뒤에 앞뒤로 쓴 글은 남긴다', () => {
    const e = edit('여행을 갔다. 바다를 봤다.', '여행을 갔다. ');
    expect(run('먼 여행을 갔다. ', [{ edit: e, sentences: ['바다를 봤다.'] }])[0]).toBe('먼 여행을 갔다. 바다를 봤다.');
    // 앞뒤를 모두 고쳤으면 새로 쓴 글 뒤에 붙인다
    expect(run('먼 여행을 갔다. 산에 갔다.', [{ edit: e, sentences: ['바다를 봤다.'] }])[0]).toBe('먼 여행을 갔다. 산에 갔다. 바다를 봤다.');
    expect(run('여행을 갔다. 산에 갔다.', [{ edit: e, sentences: ['바다를 봤다.'] }])).toEqual(['여행을 갔다. 바다를 봤다. 산에 갔다.', '바다를 봤다.']);
  });

  it('지우면서 이어 쓴 문장은 남긴다', () => {
    const e = edit('여행을 갔다. 바다를 봤다.', '여행을 갔다. 산에 갔다. 친구를 만났다.');
    expect(run(e.after, [{ edit: e, sentences: ['바다를 봤다.'] }])[0]).toBe('여행을 갔다. 바다를 봤다. 산에 갔다. 친구를 만났다.');
  });

  it('여러 문장 중 하나만 되돌리면 그 문장만 되살린다', () => {
    const e = edit('여행을 갔다.\n바다를 봤다.\n산에 갔다.\n집에 왔다.', '집에 왔다.', 3);
    const sea = { edit: e, sentences: ['바다를 봤다.'] };
    expect(run(e.after, [sea])).toEqual(['바다를 봤다.\n집에 왔다.', '바다를 봤다.']);
    expect(run('바다를 봤다.\n집에 왔다.', [{ edit: e, sentences: ['산에 갔다.'] }])[0]).toBe('바다를 봤다.\n산에 갔다.\n집에 왔다.');
  });

  it('모두 되돌리면 지우기 전 글이 된다', () => {
    const e = edit('여행을 갔다. 바다를 봤다.', '', 2);
    expect(run('', [{ edit: e, sentences: ['여행을 갔다.'] }, { edit: e, sentences: ['바다를 봤다.'] }])).toEqual([e.before, e.before]);
  });

  it('따로 지운 글도 모두 되살리고 표시가 밀리지 않는다', () => {
    const first = edit('여행을 갔다. 바다를 봤다. 산에 갔다.', '여행을 갔다. 산에 갔다.');
    const second = edit('여행을 갔다. 산에 갔다.', '산에 갔다.');
    expect(run('산에 갔다.', [{ edit: first, sentences: ['바다를 봤다.'] }, { edit: second, sentences: ['여행을 갔다.'] }]))
      .toEqual([first.before, '여행을 갔다.', '바다를 봤다.']);
  });
});

describe('textBefore', () => {
  it('바꾼 뒤 손대지 않았으면 앞의 글로 돌린다', () => {
    expect(textBefore('바다에 갔다.', '', '')).toBe('바다에 갔다.');
    expect(textBefore('바다에 갔다.', '예시 글이다.', '예시 글이다.')).toBe('바다에 갔다.');
  });

  it('바꾼 뒤에 쓴 글은 지우지 않고 뒤에 남긴다', () => {
    expect(textBefore('바다에 갔다.', '', '산에 갔다.')).toBe('바다에 갔다.\n산에 갔다.');
  });
});
