// 이야기 그래프 저장소(서버 전용). 모델:
//   (:User {id, username, createdAt})-[:OWNS]->(:Story {id, year, text, starTypes, updatedAt, textVersion, constellationsVersion, aiReadings})
//   (:Story)-[:CONTAINS {idx}]->(:Sentence {id, idx, text})-[:MENTIONS {surface, role}]->(:Entity {key, storyId, label, type, catalogId, month})
//   (:Story)-[:HAS_ENTITY]->(:Entity)-[:RELATES {type, predicate, sentenceId}]->(:Entity)
//   (:Story)-[:HAS_CONSTELLATION]->(:Constellation {key, id, name, createdAt})-[:ANCHORED_AT|HAS_MEMBER]->(:Entity)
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

export const STORY_YEAR = '2026';
const PREDICATE: Record<RelationType, string> = { with: 'P710', at: 'P276', when: 'P585', cause: 'P828' };

export const storyIdOf = (userId: string) => `${userId}:${STORY_YEAR}`;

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

export interface StoredStory {
  text: string;
  starTypes: StarTypes;
  updatedAt: string;
}

// 저장할 때마다 바뀌는 값. 버전을 넣기 전에 저장했거나 저장한 적이 없으면 ''
export interface Versions {
  story: string;
  constellations: string;
}

// changed: 다른 기기나 탭에서 바꾼 뒤라 저장하지 않았다
export type SaveResult = 'saved' | 'changed' | 'signed-out';

async function loadVersions(tx: ManagedTransaction, storyId: string): Promise<Versions> {
  const result = await tx.run(
    `OPTIONAL MATCH (story:Story {id: $storyId})
     RETURN coalesce(story.textVersion, '') AS story, coalesce(story.constellationsVersion, '') AS constellations`,
    { storyId },
  );
  return { story: result.records[0].get('story'), constellations: result.records[0].get('constellations') };
}

export async function loadStory(userId: string): Promise<{
  story: StoredStory | null; constellations: ConstellationRecord[]; versions: Versions;
}> {
  const storyId = storyIdOf(userId);
  return read(async (tx) => {
    // 읽는 사이 저장되면 옛 버전에 새 글이 붙도록 버전부터 읽는다. 반대면 바뀐 것을 놓친다
    const versions = await loadVersions(tx, storyId);
    const story = await tx.run(
      'MATCH (:User {id: $userId})-[:OWNS]->(story:Story {id: $storyId}) RETURN story.text AS text, story.starTypes AS starTypes, story.updatedAt AS updatedAt',
      { userId, storyId },
    );
    const c = await tx.run(
      `MATCH (:User {id: $userId})-[:OWNS]->(:Story {id: $storyId})-[:HAS_CONSTELLATION]->(c:Constellation)
       OPTIONAL MATCH (c)-[:ANCHORED_AT]->(a:Entity)
       OPTIONAL MATCH (c)-[:HAS_MEMBER]->(m:Entity)
       RETURN c.id AS id, c.name AS name, c.createdAt AS createdAt, a.label AS anchor, collect(m.label) AS members
       ORDER BY c.createdAt`,
      { userId, storyId },
    );
    const row = story.records[0];
    return {
      story: row ? { text: row.get('text') ?? '', starTypes: starTypesFromJson(row.get('starTypes')), updatedAt: row.get('updatedAt') ?? '' } : null,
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

// 한 트랜잭션에서 그 이야기의 문장·언급·관계를 지우고 다시 만든다. 별자리가 가리키는 개체는 남긴다.
export async function saveStory(
  user: SessionUser, text: string, starTypes: StarTypes, { base, version }: SaveVersion,
): Promise<SaveResult> {
  const userId = user.id;
  const storyId = storyIdOf(userId);
  const data = analyzeForStore(text, starTypes);
  const updatedAt = new Date().toISOString();
  return write(async (tx) => {
    if (!(await lockUser(tx, user))) return 'signed-out';
    if (!base.includes((await loadVersions(tx, storyId)).story)) return 'changed';
    await tx.run(
      `MATCH (u:User {id: $userId})
       MERGE (story:Story {id: $storyId})
       SET story.year = $year, story.text = $text, story.starTypes = $starTypes, story.updatedAt = $updatedAt, story.textVersion = $version
       MERGE (u)-[:OWNS]->(story)`,
      { userId, storyId, year: STORY_YEAR, text, starTypes: JSON.stringify(starTypes), updatedAt, version },
    );
    const readings = await loadReadingsJson(tx, storyId);
    if (readings) await storeReadingsJson(tx, storyId, pruneReadings(readings, data.sentences.map((s) => s.text)));
    await tx.run('MATCH (:Story {id: $storyId})-[:CONTAINS]->(s:Sentence) DETACH DELETE s', { storyId });
    await tx.run('MATCH (:Story {id: $storyId})-[:HAS_ENTITY]->(:Entity)-[r:RELATES]->() DELETE r', { storyId });
    await tx.run(
      `MATCH (story:Story {id: $storyId})
       UNWIND $sentences AS s
       CREATE (story)-[:CONTAINS {idx: toInteger(s.idx)}]->(:Sentence {id: $storyId + '#' + toString(toInteger(s.idx)), idx: toInteger(s.idx), text: s.text})`,
      { storyId, sentences: data.sentences },
    );
    await tx.run(
      `MATCH (story:Story {id: $storyId})
       UNWIND $entities AS e
       MERGE (n:Entity {key: $storyId + '/' + e.label})
       SET n.storyId = $storyId, n.label = e.label, n.type = e.type, n.catalogId = e.catalogId, n.month = e.month
       MERGE (story)-[:HAS_ENTITY]->(n)`,
      { storyId, entities: data.entities },
    );
    await tx.run(
      `UNWIND $mentions AS m
       MATCH (s:Sentence {id: $storyId + '#' + toString(toInteger(m.idx))})
       MATCH (n:Entity {key: $storyId + '/' + m.label})
       CREATE (s)-[:MENTIONS {surface: m.surface, role: m.role}]->(n)`,
      { storyId, mentions: data.mentions },
    );
    await tx.run(
      `UNWIND $relations AS r
       MATCH (a:Entity {key: $storyId + '/' + r.from})
       MATCH (b:Entity {key: $storyId + '/' + r.to})
       CREATE (a)-[:RELATES {type: r.type, predicate: r.predicate, sentenceId: $storyId + '#' + toString(toInteger(r.idx))}]->(b)`,
      { storyId, relations: data.relations },
    );
    // 이제 어느 문장에도, 어느 별자리에도 없는 개체는 지운다
    await tx.run(
      `MATCH (:Story {id: $storyId})-[:HAS_ENTITY]->(n:Entity)
       WHERE NOT ()-[:MENTIONS]->(n) AND NOT ()-[:ANCHORED_AT|HAS_MEMBER]->(n)
       DETACH DELETE n`,
      { storyId },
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
  const storyId = storyIdOf(userId);
  const rows = records.map((r) => ({
    id: r.id, name: r.name, createdAt: r.createdAt, anchor: r.anchor,
    members: [...new Set([r.anchor, ...r.members])],
  }));
  return write(async (tx) => {
    if (!(await lockUser(tx, user))) return 'signed-out';
    const current = await loadVersions(tx, storyId);
    if (!base.includes(current.story) || !base.includes(current.constellations)) return 'changed';
    await tx.run(
      `MATCH (u:User {id: $userId})
       MERGE (story:Story {id: $storyId})
       ON CREATE SET story.year = $year, story.text = ''
       SET story.updatedAt = $updatedAt, story.constellationsVersion = $version
       MERGE (u)-[:OWNS]->(story)`,
      { userId, storyId, year: STORY_YEAR, updatedAt: new Date().toISOString(), version },
    );
    await tx.run('MATCH (:Story {id: $storyId})-[:HAS_CONSTELLATION]->(c:Constellation) DETACH DELETE c', { storyId });
    await tx.run(
      `MATCH (story:Story {id: $storyId})
       UNWIND $rows AS r
       CREATE (story)-[:HAS_CONSTELLATION]->(c:Constellation {key: $storyId + '/' + r.id, id: r.id, name: r.name, createdAt: r.createdAt})
       WITH story, c, r
       MERGE (a:Entity {key: $storyId + '/' + r.anchor})
       ON CREATE SET a.storyId = $storyId, a.label = r.anchor
       MERGE (story)-[:HAS_ENTITY]->(a)
       CREATE (c)-[:ANCHORED_AT]->(a)
       WITH story, c, r
       UNWIND r.members AS label
       MERGE (m:Entity {key: $storyId + '/' + label})
       ON CREATE SET m.storyId = $storyId, m.label = label
       MERGE (story)-[:HAS_ENTITY]->(m)
       CREATE (c)-[:HAS_MEMBER]->(m)`,
      { storyId, rows },
    );
    // 별자리에서 빠졌고 글에도 없는 개체는 지운다
    await tx.run(
      `MATCH (:Story {id: $storyId})-[:HAS_ENTITY]->(n:Entity)
       WHERE NOT ()-[:MENTIONS]->(n) AND NOT ()-[:ANCHORED_AT|HAS_MEMBER]->(n)
       DETACH DELETE n`,
      { storyId },
    );
    return 'saved';
  });
}
