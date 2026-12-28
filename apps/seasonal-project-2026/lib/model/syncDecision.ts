// 로그인한 뒤 계정의 글과 이 브라우저의 글 중 무엇을 남길지 정한다.
import type { ConstellationRecord } from './constellations';
import type { StarTypes } from './starTypes';

export interface Snapshot {
  title: string;
  text: string;
  starTypes: StarTypes;
  constellations: readonly ConstellationRecord[];
}

export interface SyncInput {
  remote: Snapshot | null; // 계정의 이야기. 이 브라우저에서 쓰던 이야기, 없으면 가장 최근 이야기. 이야기가 하나도 없으면 null
  local: Snapshot;
  owner: 'same' | 'other' | 'unknown'; // 이 브라우저의 글을 마지막으로 동기화한 계정: 지금 계정, 다른 계정, 동기화한 적 없음
  unsynced: boolean; // 아직 못 올린 변경이 있는지
  changed: boolean; // 이 브라우저가 마지막으로 맞춘 뒤 다른 기기나 탭에서 계정의 글을 바꿨는지
  deleted?: boolean; // 이 브라우저에서 쓰던 이야기가 계정에서 삭제돼, remote가 다른 이야기인지
}

// pull: 계정의 글을 불러온다, push: 브라우저의 글을 그 이야기에 올린다, add: 브라우저의 글을 새 이야기로 더한다,
// ask: 어느 글을 남길지 묻는다, ask-add: 새 이야기로 더할지 지울지 묻는다
export type SyncAction = 'none' | 'pull' | 'push' | 'add' | 'ask' | 'ask-add';

const isEmpty = ({ text, constellations }: Snapshot) => !text && !constellations.length;

// 저장소를 거치면 구성원 순서가 바뀔 수 있어, 이름과 구성원만 순서 없이 비교한다
const constellationKey = ({ constellations }: Snapshot) => JSON.stringify(
  constellations.map((c) => JSON.stringify([c.anchor, c.name, [...new Set([c.anchor, ...c.members])].sort()])).sort(),
);

const starTypesKey = ({ starTypes }: Snapshot) => JSON.stringify(starTypes.map((t) => JSON.stringify(t)).sort());

const isSame = (a: Snapshot, b: Snapshot) => a.text === b.text && starTypesKey(a) === starTypesKey(b) && constellationKey(a) === constellationKey(b);

export function decideSync({ remote, local, owner, unsynced, changed, deleted = false }: SyncInput): SyncAction {
  if (!remote) return owner === 'other' && !isEmpty(local) ? 'ask-add' : 'add';
  const sameStory = owner === 'same' && !deleted;
  if (isSame(remote, local) && (!sameStory || remote.title === local.title)) return 'none';
  if (sameStory) {
    // 전에는 제목을 브라우저에만 두어, 못 올린 표시 없이 제목만 다를 수 있다
    if (!unsynced) return isSame(remote, local) && !changed ? 'push' : 'pull';
    return changed ? 'ask' : 'push';
  }
  if (isEmpty(local) || (deleted && !unsynced)) return 'pull';
  if (owner !== 'unknown') return 'ask-add';
  return isEmpty(remote) ? 'push' : 'add';
}
