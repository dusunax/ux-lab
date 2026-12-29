// 의미 검색에 쓰는 문장 임베딩(서버 전용). Sentence의 embedding에 두어 문장을 지우면 함께 지워진다.
//   (:Sentence {embedding, embeddedAs})  embeddedAs는 모델과 보낸 글의 해시다. 다르면 다시 만든다
//   (:User {embedDate, embedSentences})  오늘 보낸 문장 수
import { createHash } from 'node:crypto';
import type { Mention } from '../analysis/types';
import { parseReadings, type Readings } from './aiReadings';
import { isAiOn, koreaDate, takeQuota } from './aiUsage';
import { write } from './neo4j';
import { lockUser, type SessionUser } from './userStore';

const MODEL = 'cohere/embed-5-pro';
const DIMENSIONS = 1024;
const BATCH = 96; // 제공처가 한 번에 받는 최대 개수
const TIMEOUT_MS = 10000;
const DAILY_SENTENCES = 3000;

export function embedInput(text: string, mentions: Mention[] = []): string {
  const feelings = mentions.filter((m) => m.type === 'emotion').map((m) => m.label);
  return feelings.length ? `${text} (감정: ${feelings.join(', ')})` : text;
}

interface StoredSentence {
  id: string;
  text: string;
  embeddedAs: string | null;
}

export function pickStale(sentences: StoredSentence[], readings: Readings) {
  return sentences.flatMap(({ id, text, embeddedAs: before }) => {
    const input = embedInput(text, readings.get(text));
    const embeddedAs = createHash('sha256').update(`${MODEL}\n${DIMENSIONS}\n${input}`).digest('hex');
    return embeddedAs === before ? [] : [{ id, text, input, embeddedAs }];
  });
}

export async function callOpenRouter(path: 'embeddings' | 'rerank', body: object) {
  const response = await fetch(`https://openrouter.ai/api/v1/${path}`, {
    method: 'POST',
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}` },
    body: JSON.stringify({ ...body, provider: { zdr: true } }), // 글을 보관하지 않는 제공처만 쓴다
  });
  if (!response.ok) throw new Error(`${path} 요청 실패: ${response.status}`);
  return response.json();
}

export async function embed(inputs: string[], inputType: 'search_document' | 'search_query'): Promise<number[][]> {
  const { data } = await callOpenRouter('embeddings', { model: MODEL, input: inputs, dimensions: DIMENSIONS, input_type: inputType });
  const vectors: unknown[] = inputs.map((_, i) => data?.find((d: { index: number }) => d.index === i)?.embedding);
  if (!vectors.every((v): v is number[] => Array.isArray(v) && v.length === DIMENSIONS && v.every(Number.isFinite))) {
    throw new Error('임베딩 응답의 모양이 다르다.');
  }
  return vectors;
}

// 임베딩이 없거나 바뀐 문장만 만들어 저장한다. limited는 하루 한도 때문에 남은 문장이 있다는 뜻이다.
// 이 세션이 쓸 수 있는 사용자가 없으면 null, AI 분석을 켜지 않았으면 'off'
export async function embedStories(user: SessionUser, readingsVersion: string): Promise<{ limited: boolean } | 'off' | null> {
  const today = koreaDate();
  const todo = await write(async (tx) => {
    if (!(await lockUser(tx, user))) return null;
    if (!(await isAiOn(tx, user.id))) return 'off';
    const stories = await tx.run(
      `MATCH (:User {id: $userId})-[:OWNS]->(story:Story)
       RETURN story.aiReadings AS readings, [(story)-[:CONTAINS]->(s:Sentence) | s {.id, .text, .embeddedAs}] AS sentences
       ORDER BY story.updatedAt DESC`,
      { userId: user.id },
    );
    const stale = stories.records.flatMap((r) => pickStale(r.get('sentences'), parseReadings(r.get('readings'), readingsVersion)));
    const usage = await tx.run('MATCH (u:User {id: $userId}) RETURN u.embedDate AS date, coalesce(u.embedSentences, 0) AS sentences', { userId: user.id });
    const { granted } = takeQuota(usage.records[0].get('date'), usage.records[0].get('sentences'), today, stale.length, DAILY_SENTENCES);
    return { rows: stale.slice(0, granted), limited: granted < stale.length };
  });
  if (!todo || todo === 'off') return todo;

  // 묶음마다 저장해, 중간에 실패해도 앞에서 만든 것은 남긴다
  for (let i = 0; i < todo.rows.length; i += BATCH) {
    const batch = todo.rows.slice(i, i + BATCH);
    const vectors = await embed(batch.map((s) => s.input), 'search_document');
    const rows = batch.map(({ id, text, embeddedAs }, n) => ({ id, text, embeddedAs, embedding: vectors[n] }));
    await write(async (tx) => {
      if (!(await lockUser(tx, user))) return;
      // shortcut: 두 탭이 동시에 만들면 한도를 조금 넘을 수 있다. 정확히 지켜야 하면 보내기 전에 더하고 실패하면 뺀다
      await tx.run(
        `MATCH (u:User {id: $userId})
         SET u.embedSentences = toInteger($count) + CASE WHEN u.embedDate = $today THEN coalesce(u.embedSentences, 0) ELSE 0 END, u.embedDate = $today`,
        { userId: user.id, today, count: batch.length },
      );
      if (!(await isAiOn(tx, user.id))) return;
      // 만드는 동안 글을 고쳤으면 같은 id에 다른 문장이 있을 수 있어 내용도 맞춰 본다
      await tx.run(
        `UNWIND $rows AS row
         MATCH (s:Sentence {id: row.id}) WHERE s.text = row.text
         SET s.embedding = row.embedding, s.embeddedAs = row.embeddedAs`,
        { rows },
      );
    });
  }
  return { limited: todo.limited };
}
