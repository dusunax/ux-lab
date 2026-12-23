// Neo4j 연결(서버 전용). Route Handler에서만 import한다. 접속 정보는 서버 환경변수로만 받는다.
// 세 값(NEO4J_URI·NEO4J_USERNAME·NEO4J_PASSWORD)이 모두 있을 때만 켜지고, 없으면 앱은 브라우저 저장만 쓴다.
import neo4j, { type Driver, type ManagedTransaction } from 'neo4j-driver';

// 개발 중 핫 리로드로 모듈이 다시 실행돼도 연결을 하나만 쓴다
const cache = globalThis as { seasonalNeo4j?: Driver };
let schemaReady: Promise<void> | null = null;

export function neo4jEnabled(): boolean {
  return Boolean(process.env.NEO4J_URI && process.env.NEO4J_USERNAME && process.env.NEO4J_PASSWORD);
}

function getDriver(): Driver {
  if (!cache.seasonalNeo4j) {
    cache.seasonalNeo4j = neo4j.driver(
      process.env.NEO4J_URI!,
      neo4j.auth.basic(process.env.NEO4J_USERNAME!, process.env.NEO4J_PASSWORD!),
      // 꺼져 있으면 오래 붙잡지 않고 바로 실패해, 화면은 브라우저 저장만으로 계속 돈다
      { disableLosslessIntegers: true, connectionTimeout: 3000, connectionAcquisitionTimeout: 5000, maxTransactionRetryTime: 3000 },
    );
  }
  return cache.seasonalNeo4j;
}

// 유일 제약은 처음 한 번만 만든다. Community 판에서도 되는 단일 속성 제약만 쓴다
const SCHEMA = [
  'CREATE CONSTRAINT user_id IF NOT EXISTS FOR (u:User) REQUIRE u.id IS UNIQUE',
  'CREATE CONSTRAINT journal_id IF NOT EXISTS FOR (j:Journal) REQUIRE j.id IS UNIQUE',
  'CREATE CONSTRAINT sentence_id IF NOT EXISTS FOR (s:Sentence) REQUIRE s.id IS UNIQUE',
  'CREATE CONSTRAINT entity_key IF NOT EXISTS FOR (e:Entity) REQUIRE e.key IS UNIQUE',
  // 별자리 id는 브라우저가 만든 값이라, 다른 일지의 id와 겹쳐도 서로 막지 않게 일지 id를 붙인 key로 가린다
  'CREATE CONSTRAINT constellation_key IF NOT EXISTS FOR (c:Constellation) REQUIRE c.key IS UNIQUE',
];

function ensureSchema(): Promise<void> {
  schemaReady ??= (async () => {
    const session = getDriver().session();
    try {
      for (const statement of SCHEMA) await session.run(statement);
    } finally {
      await session.close();
    }
  })().catch((error) => {
    schemaReady = null; // 다음 요청에서 다시 시도한다
    throw error;
  });
  return schemaReady;
}

export async function read<T>(work: (tx: ManagedTransaction) => Promise<T>): Promise<T> {
  await ensureSchema();
  const session = getDriver().session({ defaultAccessMode: neo4j.session.READ });
  try {
    return await session.executeRead(work);
  } finally {
    await session.close();
  }
}

export async function write<T>(work: (tx: ManagedTransaction) => Promise<T>): Promise<T> {
  await ensureSchema();
  const session = getDriver().session({ defaultAccessMode: neo4j.session.WRITE });
  try {
    return await session.executeWrite(work);
  } finally {
    await session.close();
  }
}
