// API 입력 검사(서버 전용). 임시 사용자 id는 브라우저가 만든 값이라 인증이 아니다.
// 로그인(OAuth)을 붙이기 전까지는 이 Mac에서만 접속하는 1인용 로컬 저장소로 쓴다.
import type { ConstellationRecord } from '../model/constellations';

export const MAX_TEXT = 10000;
const MAX_CONSTELLATIONS = 200;
const MAX_MEMBERS = 120;
const MAX_NAME = 20;
const MAX_LABEL = 40;

export function validUserId(value: unknown): value is string {
  return typeof value === 'string' && /^anon-[0-9a-z-]{8,64}$/.test(value);
}

export function validText(value: unknown): value is string {
  return typeof value === 'string' && value.length <= MAX_TEXT;
}

const shortString = (value: unknown, max: number): value is string =>
  typeof value === 'string' && value.trim() !== '' && value.length <= max;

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
