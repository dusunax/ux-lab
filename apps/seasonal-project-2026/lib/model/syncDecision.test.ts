import { describe, expect, test } from 'vitest';
import type { ConstellationRecord } from './constellations';
import { decideSync, type Snapshot } from './syncDecision';

const star = (name: string, anchor: string, members: string[], id = name): ConstellationRecord =>
  ({ id, kind: 'constellation', name, anchor, members, createdAt: '2026-01-01' });
const snap = (text: string, ...constellations: ConstellationRecord[]): Snapshot => ({ text, constellations });
const EMPTY = snap('');

describe('decideSync', () => {
  test('계정이 비어 있으면 브라우저의 글을 올린다', () => {
    expect(decideSync({ remote: null, local: snap('여행'), owner: 'unknown', unsynced: true })).toBe('push');
  });
  test('양쪽 다 비어 있으면 아무것도 하지 않는다', () => {
    expect(decideSync({ remote: null, local: EMPTY, owner: 'unknown', unsynced: false })).toBe('none');
  });
  test('구성원 순서만 다르면 같은 값으로 본다', () => {
    const remote = snap('여행', star('여행자리', '여행', ['동생', '여행'], 'r'));
    const local = snap('여행', star('여행자리', '여행', ['여행', '동생'], 'l'));
    expect(decideSync({ remote, local, owner: 'unknown', unsynced: true })).toBe('none');
  });
  test('새 브라우저가 비어 있으면 계정의 글을 불러온다', () => {
    expect(decideSync({ remote: snap('여행'), local: EMPTY, owner: 'unknown', unsynced: true })).toBe('pull');
  });
  test('같은 계정이고 못 올린 변경이 없으면 불러온다', () => {
    expect(decideSync({ remote: snap('새 글'), local: snap('옛 글'), owner: 'same', unsynced: false })).toBe('pull');
  });
  test('같은 계정의 못 올린 변경은 올린다', () => {
    expect(decideSync({ remote: snap('옛 글'), local: snap('새 글'), owner: 'same', unsynced: true })).toBe('push');
  });
  test('같은 계정에서 모두 지운 것도 올린다', () => {
    expect(decideSync({ remote: snap('옛 글'), local: EMPTY, owner: 'same', unsynced: true })).toBe('push');
  });
  test.each([true, false])('다른 계정에서 온 글이 다르면 묻는다(못 올린 변경 %s)', (unsynced) => {
    expect(decideSync({ remote: snap('계정'), local: snap('브라우저'), owner: 'unknown', unsynced })).toBe('ask');
  });
  test.each([true, false])('글은 같고 별자리만 달라도 묻는다(못 올린 변경 %s)', (unsynced) => {
    const local = snap('여행', star('여행자리', '여행', ['여행']));
    expect(decideSync({ remote: snap('여행'), local, owner: 'unknown', unsynced })).toBe('ask');
  });
  // 계정에서 모두 지우면 일지는 빈 글로 남는다
  test('계정의 일지가 빈 글이면 비어 있는 계정으로 본다', () => {
    expect(decideSync({ remote: EMPTY, local: snap('여행'), owner: 'unknown', unsynced: false })).toBe('push');
  });
  test('같은 계정을 다른 기기에서 모두 지웠으면 빈 글을 불러온다', () => {
    expect(decideSync({ remote: EMPTY, local: snap('옛 글'), owner: 'same', unsynced: false })).toBe('pull');
  });
  // 세션이 풀린 채 남은 앞 사람의 글이 새 계정으로 넘어가지 않게 한다
  test.each([null, EMPTY])('다른 계정에서 쓰던 글은 계정이 비어 있어도 묻는다', (remote) => {
    expect(decideSync({ remote, local: snap('앞 사람의 글'), owner: 'other', unsynced: true })).toBe('ask');
  });
  // 불러오기가 끝나기 전에 쓰기 시작한 경우: base는 쓰기 전, 계정과 맞춰져 있던 값이다
  test('쓰기 시작한 뒤 확인한 계정의 글이 그대로면 올린다', () => {
    expect(decideSync({ remote: snap('처음'), local: snap('처음!!'), owner: 'same', unsynced: true, base: snap('처음') })).toBe('push');
  });
  test('그사이 다른 기기에서 계정의 글이 바뀌었으면 묻는다', () => {
    expect(decideSync({ remote: snap('다른 기기의 글'), local: snap('처음!!'), owner: 'same', unsynced: true, base: snap('처음') })).toBe('ask');
  });
});
