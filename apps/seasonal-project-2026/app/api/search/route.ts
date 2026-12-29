// 의미 검색 API. 벡터와 점수는 돌려주지 않고, 검색어는 로그에 남기지 않는다.
import { NextResponse } from 'next/server';
import { accountsEnabled, authorizeWrite, sessionUser, SIGN_IN_REQUIRED } from '../../../lib/server/auth';
import { alikeMemories, loadExamples, searchMemories } from '../../../lib/server/search';
import { MAX_TEXT } from '../../../lib/server/validate';
import { llmConfig, readingsVersion } from '../analyze/llm';

export const dynamic = 'force-dynamic';

const MAX_QUERY = 100; // 검색창의 maxLength와 같다
const FAILURES: Record<'signed-out' | 'off' | 'limit', [string, number]> = {
  'signed-out': [SIGN_IN_REQUIRED, 401], off: ['ai-off', 403], limit: ['search-limit', 429],
};

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

// GET → { examples: [질문] }
export async function GET() {
  if (!accountsEnabled()) return fail('llm-disabled', 503);
  const user = await sessionUser();
  if (!user) return fail(SIGN_IN_REQUIRED, 401);
  try {
    return NextResponse.json({ examples: await loadExamples(user) });
  } catch (error) {
    console.error('예시 질문 불러오기 실패:', error);
    return fail('examples-failed', 502);
  }
}

// POST { account, query } 또는 { account, from: { story, text } } → { results: [{ story, title, text, emotions }], limited }
export async function POST(request: Request) {
  if (!llmConfig().enabled || !accountsEnabled()) return fail('llm-disabled', 503);
  let body: { account?: unknown; query?: unknown; from?: { story?: unknown; text?: unknown } } | null;
  try {
    body = await request.json();
  } catch {
    return fail('invalid-json', 400);
  }
  const auth = await authorizeWrite(body?.account);
  if ('error' in auth) return fail(auth.error, auth.status);
  const { story, text } = body?.from ?? {};
  const from = typeof story === 'string' && typeof text === 'string' && text.length <= MAX_TEXT ? { story, text } : null;
  const query = typeof body?.query === 'string' ? body.query.trim() : '';
  if (!from && (!query || query.length > MAX_QUERY)) return fail('invalid-query', 400);
  try {
    const found = from ? await alikeMemories(auth.user, from, readingsVersion()) : await searchMemories(auth.user, query, readingsVersion());
    return typeof found === 'string' ? fail(...FAILURES[found]) : NextResponse.json(found);
  } catch (error) {
    console.error('의미 검색 실패:', error);
    return fail('search-failed', 502);
  }
}
