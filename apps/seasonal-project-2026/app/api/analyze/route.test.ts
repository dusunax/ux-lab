import { beforeEach, expect, it, vi } from 'vitest';
import { reserveSentences } from '../../../lib/server/aiUsage';
import { analyzeWithLlm } from './llm';
import { POST } from './route';

vi.mock('../../../lib/server/auth', () => ({ accountsEnabled: () => true, sessionUser: async () => ({ id: 'u', since: 1 }) }));
vi.mock('../../../lib/server/aiUsage', () => ({ reserveSentences: vi.fn(), logAiCall: vi.fn(), saveReadings: vi.fn() }));
vi.mock('./llm', () => ({ llmConfig: () => ({ enabled: true }), readingsVersion: () => 'v', analyzeWithLlm: vi.fn() }));

beforeEach(() => vi.clearAllMocks());

const post = (body: unknown) => POST(new Request('http://localhost/api/analyze', { method: 'POST', body: JSON.stringify(body) }));

it('저장된 결과가 있는 문장은 다시 읽지 않고 앞 문장으로 참고만 한다', async () => {
  vi.mocked(reserveSentences).mockResolvedValue({ saved: new Map([['다', []]]), toRead: ['라'], limited: false } as never);
  vi.mocked(analyzeWithLlm).mockResolvedValue({ mentions: [[]], tokens: 1 });
  const response = await post({ sentences: ['다', '라'], context: ['가', '나'] });
  expect(await response.json()).toEqual({ mentions: [[], []] });
  expect(reserveSentences).toHaveBeenCalledWith(expect.anything(), ['다', '라'], 'v'); // 참고 문장은 한도에 세지 않는다
  expect(analyzeWithLlm).toHaveBeenCalledWith(['라'], ['가', '나', '다']);
});

it('참고 문장이 너무 많거나 길면 한도를 쓰지 않고 거절한다', async () => {
  for (const context of [['1', '2', '3', '4'], ['가'.repeat(501)], '가', [1]]) {
    expect((await post({ sentences: ['라'], context })).status).toBe(400);
  }
  expect(reserveSentences).not.toHaveBeenCalled();
});
