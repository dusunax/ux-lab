// AI 분석 설정과 사용량(서버 전용). 설계는 docs/llm-engine.md의 "저장 구조"에 있다.
//   (:User {aiOnAt})                사용자가 AI 분석을 켠 시각. 없으면 꺼져 있어 글을 AI에 보내지 않는다
//   (:User {aiDate, aiSentences})  오늘 보낸 문장 수. 한도를 지키는 데만 쓰고 지난 날짜는 남기지 않는다
//   (:AiLog {date, users, limitUsers, requests, failures, sentences, chars, tokens, durationMs})
//     모든 사용자의 하루 합계. 사용자를 알 수 있는 값은 적지 않고, 어떤 노드와도 잇지 않는다
import type { ManagedTransaction } from 'neo4j-driver';
import type { AiUsage } from '../analysis/types';
import { loadReadingsJson, mergeReadings, parseReadings, type Readings } from './aiReadings';
import { storyIdOf } from './storyStore';
import { read, write } from './neo4j';
import { lockUser, OWN_USER, type SessionUser } from './userStore';

const DAILY_SENTENCES = 500;

// 한국 시간 날짜(YYYY-MM-DD)
export function koreaDate(now = new Date()): string {
  return now.toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' });
}

// 한도가 초기화되는 한국 시간 자정까지 남은 시간
export function msUntilReset(now = Date.now()): number {
  const day = 24 * 60 * 60 * 1000;
  return day - ((now + 9 * 60 * 60 * 1000) % day);
}

interface Quota {
  granted: number; // 이번에 보내도 되는 문장 수
  used: number; // 이번 것까지 더한 오늘 사용량
  firstToday: boolean;
  hitLimit: boolean; // 이번 요청으로 한도에 닿았다
}

export function takeQuota(date: string | null, sentences: number, today: string, wanted: number, limit = DAILY_SENTENCES): Quota {
  const before = date === today ? sentences : 0;
  const granted = Math.max(0, Math.min(wanted, limit - before));
  const used = before + granted;
  return { granted, used, firstToday: granted > 0 && before === 0, hitLimit: granted > 0 && used === limit };
}

export type Reservation = Quota & {
  date: string;
  saved: Readings; // 전에 읽어 저장해 둔 결과
  toRead: string[]; // AI에 보낼 문장
  limited: boolean; // 한도 때문에 보내지 못한 문장이 있다
};

export async function isAiOn(tx: ManagedTransaction, userId: string): Promise<boolean> {
  const result = await tx.run('MATCH (u:User {id: $userId}) RETURN u.aiOnAt IS NOT NULL AS isOn', { userId });
  return Boolean(result.records[0]?.get('isOn'));
}

// 꺼도 저장한 결과는 남긴다. 다시 켤 때 같은 문장을 또 보내면 한도를 두 번 쓴다. 이 세션이 쓸 수 있는 사용자가 없으면 false
export async function setAiOn(user: SessionUser, on: boolean): Promise<boolean> {
  return write(async (tx) => {
    if (!(await lockUser(tx, user))) return false;
    if (on) {
      await tx.run('MATCH (u:User {id: $userId}) SET u.aiOnAt = coalesce(u.aiOnAt, $now)', { userId: user.id, now: new Date().toISOString() });
    } else {
      await tx.run('MATCH (u:User {id: $userId}) REMOVE u.aiOnAt', { userId: user.id });
    }
    return true;
  });
}

// 저장된 결과가 없는 문장만 골라, AI에 보내기 전에 사용량을 더한다. 사용자를 잠근 채 읽고 써서 동시에 보내도 한도를 넘지 않는다.
// 이 세션이 쓸 수 있는 사용자가 없으면 null, AI 분석을 켜지 않았으면 'off'
export async function reserveSentences(user: SessionUser, story: string, sentences: string[], version: string): Promise<Reservation | 'off' | null> {
  const date = koreaDate();
  return write(async (tx) => {
    if (!(await lockUser(tx, user))) return null;
    if (!(await isAiOn(tx, user.id))) return 'off';
    const result = await tx.run(
      'MATCH (u:User {id: $userId}) RETURN u.aiDate AS date, coalesce(u.aiSentences, 0) AS sentences',
      { userId: user.id },
    );
    const row = result.records[0];
    const saved = parseReadings(await loadReadingsJson(tx, storyIdOf(user.id, story)), version);
    const missing = [...new Set(sentences)].filter((s) => !saved.has(s));
    const quota = takeQuota(row.get('date'), row.get('sentences'), date, missing.length);
    if (quota.granted) {
      await tx.run(
        'MATCH (u:User {id: $userId}) SET u.aiDate = $date, u.aiSentences = toInteger($used)',
        { userId: user.id, date, used: quota.used },
      );
    }
    return { ...quota, date, saved, toRead: missing.slice(0, quota.granted), limited: quota.granted < missing.length };
  });
}

// 새로 읽은 결과를 저장한다. 다시 읽어 합치므로 두 탭이 동시에 저장해도 한쪽이 사라지지 않는다.
// AI가 읽는 동안 껐으면 저장하지 않는다. 저장하지 못해도 분석 결과는 돌려줘야 하므로 던지지 않는다
export async function saveReadings(user: SessionUser, story: string, version: string, fresh: Readings): Promise<void> {
  try {
    await write(async (tx) => {
      if ((await lockUser(tx, user)) && (await isAiOn(tx, user.id))) await mergeReadings(tx, storyIdOf(user.id, story), version, fresh);
    });
  } catch (error) {
    console.error('AI 분석 결과를 저장하지 못했다.', error);
  }
}

// 이 세션이 쓸 수 있는 사용자가 없으면 null
export async function loadAiSettings({ id, since }: SessionUser, story: string, version: string): Promise<{ on: boolean; usage: AiUsage; saved: string[] } | null> {
  const result = await read((tx) => tx.run(
    `${OWN_USER} OPTIONAL MATCH (story:Story {id: $storyId})
     RETURN u.aiOnAt IS NOT NULL AS isOn, CASE WHEN u.aiDate = $today THEN u.aiSentences ELSE 0 END AS used, story.aiReadings AS json`,
    { userId: id, since, today: koreaDate(), storyId: storyIdOf(id, story) },
  ));
  const row = result.records[0];
  if (!row) return null;
  const saved = [...parseReadings(row.get('json'), version).keys()];
  return { on: row.get('isOn'), usage: { used: row.get('used'), limit: DAILY_SENTENCES }, saved };
}

export interface AiCall {
  failed: boolean;
  chars: number;
  tokens: number;
  durationMs: number;
}

// 하루 합계에 더한다. 기록하지 못해도 분석 결과는 돌려줘야 하므로 던지지 않는다
export async function logAiCall({ date, granted, firstToday, hitLimit }: Reservation, call: AiCall): Promise<void> {
  const add = {
    users: Number(firstToday), limitUsers: Number(hitLimit), requests: 1, failures: Number(call.failed),
    sentences: granted, chars: call.chars, tokens: call.tokens, durationMs: call.durationMs,
  };
  const sums = Object.keys(add).map((key) => `l.${key} = coalesce(l.${key}, 0) + toInteger($add.${key})`).join(', ');
  try {
    await write((tx) => tx.run(`MERGE (l:AiLog {date: $date}) SET ${sums}`, { date, add }));
  } catch (error) {
    console.error('AI 사용 기록을 남기지 못했다.', error);
  }
}
