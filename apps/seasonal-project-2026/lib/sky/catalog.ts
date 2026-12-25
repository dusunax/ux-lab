// 별 목록 번호: 실제 항성 목록(시리우스 = HD 48915)처럼 별마다 붙인다. 번호 범위도 Henry Draper 목록과 같다.
// 목록 이름 OJ는 Observation Journal(관측 일지)이다.
// 번호는 별 이름의 해시라 겹칠 수 있다(별 90개에서 약 1.1%). 저장·조회 키로는 별 이름(label)을 쓴다.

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
