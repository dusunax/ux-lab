import { afterEach, expect, test, vi } from 'vitest';
import { createLlmEngine } from './llm';

afterEach(() => vi.unstubAllGlobals());

test('다른 기기에서 껐다는 응답(403)에만 설정을 다시 확인한다', async () => {
  const onOff = vi.fn();
  const engine = createLlmEngine(onOff);
  vi.stubGlobal('fetch', async () => new Response('{}', { status: 502 }));
  await expect(engine.analyze(['첫 문장이다.'])).rejects.toThrow();
  expect(onOff).not.toHaveBeenCalled();
  vi.stubGlobal('fetch', async () => new Response('{}', { status: 403 }));
  await expect(engine.analyze(['첫 문장이다.'])).rejects.toThrow();
  expect(onOff).toHaveBeenCalledOnce();
});
