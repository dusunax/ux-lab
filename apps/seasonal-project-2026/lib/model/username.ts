// 유저네임 규칙. 화면과 서버가 같이 쓴다. 자기 화면에만 보이므로 다른 사람과 겹쳐도 된다.
export const MAX_USERNAME = 20;

// 저장할 모양으로 다듬는다. 쓸 수 없는 이름이면 null
export function normalizeUsername(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const name = value.normalize('NFC').trim().replace(/ +/g, ' ');
  // 이모지를 잇는 글자(U+200D)만 빼고, 제어 문자와 보이지 않는 글자는 받지 않는다
  if (/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(name.replaceAll('\u200d', ''))) return null;
  if (name.replaceAll('\u200d', '') === '' || [...name].length > MAX_USERNAME) return null;
  return name;
}
