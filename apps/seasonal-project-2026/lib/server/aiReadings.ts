// AI가 읽은 문장의 결과(서버 전용). Journal의 aiReadings에 { version, readings: { 문장: 결과 } } 모양의 JSON으로 둔다.
// 저장하는 함수는 사용자를 잠근 트랜잭션(lockUser) 안에서 부른다.
import type { ManagedTransaction } from 'neo4j-driver';
import { normalizeMentions, splitSentences } from '../analysis/graph';
import type { Mention } from '../analysis/types';

export type Readings = Map<string, Mention[]>;

function unpack(json: string | null): { version: string; readings: [string, unknown][] } {
  try {
    const { version, readings } = JSON.parse(json ?? '');
    return { version, readings: Object.entries(readings) };
  } catch {
    return { version: '', readings: [] };
  }
}

// version은 모델과 프롬프트의 해시다. 다르면 예전 방식으로 읽은 결과라 쓰지 않는다
export function parseReadings(json: string | null, version: string): Readings {
  const stored = unpack(json);
  if (stored.version !== version) return new Map();
  return new Map(stored.readings.map(([sentence, mentions]) => [sentence, normalizeMentions([mentions], [sentence])[0]]));
}

export function packReadings(version: string, readings: Readings): string {
  return JSON.stringify({ version, readings: Object.fromEntries(readings) });
}

// 지금 글에 있는 문장의 결과만 남긴다
export function pruneReadings(json: string, sentences: string[]): string {
  const { version, readings } = unpack(json);
  const kept = new Set(sentences);
  return JSON.stringify({ version, readings: Object.fromEntries(readings.filter(([sentence]) => kept.has(sentence))) });
}

export async function loadReadingsJson(tx: ManagedTransaction, journalId: string): Promise<string | null> {
  const result = await tx.run('MATCH (j:Journal {id: $journalId}) RETURN j.aiReadings AS json', { journalId });
  return result.records[0]?.get('json') ?? null;
}

// 새로 읽은 결과를 합친다. AI가 읽는 동안 글에서 지운 문장이 다시 남지 않게, 지금 저장된 글에 있는 문장만 둔다
export async function mergeReadings(tx: ManagedTransaction, journalId: string, version: string, fresh: Readings): Promise<void> {
  const result = await tx.run('MATCH (j:Journal {id: $journalId}) RETURN j.text AS text', { journalId });
  const stored = parseReadings(await loadReadingsJson(tx, journalId), version);
  const json = packReadings(version, new Map([...stored, ...fresh]));
  await storeReadingsJson(tx, journalId, pruneReadings(json, splitSentences(result.records[0]?.get('text') ?? '')));
}

// 일지가 아직 없으면 저장하지 않는다
export async function storeReadingsJson(tx: ManagedTransaction, journalId: string, json: string): Promise<void> {
  await tx.run('MATCH (j:Journal {id: $journalId}) SET j.aiReadings = $json', { journalId, json });
}
