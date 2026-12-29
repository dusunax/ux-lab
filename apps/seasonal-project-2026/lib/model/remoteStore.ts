// 원격 저장소(Neo4j)와 브라우저를 잇는다. 로그인하지 않았거나 서버에 설정이 없으면 브라우저 저장만 쓴다.
// 처음 열 때 무엇을 남길지는 syncDecision.ts가 정하고, 그다음부터는 바뀔 때마다 잠깐 기다렸다가 원격 저장소에도 쓴다.
import type { ConstellationRecord } from './constellations';
import { readStored, store, STORAGE_KEYS } from '../storage';
import { parseStarTypes, readStarTypes, type StarTypes } from './starTypes';
import { titleOrDefault } from './storyTitle';
import type { Snapshot } from './syncDecision';
import { newId } from './user';

const SAVE_DELAY_MS = 2000;
const SAVE_TIMEOUT_MS = 20000;
const MAX_KNOWN = 50; // 서버는 글과 별자리를 합쳐 100개까지 받는다

export type Versions = Record<'story' | 'constellations', string>;

export interface StoryItem {
  id: string;
  title: string;
}

const PATHS: Record<keyof Versions, string> = { story: '/api/stories', constellations: '/api/constellations' };

export interface RemoteState {
  account: string | null; // 로그인하지 않았으면 null
  username: string;
  stories: StoryItem[]; // 최근에 고친 순서
  story: (StoryItem & { text: string; starTypes: StarTypes; updatedAt: string }) | null; // 이야기가 하나도 없으면 null
  constellations: ConstellationRecord[];
  versions: Versions;
}

// wanted 이야기가 없으면 가장 최근 이야기를 준다. 켜져 있지 않거나 닿지 않으면 null
export async function fetchRemote(wanted: string | null = null): Promise<RemoteState | null> {
  try {
    const response = await fetch(`/api/stories${wanted ? `?story=${encodeURIComponent(wanted)}` : ''}`, { cache: 'no-store', signal: AbortSignal.timeout(SAVE_TIMEOUT_MS) });
    if (!response.ok) return null;
    const data = await response.json();
    if (!data.enabled) return null;
    return {
      account: data.account ?? null,
      username: data.username ?? '',
      stories: Array.isArray(data.stories) ? data.stories : [],
      story: data.story ? { ...data.story, starTypes: parseStarTypes(data.story.starTypes) ?? [] } : null,
      constellations: Array.isArray(data.constellations) ? data.constellations : [],
      versions: data.versions ?? { story: '', constellations: '' },
    };
  } catch {
    return null;
  }
}

async function writeStories(method: 'POST' | 'DELETE', body: object): Promise<'ok' | 'signed-out' | 'refused' | 'failed'> {
  try {
    const response = await fetch('/api/stories', {
      method,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(SAVE_TIMEOUT_MS),
    });
    if (response.ok) return 'ok';
    if (response.status === 401 || response.status === 409) return 'signed-out';
    return response.status === 422 ? 'refused' : 'failed';
  } catch {
    return 'failed';
  }
}

// refused: 더 만들 수 없다
export const createStory = (account: string, story: string, version: string, values: Snapshot) => (
  writeStories('POST', { account, story, version, ...values })
);

// refused: 하나 남은 이야기다
export const deleteStory = (account: string, story: string) => writeStories('DELETE', { account, story });

// 저장된 이름을 돌려준다. 로그인이 풀렸거나 다른 탭에서 계정이 바뀌었으면 'signed-out', 저장하지 못했으면 null
export async function saveUsername(account: string, username: string): Promise<{ username: string } | 'signed-out' | null> {
  try {
    const response = await fetch('/api/username', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ account, username }),
      signal: AbortSignal.timeout(SAVE_TIMEOUT_MS),
    });
    if (response.status === 401 || response.status === 409) return 'signed-out';
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}

// 계정에 저장된 정보를 모두 지운다. 로그인이 풀렸거나 다른 탭에서 계정이 바뀌었으면 'signed-out'
export async function deleteAccount(account: string): Promise<'deleted' | 'signed-out' | 'failed'> {
  try {
    const response = await fetch('/api/account', {
      method: 'DELETE',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ account }),
      signal: AbortSignal.timeout(SAVE_TIMEOUT_MS),
    });
    if (response.status === 401 || response.status === 409) return 'signed-out';
    return response.ok ? 'deleted' : 'failed';
  } catch {
    return 'failed';
  }
}

// 브라우저에서 글이나 별자리를 바꾸면 세우고, 바뀐 값이 모두 원격 저장소에 저장되면 내린다.
// 원격 저장소에 닿지 못한 동안 쓴 글이 다음에 열 때 옛 값으로 덮이지 않게 한다
export function markUnsynced() {
  store(STORAGE_KEYS.unsynced, '1');
}

export function markEdited() {
  store(STORAGE_KEYS.edited, new Date().toISOString());
  markUnsynced();
}

// 이 브라우저가 아는 계정의 버전: 마지막으로 맞춘 버전과, 그 뒤 보냈지만 저장됐는지 듣지 못한 버전들.
// 응답을 받지 못한 내 저장을 다른 기기의 것으로 잘못 보지 않게 한다
type Known = Record<keyof Versions, string[]>;

// 만들라고 보낸 이야기의 버전. 응답을 받지 못했어도 다음에 열 때 내가 만든 것인 줄 알게 한다
export function rememberCreated(version: string) {
  store(STORAGE_KEYS.known, JSON.stringify({ story: [version], constellations: [version] } satisfies Known));
}

function readKnown(): Known | null {
  try {
    const known = JSON.parse(readStored(STORAGE_KEYS.known) ?? 'null');
    return Array.isArray(known?.story) && Array.isArray(known?.constellations) ? known : null;
  } catch {
    return null;
  }
}

// 이 브라우저가 마지막으로 맞춘 뒤 다른 기기나 탭에서 계정의 글을 바꿨는지. 맞춘 기록이 없으면 바꾼 것으로 본다
export function changedElsewhere(versions: Versions): boolean {
  const known = readKnown();
  return !known || !known.story.includes(versions.story) || !known.constellations.includes(versions.constellations);
}

export function clearUnsynced() {
  store(STORAGE_KEYS.unsynced, '');
}

export function hasUnsynced(): boolean {
  return readStored(STORAGE_KEYS.unsynced) === '1';
}

type StoryValues = Omit<Snapshot, 'constellations'>;

// 브라우저에 저장된 이야기. 다른 탭에서 바꾼 값도 들어 있다
export const readStory = (): StoryValues => ({
  title: titleOrDefault(readStored(STORAGE_KEYS.target)),
  text: readStored(STORAGE_KEYS.journal) ?? '',
  starTypes: readStarTypes(),
});

const sameStory = (a: StoryValues, b: StoryValues) =>
  a.title === b.title && a.text === b.text && JSON.stringify(a.starTypes) === JSON.stringify(b.starTypes);

function debounced(send: () => Promise<Response>, label: string, onSaved: () => void) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let warned = false;
  let version = 0; // 바뀔 때마다 올려, 마지막 값까지 저장됐는지 가린다
  let running: Promise<void> | null = null;
  let again = false;
  let saved = true;
  const fire = async () => {
    const sent = version;
    try {
      const response = await send();
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      warned = false;
      if (sent === version) {
        saved = true;
        onSaved();
      }
    } catch (error) {
      if (!warned) console.warn(`원격 저장소에 ${label} 저장을 못 했다. 브라우저에는 저장돼 있다.`, error);
      warned = true; // 같은 실패를 입력마다 되풀이해 알리지 않는다
    }
  };
  // 한 번에 하나씩 보낸다. 보내는 동안 바뀌면 끝난 뒤 마지막 값을 다시 보내, 늦게 도착한 옛 값이 이기지 않게 한다
  const run = (): Promise<void> => {
    timer = undefined;
    if (running) {
      again = true;
      return running;
    }
    running = (async () => {
      do {
        again = false;
        await fire();
      } while (again);
    })().finally(() => {
      running = null;
    });
    return running;
  };
  return {
    get saved() {
      return saved;
    },
    schedule() {
      version += 1;
      saved = false;
      clearTimeout(timer);
      timer = setTimeout(run, SAVE_DELAY_MS);
    },
    // 기다리던 저장과 보내던 저장을 모두 마친다. 마지막 값까지 저장됐으면 true
    async flush(): Promise<boolean> {
      const waiting = timer !== undefined;
      clearTimeout(timer);
      timer = undefined;
      if (waiting || (!saved && !running)) await run();
      else if (running) await running;
      return saved;
    },
    cancel() {
      clearTimeout(timer);
      timer = undefined;
      again = false;
    },
    // 탭을 닫기 전에 기다리던 저장을 바로 보낸다. 앞 요청을 기다릴 수 없어 겹칠 수 있지만,
    // 저장이 확인되지 않으면 표시가 남아 다음에 열 때 브라우저 값을 다시 올린다
    sendNow() {
      if (timer === undefined && !again) return;
      clearTimeout(timer);
      timer = undefined;
      again = false;
      void fire();
    },
  };
}

interface SyncOptions {
  account: string;
  story: string;
  versions: Versions; // 지금 맞춘 계정의 버전
  // 둘 중 하나를 한 번만 부르고, 그 뒤로는 저장하지 않는다
  onSignedOut: () => void; // 세션이 끝났거나 다른 탭에서 계정이 바뀌었다
  onChanged: () => void; // 다른 기기나 탭에서 계정의 글을 바꿨다
}

export function createRemoteSync({ account, story: storyId, versions, onSignedOut, onChanged }: SyncOptions) {
  // 다른 탭이 보내고 아직 응답을 받지 못한 저장도, 다른 기기의 것으로 보지 않게 이어받는다
  const stored = readKnown();
  const since = (part: keyof Versions) => {
    const index = stored?.[part].indexOf(versions[part]) ?? -1;
    return index < 0 ? [versions[part]] : stored![part].slice(index);
  };
  let known: Known = { story: since('story'), constellations: since('constellations') };
  // 다른 탭이 이야기를 바꿨으면 브라우저에 적힌 값은 그 이야기의 것이라 건드리지 않는다
  const isCurrent = () => readStored(STORAGE_KEYS.story) === storyId;
  const storeKnown = () => {
    if (isCurrent()) store(STORAGE_KEYS.known, JSON.stringify(known));
  };
  storeKnown();
  let values = readStory();
  let records: readonly ConstellationRecord[] = [];
  let stopped = false;
  const requests = new Set<Promise<Response>>();
  const stop = () => {
    stopped = true;
    story.cancel();
    constellations.cancel();
  };
  const put = async (part: keyof Versions, body: object) => {
    const base = part === 'story' ? known.story : [...known.constellations, ...known.story];
    const version = newId();
    const [synced, ...sent] = known[part];
    known = { ...known, [part]: [synced, ...sent.slice(2 - MAX_KNOWN), version] };
    storeKnown();
    const request = fetch(PATHS[part], {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ account, story: storyId, base, version, ...body }), // account는 서버가 세션과 비교만 한다
      keepalive: true,
      signal: AbortSignal.timeout(SAVE_TIMEOUT_MS),
    });
    requests.add(request);
    const response = await request.finally(() => requests.delete(request));
    if (stopped) return response;
    if (response.ok) {
      known = { ...known, [part]: known[part].slice(Math.max(0, known[part].indexOf(version))) };
      storeKnown();
    } else if (response.status === 401 || response.status === 409) {
      stop();
      onSignedOut();
    } else if (response.status === 412) {
      stop();
      await Promise.allSettled(requests); // 함께 보낸 저장이 뒤늦게 끝나 다른 기기의 것으로 보이지 않게 한다
      onChanged();
    }
    return response;
  };
  let edited: string | null = null; // 올리는 값을 마지막으로 고친 때
  const settle = () => {
    if (!story.saved || !constellations.saved || !isCurrent()) return;
    // 다른 탭에서 고친 값이 남아 있으면 아직 다 올린 것이 아니다. 그 뒤 이 탭에서도 고치면 고친 때가 같아지므로 값도 견준다
    if (readStored(STORAGE_KEYS.edited) === edited && sameStory(values, readStory())) clearUnsynced();
  };
  const story = debounced(() => put('story', values), '이야기', settle);
  const constellations = debounced(() => put('constellations', { constellations: records }), '별자리', settle);
  window.addEventListener('pagehide', () => {
    if (stopped) return;
    story.sendNow();
    constellations.sendNow();
  });
  return {
    saveStory(next: StoryValues) {
      if (stopped) return;
      storeKnown(); // 다른 탭이 저장했어도, 이 글이 바탕으로 삼은 버전을 남긴다
      edited = readStored(STORAGE_KEYS.edited);
      values = next;
      story.schedule();
    },
    saveConstellations(next: readonly ConstellationRecord[]) {
      if (stopped) return;
      storeKnown();
      edited = readStored(STORAGE_KEYS.edited);
      records = next;
      constellations.schedule();
    },
    // 다른 탭이 저장해 둔 글을 올리기 전에, 그 글이 바탕으로 삼은 버전으로 바꾼다
    adoptKnown() {
      known = readKnown() ?? known;
    },
    async flush(): Promise<boolean> {
      const saved = await Promise.all([story.flush(), constellations.flush()]);
      return saved.every(Boolean);
    },
    stop,
  };
}
