import { expect, test, vi } from 'vitest';
import { createAnalyzer } from './analyzer';
import type { AnalyzeStatus, Graph } from './types';

test('AI가 읽지 않은 문장(null)은 규칙 결과로 남고, 다음에 다시 보낸다', async () => {
  const sent: string[][] = [];
  let last: { graph: Graph; status: AnalyzeStatus } | null = null;
  const analyzer = createAnalyzer({
    fast: { id: 'fast', name: '규칙', analyze: (sentences) => sentences.map(() => [{ label: '규칙', type: 'topic' }]) },
    deep: {
      id: 'llm',
      name: 'AI',
      analyze: async (sentences) => {
        sent.push(sentences);
        return sentences.map((_, i) => (i === 0 ? [{ label: '깊은', type: 'topic' }] : null));
      },
    },
    idleMs: 60_000,
    onResult: (graph, status) => { last = { graph, status }; },
  });
  analyzer.update('첫 문장이다. 둘째 문장이다.');
  await analyzer.refine();
  expect(last!.status).toMatchObject({ refined: 1, total: 2 });
  expect(last!.graph.nodes.map((n) => n.label).sort()).toEqual(['규칙', '깊은']);
  await analyzer.refine();
  expect(sent.map((s) => s.length)).toEqual([2, 1]);
  analyzer.update(''); // 남은 타이머를 멈춘다
});

test('AI가 읽는 중에 글을 더 써도 같은 문장을 다시 보내지 않는다', async () => {
  vi.useFakeTimers();
  const sent: string[][] = [];
  const replies: (() => void)[] = [];
  let last: AnalyzeStatus | null = null;
  const analyzer = createAnalyzer({
    fast: { id: 'fast', name: '규칙', analyze: (sentences) => sentences.map(() => []) },
    deep: {
      id: 'llm',
      name: 'AI',
      analyze: (sentences) => {
        sent.push(sentences);
        return new Promise((resolve) => { replies.push(() => resolve(sentences.map(() => []))); });
      },
    },
    idleMs: 1000,
    onResult: (_, status) => { last = status; },
  });
  analyzer.update('첫 문장이다.');
  await vi.advanceTimersByTimeAsync(1000);
  analyzer.update('첫 문장이다. 둘째 문장이다.');
  await vi.advanceTimersByTimeAsync(5000); // 답이 늦어도 겹쳐 보내지 않는다
  expect(sent).toEqual([['첫 문장이다.']]);
  replies[0]();
  await vi.advanceTimersByTimeAsync(1000);
  expect(sent).toEqual([['첫 문장이다.'], ['둘째 문장이다.']]);
  replies[1]();
  await vi.advanceTimersByTimeAsync(1000);
  expect(last).toMatchObject({ refined: 2, total: 2, pending: false });
  vi.useRealTimers();
});

function setup(analyze: (sentences: string[]) => unknown, paused?: () => boolean) {
  const sent: string[][] = [];
  const seen: AnalyzeStatus[] = [];
  const analyzer = createAnalyzer({
    fast: { id: 'fast', name: '규칙', analyze: (sentences) => sentences.map(() => []) },
    deep: { id: 'llm', name: 'AI', paused, analyze: (sentences) => { sent.push(sentences); return analyze(sentences); } },
    idleMs: 60_000,
    onResult: (_, status) => { seen.push(status); },
    onError: () => {},
  });
  return { analyzer, sent, seen, last: () => seen[seen.length - 1] };
}
const lines = (n: number) => Array.from({ length: n }, (_, i) => `문장 ${i}.`).join('\n');

test('긴 글은 첫 10문장을 먼저, 나머지는 40문장씩 차례로 보내고, 올 때마다 반영한다', async () => {
  const { analyzer, sent, seen, last } = setup((s) => s.map(() => []));
  analyzer.update(lines(90));
  expect(last().done).toBe(false);
  await analyzer.refine();
  expect(sent.map((s) => s.length)).toEqual([10, 40, 40]);
  expect([...new Set(seen.map((s) => s.refined))]).toEqual([0, 10, 50, 90]);
  expect(last()).toMatchObject({ pending: false, done: true });
  analyzer.update('');
});

test.each([[20, [20]], [21, [10, 11]]])('읽을 문장이 20개를 넘을 때만 첫 묶음을 줄인다: %i개', async (n, sizes) => {
  const { analyzer, sent } = setup((s) => s.map(() => []));
  analyzer.update(lines(n));
  await analyzer.refine();
  expect(sent.map((s) => s.length)).toEqual(sizes);
  analyzer.update('');
});

test('응답에서 빠진 문장은 바로 다시 보내지 않고, 읽기는 끝난 것으로 본다', async () => {
  const { analyzer, sent, last } = setup((s) => s.map((_, i) => (i === 0 ? null : [])));
  analyzer.update(lines(3));
  await analyzer.refine();
  expect(sent).toHaveLength(1);
  expect(last()).toMatchObject({ refined: 2, total: 3, done: true });
  analyzer.update('');
});

test('실패하면 남은 묶음을 보내지 않고 끝낸다', async () => {
  const { analyzer, sent, last } = setup(() => Promise.reject(new Error('실패')));
  analyzer.update(lines(90));
  await analyzer.refine();
  expect(sent).toHaveLength(1);
  expect(last()).toMatchObject({ refined: 0, pending: false, done: true });
  analyzer.update('');
});

test('한도에 닿으면 그 차례만 마치고, 다음 입력부터 보내지 않는다', async () => {
  let paused = false;
  const { analyzer, sent, last } = setup((s) => { paused = true; return s.map(() => null); }, () => paused);
  analyzer.update(lines(50));
  await analyzer.refine();
  expect(sent.map((s) => s.length)).toEqual([10, 40]); // 뒤 묶음에 저장된 결과가 있을 수 있다
  analyzer.update(lines(51));
  expect(last().done).toBe(true);
  await analyzer.refine();
  expect(sent).toHaveLength(2);
  analyzer.update('');
});

test('너무 긴 문장은 보내지 않고, 정리를 미루지도 않는다', async () => {
  const { analyzer, sent, last } = setup((s) => s.map(() => []));
  analyzer.update('가'.repeat(501));
  expect(last().done).toBe(true);
  await analyzer.refine();
  expect(sent).toEqual([]);
  analyzer.update('');
});

test('AI를 끄면 읽은 결과를 버리고, 기다리던 답도 쓰지 않는다', async () => {
  let answer = (_: unknown) => {};
  const { analyzer, sent, last } = setup((s) => (sent.length > 1 ? new Promise((r) => { answer = () => r(s.map(() => [])); }) : s.map(() => [])));
  analyzer.update('하나.');
  await analyzer.refine();
  expect(last().refined).toBe(1);
  analyzer.update('하나. 둘.');
  const reading = analyzer.refine();
  analyzer.setDeep(null);
  expect(last()).toMatchObject({ engine: 'fast', refined: 0 });
  answer(null);
  await reading;
  expect(last()).toMatchObject({ refined: 0, pending: false, done: true });
  analyzer.update('');
});

test('답을 기다리는 동안 껐다 켜면 다시 읽는다', async () => {
  let answer = () => {};
  const { analyzer, last } = setup((s) => new Promise((r) => { answer = () => r(s.map(() => [])); }));
  const again = { id: 'llm', name: 'AI', analyze: (s: string[]) => s.map(() => []) };
  analyzer.update('하나.');
  const reading = analyzer.refine();
  analyzer.setDeep(null);
  analyzer.setDeep(again);
  answer();
  await reading;
  expect(last().done).toBe(false);
  await analyzer.refine();
  expect(last()).toMatchObject({ refined: 1, done: true });
  analyzer.update('');
});

test('AI가 읽는 문장의 별만 태어날 준비를 하고, 읽은 문장에도 나온 별은 그대로 둔다', async () => {
  const seen: string[][] = [];
  let fail = false;
  const label = (s: string) => s.replace(/[.\s]/g, '').split('와').map((word) => ({ label: word, type: 'topic' }));
  const analyzer = createAnalyzer({
    fast: { id: 'fast', name: '규칙', analyze: (sentences) => sentences.map(label) },
    deep: {
      id: 'llm',
      name: 'AI',
      analyze: async (sentences) => {
        if (fail) throw new Error('실패');
        return sentences.map(label);
      },
    },
    idleMs: 60_000,
    onResult: (_, status) => { seen.push([...status.forming].sort()); },
    onError: () => {},
  });
  analyzer.update('바다와 하늘.');
  await analyzer.refine();
  expect(seen).toEqual([[], ['바다', '하늘'], []]);

  seen.length = 0;
  fail = true;
  analyzer.update('바다와 하늘. 바다와 숲.');
  await analyzer.refine();
  expect(seen).toEqual([[], ['숲'], []]);
  analyzer.update('');
});

test('저장된 결과가 있는 문장의 별은 불러오는 동안 태어날 준비를 하지 않는다', async () => {
  const seen: string[][] = [];
  const label = (s: string) => s.replace(/[.\s]/g, '').split('와').map((word) => ({ label: word, type: 'topic' }));
  const analyzer = createAnalyzer({
    fast: { id: 'fast', name: '규칙', analyze: (sentences) => sentences.map(label) },
    deep: { id: 'llm', name: 'AI', saved: new Set(['바다와 하늘.']), analyze: async (sentences) => sentences.map(label) },
    idleMs: 60_000,
    onResult: (_, status) => { seen.push([...status.forming].sort()); },
  });
  analyzer.update('바다와 하늘. 바다와 숲.');
  await analyzer.refine();
  expect(seen).toEqual([[], ['숲'], []]);
  analyzer.update('');
});

test('묶음마다 바로 앞 세 문장을 참고용으로 함께 보낸다', async () => {
  const contexts: (string[] | undefined)[] = [];
  const analyzer = createAnalyzer({
    fast: { id: 'fast', name: '규칙', analyze: (sentences) => sentences.map(() => []) },
    deep: { id: 'llm', name: 'AI', analyze: (sentences, context) => { contexts.push(context); return sentences.map(() => []); } },
    idleMs: 60_000,
    onResult: () => {},
  });
  analyzer.update(lines(50));
  await analyzer.refine();
  expect(contexts).toEqual([[], ['문장 7.', '문장 8.', '문장 9.']]);
  analyzer.update(lines(50).replace('문장 20.', '고친 문장.')); // 이미 읽은 문장도 참고로는 보낸다
  await analyzer.refine();
  expect(contexts[2]).toEqual(['문장 17.', '문장 18.', '문장 19.']);
  analyzer.update('');
});

test('첫 묶음을 줄였을 때만 뒤 문장을 참고용으로 함께 보낸다', async () => {
  const after: (string[] | undefined)[] = [];
  const analyzer = createAnalyzer({
    fast: { id: 'fast', name: '규칙', analyze: (sentences) => sentences.map(() => []) },
    deep: { id: 'llm', name: 'AI', analyze: (sentences, _, next) => { after.push(next); return sentences.map(() => []); } },
    idleMs: 60_000,
    onResult: () => {},
  });
  analyzer.update(lines(50));
  await analyzer.refine();
  expect(after).toEqual([lines(40).split('\n').slice(10), []]);
  analyzer.update(lines(50).replace('문장 20.', '고친 문장.'));
  await analyzer.refine();
  expect(after[2]).toEqual([]);
  analyzer.update('');
});
