import { afterEach, expect, test, vi } from 'vitest';
import { embed, embedInput, pickStale } from './embeddings';

afterEach(() => vi.unstubAllGlobals());

const vector = (first: number) => [first, ...Array(1023).fill(0)];
const respond = (data: unknown, status = 200) => vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ data }), { status })));

test('AI가 읽은 감정만 문장 뒤에 붙인다', () => {
  expect(embedInput('팀장님이 말을 끊는다.', [{ label: '팀장님', type: 'person' }, { label: '답답함', type: 'emotion' }])).toBe('팀장님이 말을 끊는다. (감정: 답답함)');
  expect(embedInput('바다를 봤다.')).toBe('바다를 봤다.');
});

test('임베딩이 없거나 감정이 바뀐 문장만 고른다', () => {
  const row = (id: string, embeddedAs: string | null) => ({ id, text: '바다를 봤다.', embeddedAs });
  const [{ embeddedAs }] = pickStale([row('a', null)], new Map());
  expect(pickStale([row('a', embeddedAs), row('b', null)], new Map()).map((s) => s.id)).toEqual(['b']);
  expect(pickStale([row('a', embeddedAs)], new Map([['바다를 봤다.', [{ label: '평온', type: 'emotion' }]]])).map((s) => s.input)).toEqual(['바다를 봤다. (감정: 평온)']);
});

test('응답 순서가 섞여도 보낸 순서대로 돌려준다', async () => {
  respond([{ index: 1, embedding: vector(2) }, { index: 0, embedding: vector(1) }]);
  expect((await embed(['가', '나'], 'search_document')).map((v) => v[0])).toEqual([1, 2]);
});

test('빠지거나 길이가 다른 벡터는 받지 않는다', async () => {
  respond([{ index: 0, embedding: vector(1) }]);
  await expect(embed(['가', '나'], 'search_document')).rejects.toThrow();
  respond([{ index: 0, embedding: [1, 2] }]);
  await expect(embed(['가'], 'search_document')).rejects.toThrow();
  respond([], 429);
  await expect(embed(['가'], 'search_document')).rejects.toThrow('429');
});
