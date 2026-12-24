// 별자리 저장 API. 별자리는 통째로 바꿔 쓴다(구성원은 이름 지을 때 고정한 값).
import { NextResponse } from 'next/server';
import { accountsEnabled, authorizeWrite, SIGN_IN_REQUIRED } from '../../../lib/server/auth';
import { saveConstellations } from '../../../lib/server/journalStore';
import { parseConstellations } from '../../../lib/server/validate';

export const dynamic = 'force-dynamic';

// PUT /api/constellations { account, constellations: [...] }
export async function PUT(request: Request) {
  if (!accountsEnabled()) return NextResponse.json({ error: 'store-disabled' }, { status: 503 });
  let body: { account?: unknown; constellations?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'invalid-json' }, { status: 400 });
  }
  const auth = await authorizeWrite(body.account);
  if ('error' in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const records = parseConstellations(body.constellations);
  if (!records) return NextResponse.json({ error: 'invalid-constellations' }, { status: 400 });
  try {
    if (!(await saveConstellations(auth.user, records))) return NextResponse.json({ error: SIGN_IN_REQUIRED }, { status: 401 });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('Neo4j에 별자리를 저장하지 못했다.', error);
    return NextResponse.json({ error: 'store-unavailable' }, { status: 503 });
  }
}
