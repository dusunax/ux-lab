// 임시 사용자: 로그인(OAuth)을 붙이기 전까지 브라우저마다 무작위 id를 하나 만들어 저장하고, 모든 저장값의 주인으로 쓴다.
// 나중에 로그인하면 서버가 이 임시 id의 일지·별자리를 로그인한 사용자에게 옮긴다(claim).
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
