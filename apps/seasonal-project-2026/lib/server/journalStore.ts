// 일지 그래프 저장소(서버 전용). 모델:
//   (:User {id, username, createdAt})-[:OWNS]->(:Journal {id, year, text, starTypes, updatedAt, textVersion, constellationsVersion, aiReadings})
//   (:Journal)-[:CONTAINS {idx}]->(:Sentence {id, idx, text})-[:MENTIONS {surface, role}]->(:Entity {key, journalId, label, type, catalogId, month})
//   (:Journal)-[:HAS_ENTITY]->(:Entity)-[:RELATES {type, predicate, sentenceId}]->(:Entity)
//   (:Journal)-[:HAS_CONSTELLATION]->(:Constellation {key, id, name, createdAt})-[:ANCHORED_AT|HAS_MEMBER]->(:Entity)
// 함께 나온 말(공출현) 선은 저장하지 않는다. 같은 문장을 MENTIONS하는 두 개체를 세는 질의로 구한다.
// 그래프는 클라이언트가 보낸 것을 믿지 않고, 서버가 같은 규칙 엔진으로 원문을 다시 분석해 쓴다.
import { buildGraph, normalizeMentions, splitSentences } from '../analysis/graph';
import { rulesEngine } from '../analysis/engines/rules';
import type { RelationType } from '../analysis/types';
import type { ConstellationRecord } from '../model/constellations';
import { starTypesFromJson, type StarTypes } from '../model/starTypes';
import { catalogId } from '../sky/catalog';
import type { ManagedTransaction } from 'neo4j-driver';
import { loadReadingsJson, pruneReadings, storeReadingsJson } from './aiReadings';
import { read, write } from './neo4j';
import { lockUser, type SessionUser } from './userStore';
import type { SaveVersion } from './validate';

export const JOURNAL_YEAR = '2026';
const PREDICATE: Record<RelationType, string> = { with: 'P710', at: 'P276', when: 'P585', cause: 'P828' };

export const journalIdOf = (userId: string) => `${userId}:${JOURNAL_YEAR}`;

// 원문 → 저장할 문장·개체·언급·관계. 화면과 같은 규칙(별 개수 제한 포함)을 따른다
export function analyzeForStore(text: string, starTypes: StarTypes = []) {
  const sentences = splitSentences(text);
  const mentions = normalizeMentions(rulesEngine.analyze(sentences), sentences);
  const graph = buildGraph(sentences, mentions, new Map(starTypes));
  const kept = new Map(graph.nodes.map((n) => [n.id, n]));
  const entities = graph.nodes.map((n) => ({
    label: n.id, type: n.type, catalogId: catalogId(n.label), month: n.month ?? null,
  }));
  const mentionRows = mentions.flatMap((list, idx) => list
    .filter((m) => kept.has(m.label))
    .map((m) => ({ idx, label: m.label, surface: m.surface ?? m.label, role: m.role ?? null })));
  // 관계의 근거 문장: 두 말이 함께 나온 첫 문장
  const relations = graph.edges.flatMap((e) => e.relations.map((r) => {
    const from = kept.get(r.from)!;
    const to = kept.get(r.to)!;
    const shared = [...from.sentences].filter((i) => to.sentences.has(i));
    return { from: r.from, to: r.to, type: r.type, predicate: PREDICATE[r.type], idx: Math.min(...shared) };
  }));
  return { sentences: sentences.map((t, idx) => ({ idx, text: t })), entities, mentions: mentionRows, relations };
}

export interface StoredJournal {
  text: string;
  starTypes: StarTypes;
  updatedAt: string;
}

// 저장할 때마다 바뀌는 값. 버전을 넣기 전에 저장했거나 저장한 적이 없으면 ''
export interface Versions {
  journal: string;
  constellations: string;
}

// changed: 다른 기기나 탭에서 바꾼 뒤라 저장하지 않았다
export type SaveResult = 'saved' | 'changed' | 'signed-out';

async function loadVersions(tx: ManagedTransaction, journalId: string): Promise<Versions> {
  const result = await tx.run(
    `OPTIONAL MATCH (j:Journal {id: $journalId})
     RETURN coalesce(j.textVersion, '') AS journal, coalesce(j.constellationsVersion, '') AS constellations`,
    { journalId },
  );
  return { journal: result.records[0].get('journal'), constellations: result.records[0].get('constellations') };
}

export async function loadJournal(userId: string): Promise<{
  journal: StoredJournal | null; constellations: ConstellationRecord[]; versions: Versions;
}> {
  const journalId = journalIdOf(userId);
  return read(async (tx) => {
    // 읽는 사이 저장되면 옛 버전에 새 글이 붙도록 버전부터 읽는다. 반대면 바뀐 것을 놓친다
    const versions = await loadVersions(tx, journalId);
    const j = await tx.run(
      'MATCH (:User {id: $userId})-[:OWNS]->(j:Journal {id: $journalId}) RETURN j.text AS text, j.starTypes AS starTypes, j.updatedAt AS updatedAt',
      { userId, journalId },
    );
    const c = await tx.run(
      `MATCH (:User {id: $userId})-[:OWNS]->(:Journal {id: $journalId})-[:HAS_CONSTELLATION]->(c:Constellation)
       OPTIONAL MATCH (c)-[:ANCHORED_AT]->(a:Entity)
       OPTIONAL MATCH (c)-[:HAS_MEMBER]->(m:Entity)
       RETURN c.id AS id, c.name AS name, c.createdAt AS createdAt, a.label AS anchor, collect(m.label) AS members
       ORDER BY c.createdAt`,
      { userId, journalId },
    );
    const row = j.records[0];
    return {
      journal: row ? { text: row.get('text') ?? '', starTypes: starTypesFromJson(row.get('starTypes')), updatedAt: row.get('updatedAt') ?? '' } : null,
      constellations: c.records
        .filter((r) => r.get('anchor'))
        .map((r) => ({
          id: r.get('id'), kind: 'constellation' as const, name: r.get('name'),
          anchor: r.get('anchor'), members: r.get('members'), createdAt: r.get('createdAt') ?? '',
        })),
      versions,
    };
  });
}

// 한 트랜잭션에서 그 일지의 문장·언급·관계를 지우고 다시 만든다. 별자리가 가리키는 개체는 남긴다.
export async function saveJournal(
  user: SessionUser, text: string, starTypes: StarTypes, { base, version }: SaveVersion,
): Promise<SaveResult> {
  const userId = user.id;
  const journalId = journalIdOf(userId);
  const data = analyzeForStore(text, starTypes);
  const updatedAt = new Date().toISOString();
  return write(async (tx) => {
    if (!(await lockUser(tx, user))) return 'signed-out';
    if (!base.includes((await loadVersions(tx, journalId)).journal)) return 'changed';
    await tx.run(
      `MATCH (u:User {id: $userId})
       MERGE (j:Journal {id: $journalId})
       SET j.year = $year, j.text = $text, j.starTypes = $starTypes, j.updatedAt = $updatedAt, j.textVersion = $version
       MERGE (u)-[:OWNS]->(j)`,
      { userId, journalId, year: JOURNAL_YEAR, text, starTypes: JSON.stringify(starTypes), updatedAt, version },
    );
    const readings = await loadReadingsJson(tx, journalId);
    if (readings) await storeReadingsJson(tx, journalId, pruneReadings(readings, data.sentences.map((s) => s.text)));
    await tx.run('MATCH (:Journal {id: $journalId})-[:CONTAINS]->(s:Sentence) DETACH DELETE s', { journalId });
    await tx.run('MATCH (:Journal {id: $journalId})-[:HAS_ENTITY]->(:Entity)-[r:RELATES]->() DELETE r', { journalId });
    await tx.run(
      `MATCH (j:Journal {id: $journalId})
       UNWIND $sentences AS s
       CREATE (j)-[:CONTAINS {idx: toInteger(s.idx)}]->(:Sentence {id: $journalId + '#' + toString(toInteger(s.idx)), idx: toInteger(s.idx), text: s.text})`,
      { journalId, sentences: data.sentences },
    );
    await tx.run(
      `MATCH (j:Journal {id: $journalId})
       UNWIND $entities AS e
       MERGE (n:Entity {key: $journalId + '/' + e.label})
       SET n.journalId = $journalId, n.label = e.label, n.type = e.type, n.catalogId = e.catalogId, n.month = e.month
       MERGE (j)-[:HAS_ENTITY]->(n)`,
      { journalId, entities: data.entities },
    );
    await tx.run(
      `UNWIND $mentions AS m
       MATCH (s:Sentence {id: $journalId + '#' + toString(toInteger(m.idx))})
       MATCH (n:Entity {key: $journalId + '/' + m.label})
       CREATE (s)-[:MENTIONS {surface: m.surface, role: m.role}]->(n)`,
      { journalId, mentions: data.mentions },
    );
    await tx.run(
      `UNWIND $relations AS r
       MATCH (a:Entity {key: $journalId + '/' + r.from})
       MATCH (b:Entity {key: $journalId + '/' + r.to})
       CREATE (a)-[:RELATES {type: r.type, predicate: r.predicate, sentenceId: $journalId + '#' + toString(toInteger(r.idx))}]->(b)`,
      { journalId, relations: data.relations },
    );
    // 이제 어느 문장에도, 어느 별자리에도 없는 개체는 지운다
    await tx.run(
      `MATCH (:Journal {id: $journalId})-[:HAS_ENTITY]->(n:Entity)
       WHERE NOT ()-[:MENTIONS]->(n) AND NOT ()-[:ANCHORED_AT|HAS_MEMBER]->(n)
       DETACH DELETE n`,
      { journalId },
    );
    return 'saved';
  });
}

// 별자리는 통째로 바꿔 쓴다. 구성원 개체가 아직(또는 더는) 글에 없으면 이름만 가진 개체로 만들어 둔다.
// 다른 기기에서 글을 바꿨을 때도 저장하지 않는다. 그 글에 이 화면의 별자리가 섞이지 않게 한다.
export async function saveConstellations(
  user: SessionUser, records: readonly ConstellationRecord[], { base, version }: SaveVersion,
): Promise<SaveResult> {
  const userId = user.id;
  const journalId = journalIdOf(userId);
  const rows = records.map((r) => ({
    id: r.id, name: r.name, createdAt: r.createdAt, anchor: r.anchor,
    members: [...new Set([r.anchor, ...r.members])],
  }));
  return write(async (tx) => {
    if (!(await lockUser(tx, user))) return 'signed-out';
    const current = await loadVersions(tx, journalId);
    if (!base.includes(current.journal) || !base.includes(current.constellations)) return 'changed';
    await tx.run(
      `MATCH (u:User {id: $userId})
       MERGE (j:Journal {id: $journalId})
       ON CREATE SET j.year = $year, j.text = ''
       SET j.updatedAt = $updatedAt, j.constellationsVersion = $version
       MERGE (u)-[:OWNS]->(j)`,
      { userId, journalId, year: JOURNAL_YEAR, updatedAt: new Date().toISOString(), version },
    );
    await tx.run('MATCH (:Journal {id: $journalId})-[:HAS_CONSTELLATION]->(c:Constellation) DETACH DELETE c', { journalId });
    await tx.run(
      `MATCH (j:Journal {id: $journalId})
       UNWIND $rows AS r
       CREATE (j)-[:HAS_CONSTELLATION]->(c:Constellation {key: $journalId + '/' + r.id, id: r.id, name: r.name, createdAt: r.createdAt})
       WITH j, c, r
       MERGE (a:Entity {key: $journalId + '/' + r.anchor})
       ON CREATE SET a.journalId = $journalId, a.label = r.anchor
       MERGE (j)-[:HAS_ENTITY]->(a)
       CREATE (c)-[:ANCHORED_AT]->(a)
       WITH j, c, r
       UNWIND r.members AS label
       MERGE (m:Entity {key: $journalId + '/' + label})
       ON CREATE SET m.journalId = $journalId, m.label = label
       MERGE (j)-[:HAS_ENTITY]->(m)
       CREATE (c)-[:HAS_MEMBER]->(m)`,
      { journalId, rows },
    );
    // 별자리에서 빠졌고 글에도 없는 개체는 지운다
    await tx.run(
      `MATCH (:Journal {id: $journalId})-[:HAS_ENTITY]->(n:Entity)
       WHERE NOT ()-[:MENTIONS]->(n) AND NOT ()-[:ANCHORED_AT|HAS_MEMBER]->(n)
       DETACH DELETE n`,
      { journalId },
    );
    return 'saved';
  });
}
