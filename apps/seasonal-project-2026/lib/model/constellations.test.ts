import { describe, expect, it } from 'vitest';
import { cleanupMessage } from '../ui/cleanupNotice';
import { type ConstellationRecord, removeAbsent, restoreRemoved } from './constellations';

const record = (anchor: string, members = [anchor]): ConstellationRecord => ({
  id: anchor, kind: 'constellation', name: `${anchor}자리`, anchor, members, createdAt: '',
});

describe('removeAbsent', () => {
  it('가운데 별이 하늘에 없는 별자리만 지운다', () => {
    const records = [record('여행'), record('바다'), record('친구')];
    expect(removeAbsent(records, new Set(['여행', '친구'])).map((r) => r.name)).toEqual(['바다자리']);
    expect(records.map((r) => r.anchor)).toEqual(['여행', '친구']);
  });

  it('다른 구성원이 사라져도 가운데 별이 있으면 구성원까지 그대로 둔다', () => {
    const records = [record('여행', ['여행', '바다'])];
    expect(removeAbsent(records, new Set(['여행']))).toEqual([]);
    expect(records).toEqual([record('여행', ['여행', '바다'])]);
  });

  it('구성원이 남아 있어도 가운데 별이 없으면 지운다', () => {
    const records = [record('여행', ['여행', '바다'])];
    expect(removeAbsent(records, new Set(['바다']))).toHaveLength(1);
    expect(records).toEqual([]);
  });
});

describe('restoreRemoved', () => {
  it('지운 별자리를 구성원까지 그대로 되살린다', () => {
    const records = [record('여행'), record('바다', ['바다', '친구'])];
    const removed = removeAbsent(records, new Set(['여행']));
    restoreRemoved(records, removed);
    expect(records).toEqual([record('여행'), record('바다', ['바다', '친구'])]);
  });

  it('그사이 같은 별에 새로 지은 별자리가 있으면 새것을 남긴다', () => {
    const renamed = { ...record('바다'), id: '새것', name: '여름바다' };
    const records = [renamed];
    restoreRemoved(records, [record('바다'), record('친구')]);
    expect(records).toEqual([renamed, record('친구')]);
  });
});

describe('cleanupMessage', () => {
  it('세 개까지는 이름을 모두 적는다', () => {
    expect(cleanupMessage(['여행자리', '바다자리', '친구자리'])).toBe('지운 별자리: 여행자리, 바다자리, 친구자리');
  });

  it('네 개부터는 나머지를 개수로 적는다', () => {
    expect(cleanupMessage(['가', '나', '다', '라', '마'])).toBe('지운 별자리: 가, 나, 다 외 2개');
  });
});
