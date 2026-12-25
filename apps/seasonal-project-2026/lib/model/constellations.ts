// 별자리 저장 모델. 브라우저에서는 임시 id(lib/model/user.ts)를 주인으로 적는다. Neo4j의 (:User)-[:OWNS]->(:Journal)-[:HAS_CONSTELLATION]->(:Constellation)
// -[:ANCHORED_AT|HAS_MEMBER]->(:Entity)와 맞춰, 브라우저 저장도 같은 모양으로 둔다.
// 별자리는 이름 지을 때의 구성원을 고정해 저장한다. 글이 바뀌어도 모양이 유지된다.
import { readStored, store, STORAGE_KEYS } from '../storage';
import { currentUser, newId } from './user';

export { newId };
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
    const records = v2.constellations.filter(isRecord).map((r) => ({ ...r, kind: 'constellation' as const }));
    // 주인이 임시 사용자와 다르면(이전의 고정값 'local' 등) 지금 임시 사용자로 옮겨 저장한다
    return { records, migrated: v2.owner !== currentUser().id, writable: true };
  }
  console.warn(`별자리 저장값 형식(version ${String(v2.version)})을 읽을 수 없어 건드리지 않는다.`);
  return { records: [], migrated: false, writable: false };
}

export function writeConstellations(records: readonly ConstellationRecord[]) {
  const data: StoredV2 = { version: 2, owner: currentUser().id, journal: LOCAL_JOURNAL, constellations: [...records] };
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

// 가운데 별이 하늘에 없는 별자리를 지우고, 지운 별자리를 돌려준다
export function removeAbsent(records: ConstellationRecord[], present: ReadonlySet<string>): ConstellationRecord[] {
  const removed = records.filter((r) => !present.has(r.anchor));
  if (removed.length) records.splice(0, records.length, ...records.filter((r) => present.has(r.anchor)));
  return removed;
}

// removeAbsent가 지운 별자리를 되살린다. 가운데 별 하나에 별자리 하나이므로, 그사이 같은 별에 새로 지었으면 새것을 남긴다
export function restoreRemoved(records: ConstellationRecord[], removed: readonly ConstellationRecord[]) {
  records.push(...removed.filter((r) => !records.some((kept) => kept.anchor === r.anchor)));
}
