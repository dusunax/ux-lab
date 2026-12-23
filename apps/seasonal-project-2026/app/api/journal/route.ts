// 일지 저장소 API. Neo4j 접속 정보는 서버 환경변수에만 있고, 브라우저에는 켜졌는지만 알린다.
import { NextResponse } from 'next/server';
import { loadJournal, saveJournal } from '../../../lib/server/journalStore';
import { neo4jEnabled } from '../../../lib/server/neo4j';
import { validText, validUserId } from '../../../lib/server/validate';

export const dynamic = 'force-dynamic';

// GET /api/journal (헤더 x-observatory-user: anon-…) → { enabled, journal, constellations }
// 사용자 id는 주소에 남지 않게 헤더로 받는다
export async function GET(request: Request) {
  if (!neo4jEnabled()) return NextResponse.json({ enabled: false });
  const user = request.headers.get('x-observatory-user');
  if (!validUserId(user)) return NextResponse.json({ error: 'invalid-user' }, { status: 400 });
  try {
    return NextResponse.json({ enabled: true, ...(await loadJournal(user)) });
  } catch (error) {
    console.error('Neo4j에서 일지를 불러오지 못했다.', error);
    return NextResponse.json({ error: 'store-unavailable' }, { status: 503 });
  }
}

// PUT /api/journal { user, text } → 서버가 원문을 다시 분석해 그래프를 쓴다
export async function PUT(request: Request) {
  if (!neo4jEnabled()) return NextResponse.json({ error: 'store-disabled' }, { status: 503 });
  let body: { user?: unknown; text?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'invalid-json' }, { status: 400 });
  }
  if (!validUserId(body.user)) return NextResponse.json({ error: 'invalid-user' }, { status: 400 });
  if (!validText(body.text)) return NextResponse.json({ error: 'invalid-text' }, { status: 400 });
  try {
    return NextResponse.json({ updatedAt: await saveJournal(body.user, body.text) });
  } catch (error) {
    console.error('Neo4j에 일지를 저장하지 못했다.', error);
    return NextResponse.json({ error: 'store-unavailable' }, { status: 503 });
  }
}
