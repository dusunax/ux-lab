import { expect, test } from 'vitest';
import { buildGraph } from '../analysis/graph';
import { lostByEdit, type ConstellationRecord } from './constellations';

const sea: ConstellationRecord = { id: 'c1', kind: 'constellation', name: '바다자리', anchor: '바다', members: ['바다'], createdAt: '' };
const graph = (rows: [string, string][]) => buildGraph(rows.map(([s]) => s), rows.map(([, label]) => [{ label, type: 'topic' }]));
const before = graph([['바다를 봤다.', '바다'], ['친구를 만났다.', '친구']]);

test('중심별이 나온 문장을 지우거나 고치면 지울 별자리로 본다', () => {
  expect(lostByEdit([sea], before, graph([['친구를 만났다.', '친구']]))).toEqual([sea]);
  expect(lostByEdit([sea], before, graph([['산을 봤다.', '산']]))).toEqual([sea]);
});

test('문장은 그대로인데 엔진이 바뀌어 별이 사라졌으면 지우지 않는다', () => {
  expect(lostByEdit([sea], before, graph([['바다를 봤다.', '풍경'], ['산에 갔다.', '산']]))).toEqual([]);
});

test('중심별이 하늘에 남아 있으면 지우지 않는다', () => {
  expect(lostByEdit([sea], before, graph([['바다에 다시 갔다.', '바다']]))).toEqual([]);
});
