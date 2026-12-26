// 사용자가 직접 고른 별 종류. 엔진이 정한 종류보다 우선한다. 오래전에 고른 것부터 적는다.
import { MENTION_TYPES, type MentionType } from '../analysis/types';
import { readStored, store, STORAGE_KEYS } from '../storage';

export type StarTypes = readonly (readonly [id: string, type: MentionType])[];

export const MAX_STAR_TYPES = 200;
const MAX_ID = 40;

export function parseStarTypes(value: unknown): StarTypes | null {
  if (!Array.isArray(value) || value.length > MAX_STAR_TYPES) return null;
  const valid = value.every((item) => Array.isArray(item) && item.length === 2
    && typeof item[0] === 'string' && item[0].trim() !== '' && item[0].length <= MAX_ID && MENTION_TYPES.includes(item[1]));
  return valid ? value : null;
}

export function withStarType(types: StarTypes, id: string, type: MentionType): StarTypes {
  return [...types.filter(([other]) => other !== id), [id, type] as const].slice(-MAX_STAR_TYPES);
}

export function starTypesFromJson(json: string | null): StarTypes {
  try {
    return parseStarTypes(JSON.parse(json ?? '[]')) ?? [];
  } catch {
    return [];
  }
}

export const readStarTypes = () => starTypesFromJson(readStored(STORAGE_KEYS.starTypes));
export const writeStarTypes = (types: StarTypes) => store(STORAGE_KEYS.starTypes, JSON.stringify(types));
