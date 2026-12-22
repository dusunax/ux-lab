// 별자리 저장 모델. 나중에 Neo4j의 (:User)-[:OWNS]->(:Journal)-[:HAS_CONSTELLATION]->(:Constellation)
// -[:ANCHORED_AT|HAS_MEMBER]->(:Entity)로 옮길 수 있게, 브라우저 저장도 같은 모양으로 둔다.
// 별자리는 이름 지을 때의 구성원을 고정해 저장한다. 글이 바뀌어도 모양이 유지된다.
import { readStored, store, STORAGE_KEYS } from '../storage';

// 로그인을 붙이기 전까지는 사용자 한 명으로 고정한다
export const LOCAL_OWNER = 'local';
export const LOCAL_JOURNAL = '2026';

export interface ConstellationRecord {
  id: string;
  kind: 'constellation';
  name: string;
  anchor: string; // 가운데 별 label (Entity 키)
  members: string[]; // 가운데 별을 포함한 구성원 label. 빈 배열이면 아직 채우지 못한 옛 저장값이다
  createdAt: string;
}

interface StoredV2 {
  version: 2;
  owner: string;
  journal: string;
  constellations: ConstellationRecord[];
}

export function newId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function isRecord(value: unknown): value is ConstellationRecord {
  if (!value || typeof value !== 'object') return false;
  const r = value as Record<string, unknown>;
  return typeof r.id === 'string' && typeof r.name === 'string' && typeof r.anchor === 'string'
    && Array.isArray(r.members) && r.members.every((m) => typeof m === 'string');
}

// v1 { 가운데 별: 이름 } → v2. 구성원은 그 별이 하늘에 처음 나타날 때 채운다(fillMembers)
function fromV1(map: Record<string, unknown>): ConstellationRecord[] {
  const now = new Date().toISOString();
  return Object.entries(map)
    .filter((entry): entry is [string, string] => typeof entry[1] === 'string' && entry[1].trim() !== '')
    .map(([anchor, name]) => ({ id: newId(), kind: 'constellation', name, anchor, members: [], createdAt: now }));
}

export interface ReadResult {
  records: ConstellationRecord[];
  migrated: boolean; // 옛 형식을 바꿨으니 다시 저장해야 한다
  writable: boolean; // false면 이 코드가 모르는 형식이라 덮어쓰지 않는다
}

export function readConstellations(): ReadResult {
  const empty = { records: [], migrated: false, writable: true };
  let parsed: unknown;
  try {
    parsed = JSON.parse(readStored(STORAGE_KEYS.constellations) ?? 'null');
  } catch {
    return empty;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return empty;
  // version 칸이 없을 때만 v1로 본다. 모르는 버전(더 새 코드가 저장한 값)은 읽지도 덮어쓰지도 않는다
  if (!('version' in parsed)) return { records: fromV1(parsed as Record<string, unknown>), migrated: true, writable: true };
  const v2 = parsed as Partial<StoredV2>;
  if (v2.version === 2 && Array.isArray(v2.constellations)) {
    return { records: v2.constellations.filter(isRecord).map((r) => ({ ...r, kind: 'constellation' })), migrated: false, writable: true };
  }
  console.warn(`별자리 저장값 형식(version ${String(v2.version)})을 읽을 수 없어 건드리지 않는다.`);
  return { records: [], migrated: false, writable: false };
}

export function writeConstellations(records: readonly ConstellationRecord[]) {
  const data: StoredV2 = { version: 2, owner: LOCAL_OWNER, journal: LOCAL_JOURNAL, constellations: [...records] };
  store(STORAGE_KEYS.constellations, JSON.stringify(data));
}

// 구성원을 아직 모르는 별자리(옛 저장값)를, 가운데 별이 하늘에 있으면 그 이웃으로 채운다. 바뀐 게 있으면 true
export function fillMembers(records: ConstellationRecord[], membersOf: (anchor: string) => string[] | null): boolean {
  let changed = false;
  records.forEach((r) => {
    if (r.members.length) return;
    const members = membersOf(r.anchor);
    if (!members) return;
    r.members = members;
    changed = true;
  });
  return changed;
}
