// Neo4j 저장소와 브라우저를 잇는다. 서버에 Neo4j 설정이 없으면 아무것도 하지 않고 브라우저 저장만 쓴다.
// 처음 열 때: Neo4j에 일지가 있으면 그것을 따르고(브라우저 값을 덮는다), 없으면 브라우저 값을 올린다.
// 다만 Neo4j에 아직 못 올린 브라우저 변경이 있으면 덮지 않고 그것을 올린다.
// 그다음부터는 글과 별자리가 바뀔 때마다 잠깐 기다렸다가 Neo4j에도 쓴다.
import type { ConstellationRecord } from './constellations';
import { readStored, store, STORAGE_KEYS } from '../storage';

const SAVE_DELAY_MS = 2000;
const USER_HEADER = 'x-observatory-user';

export interface RemoteJournal {
  journal: { text: string; updatedAt: string } | null;
  constellations: ConstellationRecord[];
}

// 켜져 있지 않거나 닿지 않으면 null
export async function fetchRemote(userId: string): Promise<RemoteJournal | null> {
  try {
    const response = await fetch('/api/journal', { headers: { [USER_HEADER]: userId }, cache: 'no-store' });
    if (!response.ok) return null;
    const data = await response.json();
    if (!data.enabled) return null;
    return { journal: data.journal ?? null, constellations: Array.isArray(data.constellations) ? data.constellations : [] };
  } catch {
    return null;
  }
}

// 브라우저에서 글이나 별자리를 바꾸면 세우고, 바뀐 값이 모두 Neo4j에 저장되면 내린다.
// Neo4j에 닿지 못한 동안 쓴 글이 다음에 열 때 Neo4j의 옛 값으로 덮이지 않게 한다
export function markUnsynced() {
  store(STORAGE_KEYS.unsynced, '1');
}

export function hasUnsynced(): boolean {
  return readStored(STORAGE_KEYS.unsynced) === '1';
}

function debounced(send: () => Promise<Response>, label: string, onSaved: () => void) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let warned = false;
  let version = 0; // 바뀔 때마다 올려, 마지막 값까지 저장됐는지 가린다
  let running = false;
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
  const run = async () => {
    timer = undefined;
    if (running) {
      again = true;
      return;
    }
    running = true;
    try {
      await fire();
    } finally {
      running = false;
      if (again) {
        again = false;
        void run();
      }
    }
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
    // 탭을 닫기 전에 기다리던 저장을 바로 보낸다. 앞 요청을 기다릴 수 없어 겹칠 수 있지만,
    // 저장이 확인되지 않으면 표시가 남아 다음에 열 때 브라우저 값을 다시 올린다
    flush() {
      if (timer === undefined && !again) return;
      clearTimeout(timer);
      timer = undefined;
      again = false;
      void fire();
    },
  };
}

export function createRemoteSync(userId: string) {
  let text = '';
  let records: readonly ConstellationRecord[] = [];
  const put = (path: string, body: object) => fetch(path, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ user: userId, ...body }),
    keepalive: true,
  });
  const settle = () => {
    if (journal.saved && constellations.saved) store(STORAGE_KEYS.unsynced, '');
  };
  const journal = debounced(() => put('/api/journal', { text }), '일지', settle);
  const constellations = debounced(() => put('/api/constellations', { constellations: records }), '별자리', settle);
  window.addEventListener('pagehide', () => {
    journal.flush();
    constellations.flush();
  });
  return {
    saveJournal(next: string) {
      text = next;
      journal.schedule();
    },
    saveConstellations(next: readonly ConstellationRecord[]) {
      records = next;
      constellations.schedule();
    },
  };
}
