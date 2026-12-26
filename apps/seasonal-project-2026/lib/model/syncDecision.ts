// 로그인한 뒤 계정의 글과 이 브라우저의 글 중 무엇을 남길지 정한다.
import type { ConstellationRecord } from './constellations';
import type { StarTypes } from './starTypes';

export interface Snapshot {
  text: string;
  starTypes: StarTypes;
  constellations: readonly ConstellationRecord[];
}

export interface SyncInput {
  remote: Snapshot | null; // 계정에 저장된 값. 저장한 적이 없으면 null
  local: Snapshot;
  owner: 'same' | 'other' | 'unknown'; // 이 브라우저의 글을 마지막으로 동기화한 계정: 지금 계정, 다른 계정, 동기화한 적 없음
  unsynced: boolean; // 아직 못 올린 변경이 있는지
  changed: boolean; // 이 브라우저가 마지막으로 맞춘 뒤 다른 기기나 탭에서 계정의 글을 바꿨는지
}

// pull: 계정의 글을 불러온다, push: 브라우저의 글을 올린다, ask: 사용자에게 묻는다
export type SyncAction = 'none' | 'pull' | 'push' | 'ask';

const isEmpty = ({ text, constellations }: Snapshot) => !text && !constellations.length;

// 저장소를 거치면 구성원 순서가 바뀔 수 있어, 이름과 구성원만 순서 없이 비교한다
const constellationKey = ({ constellations }: Snapshot) => JSON.stringify(
  constellations.map((c) => JSON.stringify([c.anchor, c.name, [...new Set([c.anchor, ...c.members])].sort()])).sort(),
);

const starTypesKey = ({ starTypes }: Snapshot) => JSON.stringify(starTypes.map((t) => JSON.stringify(t)).sort());

const isSame = (a: Snapshot, b: Snapshot) => a.text === b.text && starTypesKey(a) === starTypesKey(b) && constellationKey(a) === constellationKey(b);

export function decideSync({ remote, local, owner, unsynced, changed }: SyncInput): SyncAction {
  const account = remote ?? { text: '', starTypes: [], constellations: [] };
  if (isSame(account, local)) return 'none';
  if (isEmpty(local) && owner !== 'same') return 'pull';
  if (owner === 'same' && remote) {
    if (!unsynced) return 'pull';
    return changed ? 'ask' : 'push';
  }
  if (isEmpty(account) && owner !== 'other') return 'push';
  return 'ask';
}
