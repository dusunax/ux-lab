import { describe, expect, test } from 'vitest';
import type { ConstellationRecord } from './constellations';
import { decideSync, type Snapshot } from './syncDecision';

const star = (name: string, anchor: string, members: string[], id = name): ConstellationRecord =>
  ({ id, kind: 'constellation', name, anchor, members, createdAt: '2026-01-01' });
const snap = (text: string, ...constellations: ConstellationRecord[]): Snapshot => ({ title: '2026', text, starTypes: [], constellations });
const EMPTY = snap('');

describe('decideSync', () => {
  test.each([snap('여행'), EMPTY])('계정에 이야기가 없으면 브라우저의 글로 첫 이야기를 만든다', (local) => {
    expect(decideSync({ remote: null, local, owner: 'unknown', unsynced: true, changed: false })).toBe('add');
  });
  test('제목만 바꾸고 못 올렸어도 올린다', () => {
    const local = { ...snap('여행'), title: '여름' };
    expect(decideSync({ remote: snap('여행'), local, owner: 'same', unsynced: true, changed: false })).toBe('push');
  });
  test('제목만 다르면 못 올린 표시가 없어도 올리고, 다른 기기에서 바꿨으면 불러온다', () => {
    const local = { ...snap('여행'), title: '여름' };
    expect(decideSync({ remote: snap('여행'), local, owner: 'same', unsynced: false, changed: false })).toBe('push');
    expect(decideSync({ remote: snap('여행'), local, owner: 'same', unsynced: false, changed: true })).toBe('pull');
  });
  test('처음 로그인한 브라우저의 글이 계정과 같으면 제목이 달라도 다시 추가하지 않는다', () => {
    const remote = { ...snap('여행'), title: '여름' };
    expect(decideSync({ remote, local: snap('여행'), owner: 'unknown', unsynced: true, changed: false })).toBe('none');
  });
  test('쓰던 이야기가 다른 곳에서 삭제됐으면 남은 이야기를 연다', () => {
    expect(decideSync({ remote: snap('다른 이야기'), local: snap('지운 이야기'), owner: 'same', unsynced: false, changed: true, deleted: true })).toBe('pull');
  });
  test('삭제된 이야기에 못 올린 글이 있으면 추가할지 묻는다', () => {
    expect(decideSync({ remote: snap('다른 이야기'), local: snap('지운 이야기에 더 쓴 글'), owner: 'same', unsynced: true, changed: true, deleted: true })).toBe('ask-add');
    expect(decideSync({ remote: EMPTY, local: snap('지운 이야기에 더 쓴 글'), owner: 'same', unsynced: true, changed: true, deleted: true })).toBe('ask-add');
    expect(decideSync({ remote: snap('다른 이야기'), local: EMPTY, owner: 'same', unsynced: true, changed: true, deleted: true })).toBe('pull');
  });
  test('직접 고른 별 종류만 달라도 다른 값으로 본다', () => {
    const local: Snapshot = { ...snap('민지'), starTypes: [['민지', 'person']] };
    expect(decideSync({ remote: snap('민지'), local, owner: 'same', unsynced: true, changed: false })).toBe('push');
    expect(decideSync({ remote: local, local, owner: 'same', unsynced: true, changed: true })).toBe('none');
  });
  test('구성원 순서만 다르면 같은 값으로 본다', () => {
    const remote = snap('여행', star('여행자리', '여행', ['동생', '여행'], 'r'));
    const local = snap('여행', star('여행자리', '여행', ['여행', '동생'], 'l'));
    expect(decideSync({ remote, local, owner: 'unknown', unsynced: true, changed: false })).toBe('none');
  });
  test('새 브라우저가 비어 있으면 계정의 글을 불러온다', () => {
    expect(decideSync({ remote: snap('여행'), local: EMPTY, owner: 'unknown', unsynced: true, changed: false })).toBe('pull');
  });
  test('같은 계정이고 못 올린 변경이 없으면 불러온다', () => {
    expect(decideSync({ remote: snap('새 글'), local: snap('옛 글'), owner: 'same', unsynced: false, changed: false })).toBe('pull');
  });
  test('같은 계정의 못 올린 변경은 올린다', () => {
    expect(decideSync({ remote: snap('옛 글'), local: snap('새 글'), owner: 'same', unsynced: true, changed: false })).toBe('push');
  });
  test('같은 계정에서 모두 지운 것도 올린다', () => {
    expect(decideSync({ remote: snap('옛 글'), local: EMPTY, owner: 'same', unsynced: true, changed: false })).toBe('push');
  });
  test.each([true, false])('처음 로그인한 브라우저의 글이 계정과 다르면 새 이야기로 추가한다(못 올린 변경 %s)', (unsynced) => {
    expect(decideSync({ remote: snap('계정'), local: snap('브라우저'), owner: 'unknown', unsynced, changed: false })).toBe('add');
  });
  test.each([true, false])('글은 같고 별자리만 달라도 새 이야기로 추가한다(못 올린 변경 %s)', (unsynced) => {
    const local = snap('여행', star('여행자리', '여행', ['여행']));
    expect(decideSync({ remote: snap('여행'), local, owner: 'unknown', unsynced, changed: false })).toBe('add');
  });
  // 계정에서 모두 지우면 이야기는 빈 글로 남는다
  test('계정의 이야기가 빈 글이면 비어 있는 계정으로 본다', () => {
    expect(decideSync({ remote: EMPTY, local: snap('여행'), owner: 'unknown', unsynced: false, changed: false })).toBe('push');
  });
  test('같은 계정을 다른 기기에서 모두 지웠으면 빈 글을 불러온다', () => {
    expect(decideSync({ remote: EMPTY, local: snap('옛 글'), owner: 'same', unsynced: false, changed: false })).toBe('pull');
  });
  // 세션이 풀린 채 남은 앞 사람의 글이 새 계정으로 넘어가지 않게 한다
  test.each([null, EMPTY])('다른 계정에서 쓰던 글은 계정이 비어 있어도 묻는다', (remote) => {
    expect(decideSync({ remote, local: snap('앞 사람의 글'), owner: 'other', unsynced: true, changed: false })).toBe('ask-add');
  });
  test('못 올린 변경이 있는데 그사이 다른 기기에서 계정의 글이 바뀌었으면 묻는다', () => {
    expect(decideSync({ remote: snap('다른 기기의 글'), local: snap('처음!!'), owner: 'same', unsynced: true, changed: true })).toBe('ask');
  });
  test('다른 기기에서 같은 글로 바꿨으면 묻지 않는다', () => {
    expect(decideSync({ remote: snap('여행'), local: snap('여행'), owner: 'same', unsynced: true, changed: true })).toBe('none');
  });
  test('못 올린 변경이 없으면 다른 기기에서 바뀐 글을 불러온다', () => {
    expect(decideSync({ remote: snap('다른 기기의 글'), local: snap('처음'), owner: 'same', unsynced: false, changed: true })).toBe('pull');
  });
});
