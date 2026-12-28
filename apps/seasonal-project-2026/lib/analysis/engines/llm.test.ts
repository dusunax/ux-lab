import { afterEach, expect, test, vi } from 'vitest';
import { createLlmEngine } from './llm';

afterEach(() => vi.unstubAllGlobals());

test('다른 기기에서 껐다는 응답(403)에만 설정을 다시 확인한다', async () => {
  const onOff = vi.fn();
  const engine = createLlmEngine('s1', onOff);
  vi.stubGlobal('fetch', async () => new Response('{}', { status: 502 }));
  await expect(engine.analyze(['첫 문장이다.'])).rejects.toThrow();
  expect(onOff).not.toHaveBeenCalled();
  vi.stubGlobal('fetch', async () => new Response('{}', { status: 403 }));
  await expect(engine.analyze(['첫 문장이다.'])).rejects.toThrow();
  expect(onOff).toHaveBeenCalledOnce();
});

test('읽을 문장과 참고할 앞뒤 문장을 나눠 보낸다', async () => {
  let body: unknown;
  vi.stubGlobal('fetch', async (_: string, init: RequestInit) => { body = JSON.parse(String(init.body)); return Response.json({ mentions: [[]] }); });
  await createLlmEngine('s1', () => {}).analyze(['읽을 문장.'], ['앞 문장.'], ['뒤 문장.']);
  expect(body).toEqual({ story: 's1', sentences: ['읽을 문장.'], context: ['앞 문장.'], after: ['뒤 문장.'] });
});
