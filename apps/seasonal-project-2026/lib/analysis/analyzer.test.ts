import { expect, test } from 'vitest';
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
