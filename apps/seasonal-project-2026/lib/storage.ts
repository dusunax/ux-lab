// 브라우저 localStorage에 저장한다. 로그인했을 때만 일지와 별자리를 원격 저장소에도 쓴다(lib/model/remoteStore.ts).
// 사생활 보호 모드 등에서 저장소가 막혀도 앱은 계속 돈다.

export const STORAGE_KEYS = {
  journal: 'year-constellation-2026',
  target: 'year-constellation-2026:year', // 이야기 제목
  story: 'year-constellation-2026:story', // 이 브라우저의 글이 계정의 어느 이야기인지
  paperWidth: 'year-constellation-2026:paper-width',
  constellations: 'year-constellation-2026:constellations',
  starTypes: 'year-constellation-2026:star-types', // 직접 고른 별 종류
  user: 'year-constellation-2026:user',
  unsynced: 'year-constellation-2026:unsynced',
  known: 'year-constellation-2026:known', // 이 브라우저의 글이 바탕으로 삼은 계정의 버전
  edited: 'year-constellation-2026:edited', // 글이나 별자리를 마지막으로 바꾼 때
  account: 'year-constellation-2026:account', // 이 브라우저의 글을 마지막으로 동기화한 계정 id
  sound: 'year-constellation-2026:sound', // 배경음을 켜 두었으면 'on'
  guide: 'year-constellation-2026:guide', // 처음 안내: 'open'은 보는 중, 'done'은 마쳤거나 닫음
} as const;

type StorageKey = (typeof STORAGE_KEYS)[keyof typeof STORAGE_KEYS];

export function readStored(key: StorageKey): string | null {
  try {
    return localStorage.getItem(key);
  } catch (error) {
    console.error(`저장값 불러오기 실패(${key}):`, error);
    return null;
  }
}

export function removeStored(key: StorageKey) {
  try {
    localStorage.removeItem(key);
  } catch (error) {
    console.error(`저장값 지우기 실패(${key}):`, error);
  }
}

export function store(key: StorageKey, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch (error) {
    console.error(`저장 실패(${key}):`, error);
  }
}
