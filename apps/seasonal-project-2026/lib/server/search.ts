// 뜻이 비슷한 문장 찾기(서버 전용). 모델과 기준값을 고른 방법은 docs/semantic-search에 있다.
//   (:User {searchDate, searches})  오늘 검색한 횟수
import { parseReadings } from './aiReadings';
import { isAiOn, koreaDate, takeQuota } from './aiUsage';
import { callOpenRouter, embed, embedInput, embedStories } from './embeddings';
import { read, write } from './neo4j';
import { lockUser, type SessionUser } from './userStore';

const RERANK_MODEL = 'cohere/rerank-5-pro';
const CANDIDATES = 20;
const RESULTS = 8;
const MIN_SCORE = 0.07; // 1위가 이보다 낮으면 찾는 내용이 없는 것으로 본다
const DAILY_SEARCHES = 100;
const EXAMPLES = 3;

export interface Memory {
  story: string;
  title: string;
  text: string;
  emotions: string[];
}

export async function rankMemories(query: string, found: (Memory & { input: string })[]): Promise<Memory[]> {
  if (!found.length) return [];
  const { results } = await callOpenRouter('rerank', { model: RERANK_MODEL, query, documents: found.map((f) => f.input) });
  const ranked = (results as { index: number; relevance_score: number }[]).sort((a, b) => b.relevance_score - a.relevance_score);
  if (!(ranked[0]?.relevance_score >= MIN_SCORE)) return [];
  return ranked.slice(0, RESULTS).map(({ index }) => {
    const { story, title, text, emotions } = found[index];
    return { story, title, text, emotions };
  });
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
      emotions: [...new Set((readings.get(text) ?? []).filter((m) => m.type === 'emotion').map((m) => m.label))],
      input: embedInput(text, readings.get(text)),
    }));
  });
  return { results: await rankMemories(query, found), limited: embedded.limited };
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
