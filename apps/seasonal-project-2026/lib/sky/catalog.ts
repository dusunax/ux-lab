// 별 목록 번호: 실제 항성 목록(예: 시리우스 = HD 48915)처럼 별마다 목록 이름과 번호를 붙인다.
// 이 앱의 목록 이름은 OJ(Observation Journal, 관측 일지)다. 번호는 별 이름으로 정해, 같은 말은 늘 같은 번호가 된다.
// 번호 범위는 Henry Draper 목록(1~359083)과 같게 두었다.

const CATALOG = 'OJ';
const CATALOG_SIZE = 359083;

// FNV-1a: 짧은 한국어 이름도 고르게 흩어지는 간단한 해시
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (const ch of text) {
    h ^= ch.codePointAt(0)!;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

export function catalogId(label: string): string {
  return `${CATALOG} ${(hash(label) % CATALOG_SIZE) + 1}`;
}
