import { afterEach, expect, it, vi } from 'vitest';
import { analyzeWithLlm } from './llm';

afterEach(() => vi.unstubAllGlobals());

const respond = (sentences: unknown[]) => vi.stubGlobal('fetch', vi.fn(async () => Response.json({
  choices: [{ message: { content: JSON.stringify({ sentences }) } }],
})));

it('mentions에 감정이 빠졌으면 feeling을 맨 뒤에 채운다', async () => {
  const star = { label: '별', type: 'topic', role: 'cause' };
  respond([
    { i: 0, feeling: '그리움', mentions: [star] },
    { i: 1, feeling: '설렘', mentions: [{ label: '기대', type: 'emotion' }] },
    { i: 2, feeling: null, mentions: [star] },
    { i: 3, feeling: ' ', mentions: [] },
  ]);
  const { mentions } = await analyzeWithLlm(['가', '나', '다', '라', '마']);
  expect(mentions).toEqual([
    [star, { label: '그리움', type: 'emotion' }],
    [{ label: '기대', type: 'emotion' }],
    [star],
    [],
    null,
  ]);
});
