// Neo4j 연결(서버 전용). Route Handler에서만 import한다. 접속 정보는 서버 환경변수로만 받는다.
// 세 값(NEO4J_URI·NEO4J_USERNAME·NEO4J_PASSWORD)이 모두 있을 때만 켜지고, 없으면 앱은 브라우저 저장만 쓴다.
// 로컬 Docker(bolt://)와 AuraDB 같은 원격 저장소(neo4j+s://)를 같은 코드로 쓴다. NEO4J_DATABASE는 있을 때만 쓴다.
import neo4j, { type Driver, type ManagedTransaction } from 'neo4j-driver';

// 개발 중 핫 리로드로 모듈이 다시 실행돼도 연결을 하나만 쓴다.
// .env.local을 고치면 dev 서버가 환경변수를 다시 읽으므로, 접속 정보가 바뀌면 연결을 새로 만든다
const cache = globalThis as { seasonalNeo4jConn?: { driver: Driver; key: string } };
let schemaReady: Promise<void> | null = null;

export function neo4jEnabled(): boolean {
  return Boolean(process.env.NEO4J_URI && process.env.NEO4J_USERNAME && process.env.NEO4J_PASSWORD);
}

function getDriver(): Driver {
  const { NEO4J_URI: uri, NEO4J_USERNAME: username, NEO4J_PASSWORD: password, NEO4J_DATABASE: database } = process.env;
  // 데이터베이스만 바뀌어도 그쪽에 유일 제약을 다시 만들도록 함께 가린다
  const key = `${uri}\n${username}\n${password}\n${database ?? ''}`;
  if (cache.seasonalNeo4jConn?.key !== key) {
    void cache.seasonalNeo4jConn?.driver.close();
    schemaReady = null;
    const driver = neo4j.driver(
      uri!,
      neo4j.auth.basic(username!, password!),
      // 꺼져 있으면 오래 붙잡지 않고 실패해, 화면은 브라우저 저장만으로 계속 돈다. 원격(Aura) 첫 연결이 2초 남짓 걸려 연결 대기는 5초로 둔다
      { disableLosslessIntegers: true, connectionTimeout: 5000, connectionAcquisitionTimeout: 5000, maxTransactionRetryTime: 3000 },
    );
    cache.seasonalNeo4jConn = { driver, key };
  }
  return cache.seasonalNeo4jConn.driver;
}

function openSession(defaultAccessMode?: 'READ' | 'WRITE') {
  const database = process.env.NEO4J_DATABASE || undefined;
  return getDriver().session({ database, defaultAccessMode });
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
  getDriver(); // 접속 정보가 바뀌었으면 여기서 연결을 새로 만들고 schemaReady를 비워, 이번 요청부터 제약을 만든다
  schemaReady ??= (async () => {
    const session = openSession();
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
  const session = openSession(neo4j.session.READ);
  try {
    return await session.executeRead(work);
  } finally {
    await session.close();
  }
}

export async function write<T>(work: (tx: ManagedTransaction) => Promise<T>): Promise<T> {
  await ensureSchema();
  const session = openSession(neo4j.session.WRITE);
  try {
    return await session.executeWrite(work);
  } finally {
    await session.close();
  }
}
