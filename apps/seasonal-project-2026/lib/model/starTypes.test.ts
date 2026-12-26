import { expect, test } from 'vitest';
import { buildGraph } from '../analysis/graph';
import { createAnalyzer } from '../analysis/analyzer';
import type { Graph, Mention, MentionType } from '../analysis/types';
import { MAX_STAR_TYPES, parseStarTypes, withStarType } from './starTypes';

const typeOf = (graph: Graph, id: string) => graph.nodes.find((n) => n.id === id)?.type;

test('직접 고른 종류는 엔진이 정한 종류보다 우선하고, 같은 말이면 어느 문장에서나 적용된다', () => {
  const mentions: Mention[][] = [[{ label: '민지', type: 'topic' }], [{ label: '민지', type: 'place' }, { label: 'constructor', type: 'topic' }]];
  const graph = buildGraph(['민지를 봤다.', '민지 constructor.'], mentions, new Map<string, MentionType>([['민지', 'person']]));
  expect(typeOf(graph, '민지')).toBe('person');
  expect(typeOf(graph, 'constructor')).toBe('topic');
});

test('사람·장소가 아니라고 고르면 함께한 사람·장소 관계도 사라진다', () => {
  const mentions: Mention[][] = [[{ label: '경주', type: 'place', role: 'at' }, { label: '여행', type: 'topic' }]];
  const relations = (types?: Map<string, MentionType>) => buildGraph(['경주로 여행.'], mentions, types).edges.flatMap((e) => e.relations);
  expect(relations()).toHaveLength(1);
  expect(relations(new Map([['경주', 'person']]))).toEqual([]);
});

test('별이 너무 많아도 직접 고른 별은 빼지 않는다', () => {
  const words = [...Array.from({ length: 95 }, (_, i) => `낱말${i}`), '민지'];
  const mentions = words.map((label): Mention[] => [{ label, type: 'topic' }]);
  expect(typeOf(buildGraph(words, mentions), '민지')).toBeUndefined();
  expect(typeOf(buildGraph(words, mentions, new Map([['민지', 'topic']])), '민지')).toBe('topic');
});

test('종류를 고르면 AI가 읽은 별에도 바로 반영한다', async () => {
  let last: Graph | null = null;
  const topic = (sentences: string[]) => sentences.map(() => [{ label: '민지', type: 'topic' }]);
  const analyzer = createAnalyzer({
    fast: { id: 'fast', name: '규칙', analyze: topic },
    deep: { id: 'llm', name: 'AI', analyze: topic },
    idleMs: 60_000,
    onResult: (graph) => { last = graph; },
  });
  analyzer.update('민지를 봤다.');
  await analyzer.refine();
  expect(typeOf(last!, '민지')).toBe('topic');
  analyzer.setTypes([['민지', 'person']]);
  expect(typeOf(last!, '민지')).toBe('person');
  analyzer.update('');
});

test('같은 별의 종류를 다시 고르면 바꾸고, 너무 많으면 오래된 것부터 버린다', () => {
  expect(withStarType([['민지', 'person'], ['경주', 'place']], '민지', 'topic')).toEqual([['경주', 'place'], ['민지', 'topic']]);
  const full = Array.from({ length: MAX_STAR_TYPES }, (_, i): [string, MentionType] => [`별${i}`, 'topic']);
  const next = withStarType(full, '민지', 'person');
  expect(next).toHaveLength(MAX_STAR_TYPES);
  expect(next[0][0]).toBe('별1');
});

test('형식이 어긋난 값은 받지 않는다', () => {
  expect(parseStarTypes([['민지', 'person']])).toEqual([['민지', 'person']]);
  for (const bad of [undefined, {}, [['민지', 'robot']], [['', 'person']], [['가'.repeat(41), 'person']], [['민지']], [null],
    Array.from({ length: MAX_STAR_TYPES + 1 }, (_, i) => [`별${i}`, 'topic'])]) expect(parseStarTypes(bad)).toBeNull();
});
