// 뜻이 비슷한 문장 찾기(서버 전용). 모델과 기준값을 고른 방법은 docs/semantic-search에 있다.
//   (:User {searchDate, searches})  오늘 검색한 횟수
import type { Mention } from '../analysis/types';
import { parseReadings } from './aiReadings';
import { isAiOn, koreaDate, takeQuota } from './aiUsage';
import { callOpenRouter, embed, embedInput, embedStories } from './embeddings';
import { read, write } from './neo4j';
import { lockUser, type SessionUser } from './userStore';

const RERANK_MODEL = 'cohere/rerank-5-pro';
const CANDIDATES = 20;
const RESULTS = 8;
const MIN_SCORE = 0.07; // 1위가 이보다 낮으면 찾는 내용이 없는 것으로 본다
const MIN_OF_TOP = 0.7; // 질문마다 점수의 크기가 달라 1위와 견줘 거른다
const DAILY_SEARCHES = 100;
const EXAMPLES = 3;
const ALIKE = 3;
const MIN_ALIKE = 0.3; // 결과가 비더라도 엉뚱한 문장을 덜 보여 주려고 높게 잡는다
const ALIKE_SENTENCES = 3000;

export interface Memory {
  story: string;
  title: string;
  text: string;
  emotions: string[];
}

const emotionsOf = (mentions: Mention[] = []) => [...new Set(mentions.filter((m) => m.type === 'emotion').map((m) => m.label))];

export async function rankMemories(query: string, found: (Memory & { input: string })[]): Promise<Memory[]> {
  if (!found.length) return [];
  const { results } = await callOpenRouter('rerank', { model: RERANK_MODEL, query, documents: found.map((f) => f.input) });
  const ranked = (results as { index: number; relevance_score: number }[]).sort((a, b) => b.relevance_score - a.relevance_score);
  const top = ranked[0]?.relevance_score;
  if (!(top >= MIN_SCORE)) return [];
  return ranked.filter((r) => r.relevance_score >= top * MIN_OF_TOP).slice(0, RESULTS).map(({ index }) => {
    const { story, title, text, emotions } = found[index];
    return { story, title, text, emotions };
  });
}

// 임베딩은 서로 다 비슷하게 나와, 모든 문장의 평균을 빼야 무엇이 더 가까운지 드러난다
export function closestTo(target: number, vectors: number[][]): number[] {
  const mean = vectors[target].map((_, d) => vectors.reduce((sum, v) => sum + v[d], 0) / vectors.length);
  const centered = vectors.map((v) => v.map((x, d) => x - mean[d]));
  const dot = (a: number[], b: number[]) => a.reduce((sum, x, d) => sum + x * b[d], 0);
  const cosine = (v: number[]) => dot(centered[target], v) / Math.sqrt(dot(centered[target], centered[target]) * dot(v, v));
  return centered
    .map((v, index) => ({ index, score: cosine(v) }))
    .filter(({ index, score }) => index !== target && score >= MIN_ALIKE)
    .sort((a, b) => b.score - a.score)
    .slice(0, ALIKE)
    .map(({ index }) => index);
}

async function takeSearch(user: SessionUser): Promise<'ok' | 'signed-out' | 'off' | 'limit'> {
  const today = koreaDate();
  return write(async (tx) => {
    if (!(await lockUser(tx, user))) return 'signed-out';
    if (!(await isAiOn(tx, user.id))) return 'off';
    const result = await tx.run('MATCH (u:User {id: $userId}) RETURN u.searchDate AS date, coalesce(u.searches, 0) AS searches', { userId: user.id });
    const { granted, used } = takeQuota(result.records[0].get('date'), result.records[0].get('searches'), today, 1, DAILY_SEARCHES);
    if (!granted) return 'limit';
    await tx.run('MATCH (u:User {id: $userId}) SET u.searchDate = $today, u.searches = toInteger($used)', { userId: user.id, today, used });
    return 'ok';
  });
}

// limited는 하루 한도 때문에 아직 찾을 수 없는 문장이 있다는 뜻이다
export async function searchMemories(
  user: SessionUser, query: string, readingsVersion: string,
): Promise<{ results: Memory[]; limited: boolean } | 'signed-out' | 'off' | 'limit'> {
  const taken = await takeSearch(user);
  if (taken !== 'ok') return taken;
  const [embedded, [vector]] = await Promise.all([embedStories(user, readingsVersion), embed([query], 'search_query')]);
  if (!embedded) return 'signed-out';
  if (embedded === 'off') return 'off';
  const near = await read((tx) => tx.run(
    `MATCH (:User {id: $userId})-[:OWNS]->(story:Story)-[:CONTAINS]->(s:Sentence)
     WHERE s.embedding IS NOT NULL
     WITH story, s.text AS text, max(vector.similarity.cosine(s.embedding, $vector)) AS score
     ORDER BY score DESC LIMIT ${CANDIDATES}
     RETURN story.id AS id, story.title AS title, story.aiReadings AS readings, collect(text) AS texts`,
    { userId: user.id, vector },
  ));
  const found = near.records.flatMap((r) => {
    const readings = parseReadings(r.get('readings'), readingsVersion);
    return (r.get('texts') as string[]).map((text) => ({
      story: r.get('id').slice(user.id.length + 1),
      title: r.get('title'),
      text,
      emotions: emotionsOf(readings.get(text)),
      input: embedInput(text, readings.get(text)),
    }));
  });
  return { results: await rankMemories(query, found), limited: embedded.limited };
}

// 별이 나온 문장과 가까운 다른 문장. 저장한 임베딩끼리 견주므로 이미 보낸 문장을 다시 보내지 않고, 검색 횟수도 쓰지 않는다
export async function alikeMemories(
  user: SessionUser, from: { story: string; text: string }, readingsVersion: string,
): Promise<{ results: Memory[]; limited: boolean } | 'signed-out' | 'off'> {
  const embedded = await embedStories(user, readingsVersion);
  if (!embedded) return 'signed-out';
  if (embedded === 'off') return 'off';
  const storyId = `${user.id}:${from.story}`;
  // shortcut: 문장을 모두 가져와 견준다. ALIKE_SENTENCES보다 많이 쓰는 사용자가 생기면 평균을 저장해 두고 DB에서 고른다
  const [stories, sentences] = await read(async (tx) => [
    await tx.run('MATCH (:User {id: $userId})-[:OWNS]->(story:Story) RETURN story.id AS id, story.title AS title, story.aiReadings AS readings', { userId: user.id }),
    await tx.run(
      `MATCH (:User {id: $userId})-[:OWNS]->(story:Story)-[:CONTAINS]->(s:Sentence)
       WHERE s.embedding IS NOT NULL
       RETURN story.id AS id, s.text AS text, s.embedding AS embedding
       ORDER BY story.id = $storyId DESC, story.updatedAt DESC LIMIT ${ALIKE_SENTENCES}`,
      { userId: user.id, storyId },
    ),
  ]);
  const about = new Map(stories.records.map((r) => [r.get('id'), { title: r.get('title'), readings: parseReadings(r.get('readings'), readingsVersion) }]));
  // 한 이야기에 똑같이 쓴 문장은 하나만 남긴다. 임베딩까지 읽는 질의에서 묶으면 훨씬 느리다
  const unique = new Map(sentences.records.map((r) => [`${r.get('id')}\n${r.get('text')}`, r]));
  const all = [...unique.values()].flatMap((r) => {
    const story = about.get(r.get('id'));
    const text: string = r.get('text');
    if (!story) return [];
    return [{ story: r.get('id').slice(user.id.length + 1), title: story.title, text, embedding: r.get('embedding') as number[], emotions: emotionsOf(story.readings.get(text)) }];
  });
  const target = all.find((s) => s.story === from.story && s.text === from.text);
  if (!target) return { results: [], limited: embedded.limited };
  const others = [target, ...all.filter((s) => s.text !== from.text)]; // 다른 이야기에 똑같이 쓴 문장도 뺀다
  const results = closestTo(0, others.map((s) => s.embedding)).map((i) => {
    const { story, title, text, emotions } = others[i];
    return { story, title, text, emotions };
  });
  return { results, limited: embedded.limited };
}

const endsWithConsonant = (word: string) => {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  return code >= 0 && code < 11172 && code % 28 > 0;
};

type Word = { type: 'emotion' | 'person' | 'place'; label: string };

const QUESTIONS: Record<Word['type'], (label: string) => string> = {
  emotion: (label) => `${label}${endsWithConsonant(label) ? '을' : '를'} 느꼈던 순간은?`,
  person: (label) => `${label}${endsWithConsonant(label) ? '과' : '와'} 함께한 순간은?`,
  place: (label) => `${label}에서 있었던 일은?`,
};

// 종류가 겹치지 않게 먼저 고르고, 모자라면 앞에서부터 채운다
export function exampleQuestions(words: Word[]): string[] {
  const first = words.filter((word, i) => words.findIndex((w) => w.type === word.type) === i);
  const rest = words.filter((word) => !first.includes(word));
  return [...first, ...rest].slice(0, EXAMPLES).map(({ type, label }) => QUESTIONS[type](label));
}

// 저장된 글에 나온 말로 만들어, 물어보면 찾을 내용이 있게 한다. '기쁨 없음'처럼 부정한 감정은 질문이 어색해 뺀다
export async function loadExamples(user: SessionUser): Promise<string[]> {
  const result = await read((tx) => tx.run(
    `MATCH (u:User {id: $userId})-[:OWNS]->(:Story)-[:CONTAINS]->(:Sentence)-[:MENTIONS]->(e:Entity)
     WHERE coalesce(u.createdAt, 0) <= $since AND e.type IN ['emotion', 'person', 'place'] AND NOT e.label ENDS WITH ' 없음'
     WITH DISTINCT e.type AS type, e.label AS label
     RETURN type, label ORDER BY rand() LIMIT 30`,
    { userId: user.id, since: user.since },
  ));
  return exampleQuestions(result.records.map((r) => ({ type: r.get('type'), label: r.get('label') })));
}
