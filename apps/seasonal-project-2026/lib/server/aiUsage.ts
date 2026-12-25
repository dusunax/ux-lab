// AI 분석 사용량(서버 전용). 설계는 docs/llm-plan.md의 "저장 구조"에 있다.
//   (:User {aiDate, aiSentences})  오늘 보낸 문장 수. 한도를 지키는 데만 쓰고 지난 날짜는 남기지 않는다
//   (:AiLog {date, users, limitUsers, requests, failures, sentences, chars, tokens, durationMs})
//     모든 사용자의 하루 합계. 사용자를 알 수 있는 값은 적지 않고, 어떤 노드와도 잇지 않는다
import type { AiUsage } from '../analysis/types';
import { read, write } from './neo4j';
import { lockUser, OWN_USER, type SessionUser } from './userStore';

const DAILY_SENTENCES = 500;

// 한국 시간 날짜(YYYY-MM-DD)
export function koreaDate(now = new Date()): string {
  return now.toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' });
}

interface Quota {
  granted: number; // 이번에 보내도 되는 문장 수
  used: number; // 이번 것까지 더한 오늘 사용량
  firstToday: boolean;
  hitLimit: boolean; // 이번 요청으로 한도에 닿았다
}

export function takeQuota(date: string | null, sentences: number, today: string, wanted: number): Quota {
  const before = date === today ? sentences : 0;
  const granted = Math.max(0, Math.min(wanted, DAILY_SENTENCES - before));
  const used = before + granted;
  return { granted, used, firstToday: granted > 0 && before === 0, hitLimit: granted > 0 && used === DAILY_SENTENCES };
}

export type Reservation = Quota & { date: string };

// AI에 보내기 전에 사용량을 더한다. 사용자를 잠근 채 읽고 써서 동시에 보내도 한도를 넘지 않는다.
// 이 세션이 쓸 수 있는 사용자가 없으면 null
export async function reserveSentences(user: SessionUser, wanted: number): Promise<Reservation | null> {
  const date = koreaDate();
  return write(async (tx) => {
    if (!(await lockUser(tx, user))) return null;
    const result = await tx.run(
      'MATCH (u:User {id: $userId}) RETURN u.aiDate AS date, coalesce(u.aiSentences, 0) AS sentences',
      { userId: user.id },
    );
    const row = result.records[0];
    const quota = takeQuota(row.get('date'), row.get('sentences'), date, wanted);
    if (quota.granted) {
      await tx.run(
        'MATCH (u:User {id: $userId}) SET u.aiDate = $date, u.aiSentences = toInteger($used)',
        { userId: user.id, date, used: quota.used },
      );
    }
    return { ...quota, date };
  });
}

// 계정 팝업에 보여 줄 오늘 사용량
export async function loadUsage({ id, since }: SessionUser): Promise<AiUsage> {
  const result = await read((tx) => tx.run(
    `${OWN_USER} AND u.aiDate = $today RETURN u.aiSentences AS used`,
    { userId: id, since, today: koreaDate() },
  ));
  return { used: result.records[0]?.get('used') ?? 0, limit: DAILY_SENTENCES };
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
