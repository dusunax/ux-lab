// 일지 저장소 API. Neo4j 접속 정보는 서버 환경변수에만 있고, 브라우저에는 켜졌는지만 알린다.
import { NextResponse } from 'next/server';
import { parseStarTypes } from '../../../lib/model/starTypes';
import { accountsEnabled, authorizeWrite, SIGN_IN_REQUIRED, sessionUser } from '../../../lib/server/auth';
import { loadJournal, saveJournal } from '../../../lib/server/journalStore';
import { loadUsername } from '../../../lib/server/userStore';
import { parseSaveVersion, validText } from '../../../lib/server/validate';

export const dynamic = 'force-dynamic';

// GET /api/journal → { enabled: false } | { enabled: true, account: null } | { enabled: true, account, username, journal, constellations, versions }
// 사용자는 세션 쿠키로만 정한다. 다른 기기에서 계정을 삭제했으면 로그인하지 않은 것으로 답한다
export async function GET() {
  if (!accountsEnabled()) return NextResponse.json({ enabled: false });
  const user = await sessionUser();
  if (!user) return NextResponse.json({ enabled: true, account: null });
  try {
    const [username, stored] = await Promise.all([loadUsername(user), loadJournal(user.id)]);
    if (username === null) return NextResponse.json({ enabled: true, account: null });
    return NextResponse.json({ enabled: true, account: user.id, username, ...stored });
  } catch (error) {
    console.error('Neo4j에서 일지를 불러오지 못했다.', error);
    return NextResponse.json({ error: 'store-unavailable' }, { status: 503 });
  }
}

// PUT /api/journal { account, text, starTypes, base, version } → 서버가 원문을 다시 분석해 그래프를 쓴다.
// 저장된 버전이 base에 없으면 다른 기기에서 바꾼 것이라 덮지 않고 412로 답한다
export async function PUT(request: Request) {
  if (!accountsEnabled()) return NextResponse.json({ error: 'store-disabled' }, { status: 503 });
  let body: { account?: unknown; text?: unknown; starTypes?: unknown; base?: unknown; version?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'invalid-json' }, { status: 400 });
  }
  const auth = await authorizeWrite(body.account);
  if ('error' in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (!validText(body.text)) return NextResponse.json({ error: 'invalid-text' }, { status: 400 });
  const starTypes = parseStarTypes(body.starTypes ?? []);
  if (!starTypes) return NextResponse.json({ error: 'invalid-star-types' }, { status: 400 });
  const version = parseSaveVersion(body);
  if (!version) return NextResponse.json({ error: 'invalid-version' }, { status: 400 });
  try {
    const result = await saveJournal(auth.user, body.text, starTypes, version);
    if (result === 'signed-out') return NextResponse.json({ error: SIGN_IN_REQUIRED }, { status: 401 });
    if (result === 'changed') return NextResponse.json({ error: 'changed-elsewhere' }, { status: 412 });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('Neo4j에 일지를 저장하지 못했다.', error);
    return NextResponse.json({ error: 'store-unavailable' }, { status: 503 });
  }
}
