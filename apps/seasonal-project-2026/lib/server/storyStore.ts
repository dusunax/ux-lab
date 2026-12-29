// 이야기 그래프 저장소(서버 전용). 모델:
//   (:User {id, username, createdAt})-[:OWNS]->(:Story {id, title, text, starTypes, updatedAt, textVersion, constellationsVersion, aiReadings})
//   (:Story)-[:CONTAINS {idx}]->(:Sentence {id, idx, text, embedding, embeddedAs})-[:MENTIONS {surface, role}]->(:Entity {key, storyId, label, type, catalogId, month})
//   (:Story)-[:HAS_ENTITY]->(:Entity)-[:RELATES {type, predicate, sentenceId}]->(:Entity)
//   (:Story)-[:HAS_CONSTELLATION]->(:Constellation {key, id, name, createdAt})-[:ANCHORED_AT|HAS_MEMBER]->(:Entity)
// 함께 나온 말(공출현) 선은 저장하지 않는다. 같은 문장을 MENTIONS하는 두 개체를 세는 질의로 구한다.
// 그래프는 클라이언트가 보낸 것을 믿지 않고, 서버가 같은 규칙 엔진으로 원문을 다시 분석해 쓴다.
import { buildGraph, normalizeMentions, splitSentences } from '../analysis/graph';
import { rulesEngine } from '../analysis/engines/rules';
import type { RelationType } from '../analysis/types';
import type { ConstellationRecord } from '../model/constellations';
import { titleOrDefault } from '../model/storyTitle';
import { starTypesFromJson, type StarTypes } from '../model/starTypes';
import { catalogId } from '../sky/catalog';
import type { ManagedTransaction } from 'neo4j-driver';
import { loadReadingsJson, pruneReadings, storeReadingsJson } from './aiReadings';
import { read, write } from './neo4j';
import { lockUser, type SessionUser } from './userStore';
import type { SaveVersion } from './validate';

const MAX_STORIES = 30; // 한 사용자가 저장소를 다 채우지 못하게 한다
const PREDICATE: Record<RelationType, string> = { with: 'P710', at: 'P276', when: 'P585', cause: 'P828' };

// 앞부분은 늘 세션의 사용자라, 다른 사용자의 이야기 id를 보내도 그 이야기에 닿지 않는다
export const storyIdOf = (userId: string, story: string) => `${userId}:${story}`;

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

export interface StorySummary {
  id: string; // 저장소 id에서 사용자 id를 뺀 부분
  title: string;
}

export interface StoredStory extends StorySummary {
  text: string;
  starTypes: StarTypes;
  updatedAt: string;
}

export interface StoryText {
  title: string;
  text: string;
  starTypes: StarTypes;
}

// 저장할 때마다 바뀌는 값. 버전을 넣기 전에 저장했으면 ''
export interface Versions {
  story: string;
  constellations: string;
}

// changed: 다른 기기나 탭에서 바꾸거나 삭제한 뒤라 저장하지 않았다
export type SaveResult = 'saved' | 'changed' | 'signed-out';

// 이야기가 없으면 null
async function loadVersions(tx: ManagedTransaction, storyId: string): Promise<Versions | null> {
  const result = await tx.run(
    `MATCH (story:Story {id: $storyId})
     RETURN coalesce(story.textVersion, '') AS story, coalesce(story.constellationsVersion, '') AS constellations`,
    { storyId },
  );
  const row = result.records[0];
  return row ? { story: row.get('story'), constellations: row.get('constellations') } : null;
}

// wanted 이야기를 불러온다. 없으면 가장 최근에 고친 이야기, 이야기가 하나도 없으면 story가 null이다
export async function loadStory(userId: string, wanted: string | null): Promise<{
  stories: StorySummary[]; story: StoredStory | null; constellations: ConstellationRecord[]; versions: Versions;
}> {
  return read(async (tx) => {
    const list = await tx.run(
      'MATCH (:User {id: $userId})-[:OWNS]->(story:Story) RETURN story.id AS id, story.title AS title ORDER BY story.updatedAt DESC, story.id',
      { userId },
    );
    const stories = list.records.map((r) => ({ id: r.get('id').slice(userId.length + 1), title: titleOrDefault(r.get('title')) }));
    const current = stories.find((s) => s.id === wanted) ?? stories[0];
    const storyId = storyIdOf(userId, current?.id ?? '');
    // 읽는 사이 저장되면 옛 버전에 새 글이 붙도록 버전부터 읽는다. 반대면 바뀐 것을 놓친다
    const versions = (await loadVersions(tx, storyId)) ?? { story: '', constellations: '' };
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
      stories,
      story: row ? { ...current, text: row.get('text') ?? '', starTypes: starTypesFromJson(row.get('starTypes')), updatedAt: row.get('updatedAt') ?? '' } : null,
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

// 그 이야기의 문장·언급·관계를 지우고 다시 만든다. 내용이 같은 문장의 임베딩은 이어 쓴다. 별자리가 가리키는 개체는 남긴다.
async function writeText(tx: ManagedTransaction, storyId: string, { title, text, starTypes }: StoryText, version: string) {
  const data = analyzeForStore(text, starTypes);
  await tx.run(
    `MATCH (story:Story {id: $storyId})
     SET story.title = $title, story.text = $text, story.starTypes = $starTypes, story.updatedAt = $updatedAt, story.textVersion = $version`,
    { storyId, title, text, starTypes: JSON.stringify(starTypes), updatedAt: new Date().toISOString(), version },
  );
  const readings = await loadReadingsJson(tx, storyId);
  if (readings) await storeReadingsJson(tx, storyId, pruneReadings(readings, data.sentences.map((s) => s.text)));
  await tx.run('MATCH (:Story {id: $storyId})-[:HAS_ENTITY]->(:Entity)-[r:RELATES]->() DELETE r', { storyId });
  await tx.run(
    `MATCH (story:Story {id: $storyId})
     OPTIONAL MATCH (story)-[:CONTAINS]->(old:Sentence)
     WITH story, collect(old) AS olds,
       collect(CASE WHEN old.embedding IS NOT NULL THEN old {.text, .embedding, .embeddedAs} END) AS kept
     FOREACH (old IN olds | DETACH DELETE old)
     WITH story, kept
     UNWIND $sentences AS s
     CREATE (story)-[:CONTAINS {idx: toInteger(s.idx)}]->(n:Sentence {id: $storyId + '#' + toString(toInteger(s.idx)), idx: toInteger(s.idx), text: s.text})
     WITH n, head([k IN kept WHERE k.text = n.text]) AS same
     SET n.embedding = same.embedding, n.embeddedAs = same.embeddedAs`,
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
}

// 별자리는 통째로 바꿔 쓴다. 구성원 개체가 아직(또는 더는) 글에 없으면 이름만 가진 개체로 만들어 둔다.
async function writeConstellations(tx: ManagedTransaction, storyId: string, records: readonly ConstellationRecord[], version: string) {
  const rows = records.map((r) => ({
    id: r.id, name: r.name, createdAt: r.createdAt, anchor: r.anchor,
    members: [...new Set([r.anchor, ...r.members])],
  }));
  await tx.run(
    'MATCH (story:Story {id: $storyId}) SET story.updatedAt = $updatedAt, story.constellationsVersion = $version',
    { storyId, updatedAt: new Date().toISOString(), version },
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
}

// 저장은 이미 있는 이야기에만 한다. 없으면 만들지 않아, 삭제한 이야기가 열어 둔 화면의 저장으로 되살아나지 않는다
export async function saveStory(user: SessionUser, story: string, values: StoryText, { base, version }: SaveVersion): Promise<SaveResult> {
  const storyId = storyIdOf(user.id, story);
  return write(async (tx) => {
    if (!(await lockUser(tx, user))) return 'signed-out';
    const current = await loadVersions(tx, storyId);
    if (!current || !base.includes(current.story)) return 'changed';
    await writeText(tx, storyId, values, version);
    return 'saved';
  });
}

// 다른 기기에서 글을 바꿨을 때도 저장하지 않는다. 그 글에 이 화면의 별자리가 섞이지 않게 한다.
export async function saveConstellations(
  user: SessionUser, story: string, records: readonly ConstellationRecord[], { base, version }: SaveVersion,
): Promise<SaveResult> {
  const storyId = storyIdOf(user.id, story);
  return write(async (tx) => {
    if (!(await lockUser(tx, user))) return 'signed-out';
    const current = await loadVersions(tx, storyId);
    if (!current || !base.includes(current.story) || !base.includes(current.constellations)) return 'changed';
    await writeConstellations(tx, storyId, records, version);
    return 'saved';
  });
}

export async function createStory(
  user: SessionUser, story: string, values: StoryText, records: readonly ConstellationRecord[], version: string,
): Promise<'saved' | 'signed-out' | 'full'> {
  const storyId = storyIdOf(user.id, story);
  return write(async (tx) => {
    if (!(await lockUser(tx, user))) return 'signed-out';
    if ((await countStories(tx, user.id)) >= MAX_STORIES) return 'full';
    await tx.run('MATCH (u:User {id: $userId}) CREATE (u)-[:OWNS]->(:Story {id: $storyId})', { userId: user.id, storyId });
    await writeText(tx, storyId, values, version);
    await writeConstellations(tx, storyId, records, version);
    return 'saved';
  });
}

// 마지막 하나는 지우지 않는다. 이미 없으면 지운 것으로 본다
export async function deleteStory(user: SessionUser, story: string): Promise<'deleted' | 'signed-out' | 'last'> {
  const storyId = storyIdOf(user.id, story);
  return write(async (tx) => {
    if (!(await lockUser(tx, user))) return 'signed-out';
    if (!(await loadVersions(tx, storyId))) return 'deleted';
    if ((await countStories(tx, user.id)) < 2) return 'last';
    await tx.run('MATCH (:Story {id: $storyId})-[:CONTAINS|HAS_ENTITY|HAS_CONSTELLATION]->(n) DETACH DELETE n', { storyId });
    await tx.run('MATCH (story:Story {id: $storyId}) DETACH DELETE story', { storyId });
    return 'deleted';
  });
}

async function countStories(tx: ManagedTransaction, userId: string): Promise<number> {
  const result = await tx.run('MATCH (:User {id: $userId})-[:OWNS]->(story:Story) RETURN count(story) AS count', { userId });
  return result.records[0].get('count');
}
