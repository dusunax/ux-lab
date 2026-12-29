import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { STORAGE_KEYS, store } from '../storage';
import { createRemoteSync, hasUnsynced, markUnsynced } from './remoteStore';

type Send = (url: string, init: { body: string }) => Promise<{ ok: boolean; status: number }>;

function open(version: string, onSend = () => {}) {
  const send = vi.fn<Send>(async () => {
    onSend();
    return { ok: true, status: 200 };
  });
  vi.stubGlobal('fetch', send);
  store(STORAGE_KEYS.story, 'a');
  const sync = createRemoteSync({
    account: 'me', story: 'a', versions: { story: version, constellations: version }, onSignedOut: vi.fn(), onChanged: vi.fn(),
  });
  sync.saveStory({ title: '제목', text: '이어 쓴 글', starTypes: [] });
  return { sync, send };
}

async function baseAfterOpening(known: string[], version: string): Promise<string[]> {
  store(STORAGE_KEYS.known, JSON.stringify({ story: known, constellations: known }));
  const { sync, send } = open(version);
  await sync.flush();
  return JSON.parse(send.mock.calls[0][1].body).base;
}

describe('createRemoteSync', () => {
  beforeEach(() => {
    const values = new Map<string, string>();
    vi.stubGlobal('window', {
      addEventListener: vi.fn(),
      localStorage: { getItem: (k: string) => values.get(k) ?? null, setItem: (k: string, v: string) => values.set(k, v) },
    });
    vi.stubGlobal('localStorage', window.localStorage);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('다른 탭이 보내고 아직 응답을 받지 못한 버전도 내 것으로 본다', async () => {
    expect(await baseAfterOpening(['v0', 'v1'], 'v0')).toEqual(['v0', 'v1']);
    expect(await baseAfterOpening(['v0', 'v1'], 'v1')).toEqual(['v1']);
  });

  it('다른 기기에서 바꾼 글을 불러온 뒤에는 예전 버전을 이어받지 않는다', async () => {
    expect(await baseAfterOpening(['v0', 'v1'], 'other')).toEqual(['other']);
  });

  it('저장하는 동안 다른 탭에서 글을 고쳤으면 못 올린 표시를 남긴다', async () => {
    store(STORAGE_KEYS.edited, '10:00');
    markUnsynced();
    await open('v0').sync.flush();
    expect(hasUnsynced()).toBe(false);

    markUnsynced();
    await open('v0', () => store(STORAGE_KEYS.edited, '10:01')).sync.flush();
    expect(hasUnsynced()).toBe(true);
  });
});
