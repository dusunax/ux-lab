// Neo4j 저장소와 브라우저를 잇는다. 서버에 Neo4j 설정이 없으면 아무것도 하지 않고 브라우저 저장만 쓴다.
// 처음 열 때: Neo4j에 일지가 있으면 그것을 따르고(브라우저 값을 덮는다), 없으면 브라우저 값을 올린다.
// 그다음부터는 글과 별자리가 바뀔 때마다 잠깐 기다렸다가 Neo4j에도 쓴다.
import type { ConstellationRecord } from './constellations';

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

function debounced(send: () => Promise<Response>, label: string) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let warned = false;
  const run = async () => {
    try {
      const response = await send();
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      warned = false;
    } catch (error) {
      if (!warned) console.warn(`원격 저장소에 ${label} 저장을 못 했다. 브라우저에는 저장돼 있다.`, error);
      warned = true; // 같은 실패를 입력마다 되풀이해 알리지 않는다
    }
  };
  return {
    schedule() {
      clearTimeout(timer);
      timer = setTimeout(run, SAVE_DELAY_MS);
    },
    // 탭을 닫기 전에 기다리던 저장을 바로 보낸다
    flush() {
      if (timer === undefined) return;
      clearTimeout(timer);
      timer = undefined;
      void run();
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
  const journal = debounced(() => put('/api/journal', { text }), '일지');
  const constellations = debounced(() => put('/api/constellations', { constellations: records }), '별자리');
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
