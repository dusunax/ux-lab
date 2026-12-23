// 별자리 저장 API. 별자리는 통째로 바꿔 쓴다(구성원은 이름 지을 때 고정한 값).
import { NextResponse } from 'next/server';
import { saveConstellations } from '../../../lib/server/journalStore';
import { neo4jEnabled } from '../../../lib/server/neo4j';
import { parseConstellations, validUserId } from '../../../lib/server/validate';

export const dynamic = 'force-dynamic';

// PUT /api/constellations { user, constellations: [...] }
export async function PUT(request: Request) {
  if (!neo4jEnabled()) return NextResponse.json({ error: 'store-disabled' }, { status: 503 });
  let body: { user?: unknown; constellations?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'invalid-json' }, { status: 400 });
  }
  if (!validUserId(body.user)) return NextResponse.json({ error: 'invalid-user' }, { status: 400 });
  const records = parseConstellations(body.constellations);
  if (!records) return NextResponse.json({ error: 'invalid-constellations' }, { status: 400 });
  try {
    await saveConstellations(body.user, records);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('Neo4j에 별자리를 저장하지 못했다.', error);
    return NextResponse.json({ error: 'store-unavailable' }, { status: 503 });
  }
}
