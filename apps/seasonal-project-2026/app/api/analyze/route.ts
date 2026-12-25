// 분석 프록시: 브라우저는 문장만 보내고, 키를 쓰는 호출은 여기서만 한다.
import { NextResponse } from 'next/server';
import { loadUsage, logAiCall, reserveSentences } from '../../../lib/server/aiUsage';
import { accountsEnabled, SIGN_IN_REQUIRED, sessionUser } from '../../../lib/server/auth';
import { analyzeWithLlm, llmConfig } from './llm';

const MAX_SENTENCES = 60;
const MAX_SENTENCE_LENGTH = 500;

const validSentences = (value: unknown): value is string[] => Array.isArray(value)
  && value.length > 0
  && value.length <= MAX_SENTENCES
  && value.every((s) => typeof s === 'string' && s.length <= MAX_SENTENCE_LENGTH);

// 사용자마다 하루 한도를 세므로 로그인도 설정돼 있어야 한다
const aiEnabled = () => llmConfig().enabled && accountsEnabled();

// 클라이언트가 AI 엔진을 붙일지와 오늘 사용량을 묻는다. 로그인한 사용자만 쓴다. 키·모델 이름은 돌려주지 않는다.
export async function GET() {
  const user = aiEnabled() ? await sessionUser() : null;
  if (!user) return NextResponse.json({ enabled: false });
  try {
    return NextResponse.json({ enabled: true, usage: await loadUsage(user) });
  } catch (error) {
    console.error('Neo4j에서 AI 사용량을 읽지 못했다.', error);
    return NextResponse.json({ enabled: true });
  }
}

// POST { sentences } → { mentions }. 하루 한도를 넘어 AI에 보내지 않은 문장의 자리는 null이다
export async function POST(request: Request) {
  if (!aiEnabled()) return NextResponse.json({ error: 'llm-disabled' }, { status: 503 });
  const user = await sessionUser();
  if (!user) return NextResponse.json({ error: SIGN_IN_REQUIRED }, { status: 401 });

  let sentences: unknown;
  try {
    ({ sentences } = await request.json());
  } catch {
    return NextResponse.json({ error: 'invalid-json' }, { status: 400 });
  }
  if (!validSentences(sentences)) return NextResponse.json({ error: 'invalid-sentences' }, { status: 400 });

  let reservation;
  try {
    reservation = await reserveSentences(user, sentences.length);
  } catch (error) {
    console.error('Neo4j에 AI 사용량을 더하지 못했다.', error);
    return NextResponse.json({ error: 'store-unavailable' }, { status: 503 });
  }
  if (!reservation) return NextResponse.json({ error: SIGN_IN_REQUIRED }, { status: 401 });

  const unread = Array(sentences.length - reservation.granted).fill(null);
  if (!reservation.granted) return NextResponse.json({ mentions: unread });

  const allowed = sentences.slice(0, reservation.granted);
  const chars = allowed.reduce((sum, s) => sum + s.length, 0);
  const startedAt = Date.now();
  try {
    // 사용량을 이미 더했으므로, 브라우저가 연결을 끊어도 AI 응답은 끝까지 받는다
    const { mentions, tokens } = await analyzeWithLlm(allowed);
    await logAiCall(reservation, { failed: false, chars, tokens, durationMs: Date.now() - startedAt });
    return NextResponse.json({ mentions: [...mentions, ...unread] });
  } catch (error) {
    console.error('LLM 분석 실패:', error);
    await logAiCall(reservation, { failed: true, chars, tokens: 0, durationMs: Date.now() - startedAt });
    return NextResponse.json({ error: 'llm-failed' }, { status: 502 });
  }
}
