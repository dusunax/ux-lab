// 사용자 정보 저장소(서버 전용). (:User {id, username})
import { createHash } from 'node:crypto';
import { read, write } from './neo4j';

// Google에서 이름을 받지 않아 처음 이름은 계정 id로 만든다. 같은 계정은 늘 같은 이름이라 동시에 만들어도 어긋나지 않는다
export function defaultUsername(userId: string): string {
  const number = createHash('sha256').update(userId).digest().readUInt32BE(0) % 10000;
  return `별지기 ${String(number).padStart(4, '0')}`;
}

// 저장된 이름을 읽는다. 처음 로그인했거나 이름이 생기기 전에 가입했으면 만들어 저장한다
export async function ensureUsername(userId: string): Promise<string> {
  const saved = await read(async (tx) => {
    const result = await tx.run('MATCH (u:User {id: $userId}) RETURN u.username AS username', { userId });
    return result.records[0]?.get('username') as string | null | undefined;
  });
  if (saved) return saved;
  return write(async (tx) => {
    const result = await tx.run(
      'MERGE (u:User {id: $userId}) SET u.username = coalesce(u.username, $username) RETURN u.username AS username',
      { userId, username: defaultUsername(userId) },
    );
    return result.records[0].get('username') as string;
  });
}

export async function saveUsername(userId: string, username: string): Promise<void> {
  await write((tx) => tx.run('MERGE (u:User {id: $userId}) SET u.username = $username', { userId, username }));
}
