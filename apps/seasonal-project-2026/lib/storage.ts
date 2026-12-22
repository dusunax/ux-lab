// 브라우저 localStorage에만 저장한다. 서버로 보내지 않는다.
// 사생활 보호 모드 등에서 저장소가 막혀도 앱은 계속 돈다.

export const STORAGE_KEYS = {
  journal: 'year-constellation-2026',
  target: 'year-constellation-2026:year',
  paperWidth: 'year-constellation-2026:paper-width',
  constellations: 'year-constellation-2026:constellations',
  user: 'year-constellation-2026:user',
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

export function store(key: StorageKey, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch (error) {
    console.error(`저장 실패(${key}):`, error);
  }
}
