// 일지 저장소 API. Neo4j 접속 정보는 서버 환경변수에만 있고, 브라우저에는 켜졌는지만 알린다.
import { NextResponse } from 'next/server';
import { accountsEnabled, authorizeWrite, sessionUserId } from '../../../lib/server/auth';
import { loadJournal, saveJournal } from '../../../lib/server/journalStore';
import { ensureUsername } from '../../../lib/server/userStore';
import { validText } from '../../../lib/server/validate';

export const dynamic = 'force-dynamic';

// GET /api/journal → { enabled: false } | { enabled: true, account: null } | { enabled: true, account, username, journal, constellations }
// 사용자는 세션 쿠키로만 정한다
export async function GET() {
  if (!accountsEnabled()) return NextResponse.json({ enabled: false });
  const account = await sessionUserId();
  if (!account) return NextResponse.json({ enabled: true, account: null });
  try {
    const [username, stored] = await Promise.all([ensureUsername(account), loadJournal(account)]);
    return NextResponse.json({ enabled: true, account, username, ...stored });
  } catch (error) {
    console.error('Neo4j에서 일지를 불러오지 못했다.', error);
    return NextResponse.json({ error: 'store-unavailable' }, { status: 503 });
  }
}

// PUT /api/journal { account, text } → 서버가 원문을 다시 분석해 그래프를 쓴다
export async function PUT(request: Request) {
  if (!accountsEnabled()) return NextResponse.json({ error: 'store-disabled' }, { status: 503 });
  let body: { account?: unknown; text?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'invalid-json' }, { status: 400 });
  }
  const auth = await authorizeWrite(body.account);
  if ('error' in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (!validText(body.text)) return NextResponse.json({ error: 'invalid-text' }, { status: 400 });
  try {
    return NextResponse.json({ updatedAt: await saveJournal(auth.user, body.text) });
  } catch (error) {
    console.error('Neo4j에 일지를 저장하지 못했다.', error);
    return NextResponse.json({ error: 'store-unavailable' }, { status: 503 });
  }
}
