// API 입력 검사(서버 전용). 누구의 값인지는 lib/server/auth.ts가 세션으로 정한다.
import type { ConstellationRecord } from '../model/constellations';

export const MAX_TEXT = 10000;
const MAX_CONSTELLATIONS = 200;
const MAX_MEMBERS = 120;
const MAX_NAME = 20;
const MAX_LABEL = 40;
const MAX_BASE = 100;
const MAX_VERSION = 64;

export function validText(value: unknown): value is string {
  return typeof value === 'string' && value.length <= MAX_TEXT;
}

// 사용자 id와 이어 붙여 저장소 id로 쓰므로, 구분에 쓰는 글자(:, #, /)는 받지 않는다
export function validStoryKey(value: unknown): value is string {
  return typeof value === 'string' && /^[\w-]{1,64}$/.test(value);
}

const shortString = (value: unknown, max: number): value is string =>
  typeof value === 'string' && value.trim() !== '' && value.length <= max;

// 저장 요청의 버전. base는 화면이 본 적 있는 버전들, version은 이번 저장에 붙일 새 버전이다
export interface SaveVersion {
  base: string[];
  version: string;
}

export function parseSaveVersion({ base, version }: { base?: unknown; version?: unknown }): SaveVersion | null {
  if (!Array.isArray(base) || base.length > MAX_BASE || !base.every((v) => typeof v === 'string' && v.length <= MAX_VERSION)) return null;
  return shortString(version, MAX_VERSION) ? { base, version } : null;
}

export function parseConstellations(value: unknown): ConstellationRecord[] | null {
  if (!Array.isArray(value) || value.length > MAX_CONSTELLATIONS) return null;
  const records: ConstellationRecord[] = [];
  for (const item of value) {
    const r = item as Partial<ConstellationRecord> | null;
    if (!r || !shortString(r.id, 64) || !shortString(r.name, MAX_NAME) || !shortString(r.anchor, MAX_LABEL)) return null;
    if (!Array.isArray(r.members) || r.members.length > MAX_MEMBERS || !r.members.every((m) => shortString(m, MAX_LABEL))) return null;
    records.push({
      id: r.id, kind: 'constellation', name: r.name, anchor: r.anchor, members: r.members,
      createdAt: typeof r.createdAt === 'string' ? r.createdAt.slice(0, 40) : '',
    });
  }
  return records;
}
