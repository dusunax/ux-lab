// 브라우저마다 만드는 임시 id. 브라우저에 저장한 별자리의 주인으로만 적고 서버로 보내지 않는다.
// 원격 저장소의 주인은 서버가 로그인 세션으로 정한다(lib/server/auth.ts).
import { readStored, store, STORAGE_KEYS } from '../storage';

export interface LocalUser {
  id: string; // 'anon-<uuid>'
  kind: 'anonymous';
  createdAt: string;
}

export function newId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

let cached: LocalUser | null = null;

export function currentUser(): LocalUser {
  if (cached) return cached;
  try {
    const parsed = JSON.parse(readStored(STORAGE_KEYS.user) ?? 'null') as Partial<LocalUser> | null;
    if (parsed && typeof parsed.id === 'string' && parsed.id.startsWith('anon-')) {
      cached = { id: parsed.id, kind: 'anonymous', createdAt: String(parsed.createdAt ?? '') };
      return cached;
    }
  } catch {
    // 깨진 값이면 새로 만든다
  }
  cached = { id: `anon-${newId()}`, kind: 'anonymous', createdAt: new Date().toISOString() };
  store(STORAGE_KEYS.user, JSON.stringify(cached));
  return cached;
}
