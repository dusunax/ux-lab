// 분석 프록시: 브라우저는 문장만 보내고, 키를 쓰는 호출은 여기서만 한다.
import { NextResponse } from 'next/server';
import { canSend, contextBefore, MAX_CHARS, MAX_CONTEXT, MAX_SENTENCES } from '../../../lib/analysis/batch';
import { normalizeMentions } from '../../../lib/analysis/graph';
import type { Readings } from '../../../lib/server/aiReadings';
import { loadAiSettings, logAiCall, msUntilReset, reserveSentences, saveReadings, setAiOn } from '../../../lib/server/aiUsage';
import { accountsEnabled, authorizeWrite, SIGN_IN_REQUIRED, sessionUser } from '../../../lib/server/auth';
import { validStoryKey } from '../../../lib/server/validate';
import { analyzeWithLlm, llmConfig, readingsVersion } from './llm';

const countChars = (sentences: string[]) => sentences.reduce((sum, s) => sum + s.length, 0);

const validSentences = (value: unknown): value is string[] => Array.isArray(value)
  && value.length > 0
  && value.length <= MAX_SENTENCES
  && value.every((s) => typeof s === 'string' && canSend(s))
  && countChars(value) <= MAX_CHARS;

const validContext = (value: unknown): value is string[] => Array.isArray(value)
  && value.length <= MAX_CONTEXT
  && value.every((s) => typeof s === 'string' && canSend(s));

// 사용자마다 하루 한도를 세므로 로그인도 설정돼 있어야 한다
const aiEnabled = () => llmConfig().enabled && accountsEnabled();

// 키·모델 이름은 돌려주지 않는다.
export async function GET(request: Request) {
  const story = new URL(request.url).searchParams.get('story');
  const user = aiEnabled() ? await sessionUser() : null;
  if (!user) return NextResponse.json({ enabled: false });
  if (!validStoryKey(story)) return NextResponse.json({ error: 'invalid-story' }, { status: 400 });
  try {
    const settings = await loadAiSettings(user, story, readingsVersion());
    return NextResponse.json(settings ? { enabled: true, ...settings } : { enabled: false });
  } catch (error) {
    console.error('Neo4j에서 AI 설정을 읽지 못했다.', error);
    return NextResponse.json({ error: 'store-unavailable' }, { status: 503 });
  }
}

export async function PUT(request: Request) {
  if (!aiEnabled()) return NextResponse.json({ error: 'llm-disabled' }, { status: 503 });
  let body: { account?: unknown; on?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'invalid-json' }, { status: 400 });
  }
  const auth = await authorizeWrite(body?.account);
  if ('error' in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (typeof body.on !== 'boolean') return NextResponse.json({ error: 'invalid-on' }, { status: 400 });
  try {
    if (!(await setAiOn(auth.user, body.on))) return NextResponse.json({ error: SIGN_IN_REQUIRED }, { status: 401 });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('Neo4j에 AI 설정을 저장하지 못했다.', error);
    return NextResponse.json({ error: 'store-unavailable' }, { status: 503 });
  }
}

// POST { story, sentences, context?, after? } → { mentions, retryAfterMs? }. AI가 읽지 않은 문장의 자리는 null이다.
// context와 after는 참고할 앞뒤 문장이라 하루 한도에 세지 않고 결과도 돌려주지 않는다.
// 하루 한도 때문에 보내지 못한 문장이 있으면 retryAfterMs에 초기화까지 남은 시간을 담는다
export async function POST(request: Request) {
  if (!aiEnabled()) return NextResponse.json({ error: 'llm-disabled' }, { status: 503 });
  const user = await sessionUser();
  if (!user) return NextResponse.json({ error: SIGN_IN_REQUIRED }, { status: 401 });

  let story: unknown;
  let sentences: unknown;
  let context: unknown;
  let after: unknown;
  try {
    ({ story, sentences, context = [], after = [] } = await request.json());
  } catch {
    return NextResponse.json({ error: 'invalid-json' }, { status: 400 });
  }
  if (!validStoryKey(story)) return NextResponse.json({ error: 'invalid-story' }, { status: 400 });
  if (!validSentences(sentences)) return NextResponse.json({ error: 'invalid-sentences' }, { status: 400 });
  if (!validContext(context)) return NextResponse.json({ error: 'invalid-context' }, { status: 400 });
  if (!Array.isArray(after) || !validSentences([...sentences, ...after])) return NextResponse.json({ error: 'invalid-after' }, { status: 400 });

  const version = readingsVersion();
  let reservation;
  try {
    reservation = await reserveSentences(user, story, sentences, version);
  } catch (error) {
    console.error('Neo4j에 AI 사용량을 더하지 못했다.', error);
    return NextResponse.json({ error: 'store-unavailable' }, { status: 503 });
  }
  if (!reservation) return NextResponse.json({ error: SIGN_IN_REQUIRED }, { status: 401 });
  if (reservation === 'off') return NextResponse.json({ error: 'ai-off' }, { status: 403 });

  const { saved, toRead, limited } = reservation;
  const fresh: Readings = new Map();
  if (toRead.length) {
    const chars = countChars(toRead);
    const startedAt = Date.now();
    try {
      // 사용량을 이미 더했으므로, 브라우저가 연결을 끊어도 AI 응답은 끝까지 받는다
      const { mentions, tokens } = await analyzeWithLlm(
        toRead,
        contextBefore([...context, ...sentences], context.length + sentences.indexOf(toRead[0])),
        [...sentences.slice(sentences.indexOf(toRead[toRead.length - 1]) + 1), ...after],
      );
      const durationMs = Date.now() - startedAt;
      normalizeMentions(mentions, toRead).forEach((list, i) => {
        if (mentions[i]) fresh.set(toRead[i], list);
      });
      await Promise.all([
        logAiCall(reservation, { failed: false, chars, tokens, durationMs }),
        saveReadings(user, story, version, fresh),
      ]);
    } catch (error) {
      console.error('LLM 분석 실패:', error);
      await logAiCall(reservation, { failed: true, chars, tokens: 0, durationMs: Date.now() - startedAt });
      return NextResponse.json({ error: 'llm-failed' }, { status: 502 });
    }
  }
  return NextResponse.json({
    mentions: sentences.map((s) => saved.get(s) ?? fresh.get(s) ?? null),
    ...(limited && { retryAfterMs: msUntilReset() }),
  });
}
