// 사용자 정보 저장소(서버 전용). (:User {id, username, createdAt})
// 사용자는 로그인할 때만 만든다. 저장 요청은 이미 있는 사용자만 받아, 삭제한 계정이 다른 탭이나 기기의 저장으로 되살아나지 않게 한다.
import { createHash } from 'node:crypto';
import type { ManagedTransaction } from 'neo4j-driver';
import { read, write } from './neo4j';

export interface SessionUser {
  id: string;
  since: number; // 이 세션으로 로그인한 때. 이 값을 넣기 전에 만든 세션은 0
}

// 이 세션이 쓸 수 있는 사용자. 삭제한 뒤 다시 가입한 계정에는 삭제 전에 로그인한 세션이 맞지 않는다.
// createdAt이 없는 사용자는 이 값을 넣기 전에 가입했다
export const OWN_USER = 'MATCH (u:User {id: $userId}) WHERE coalesce(u.createdAt, 0) <= $since';

// Google에서 이름을 받지 않아 처음 이름은 계정 id로 만든다. 같은 계정은 늘 같은 이름이라 동시에 만들어도 어긋나지 않는다
export function defaultUsername(userId: string): string {
  const number = createHash('sha256').update(userId).digest().readUInt32BE(0) % 10000;
  return `별지기 ${String(number).padStart(4, '0')}`;
}

export async function createUser({ id, since }: SessionUser): Promise<void> {
  await write((tx) => tx.run(
    `MERGE (u:User {id: $userId})
     ON CREATE SET u.createdAt = $since
     SET u.username = coalesce(u.username, $username)`,
    { userId: id, since, username: defaultUsername(id) },
  ));
}

// 저장된 이름. 이 세션이 쓸 수 있는 사용자가 없으면 null
export async function loadUsername({ id, since }: SessionUser): Promise<string | null> {
  return read(async (tx) => {
    const result = await tx.run(`${OWN_USER} RETURN u.username AS username`, { userId: id, since });
    return result.records.length ? result.records[0].get('username') ?? defaultUsername(id) : null;
  });
}

// 쓰기 트랜잭션의 첫 단계. 같은 사용자의 저장과 삭제를 차례로 처리하게 잠그고, 쓸 수 있는 사용자인지 돌려준다
export async function lockUser(tx: ManagedTransaction, { id, since }: SessionUser): Promise<boolean> {
  const result = await tx.run(`${OWN_USER} SET u.id = u.id RETURN u.id`, { userId: id, since });
  return result.records.length > 0;
}

export async function saveUsername(user: SessionUser, username: string): Promise<boolean> {
  return write(async (tx) => {
    if (!(await lockUser(tx, user))) return false;
    await tx.run('MATCH (u:User {id: $userId}) SET u.username = $username', { userId: user.id, username });
    return true;
  });
}

// 사용자와 그 이야기, 문장, 별, 별자리를 모두 지운다
export async function deleteUser(user: SessionUser): Promise<boolean> {
  return write(async (tx) => {
    if (!(await lockUser(tx, user))) return false;
    await tx.run(
      'MATCH (:User {id: $userId})-[:OWNS]->(:Story)-[:CONTAINS|HAS_ENTITY|HAS_CONSTELLATION]->(n) DETACH DELETE n',
      { userId: user.id },
    );
    await tx.run('MATCH (u:User {id: $userId}) OPTIONAL MATCH (u)-[:OWNS]->(story:Story) DETACH DELETE story, u', { userId: user.id });
    return true;
  });
}
