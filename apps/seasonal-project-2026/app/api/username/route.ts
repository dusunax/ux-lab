// 유저네임 저장 API. 처음 이름은 로그인할 때 만든다.
import { NextResponse } from 'next/server';
import { normalizeUsername } from '../../../lib/model/username';
import { accountsEnabled, authorizeWrite, SIGN_IN_REQUIRED } from '../../../lib/server/auth';
import { saveUsername } from '../../../lib/server/userStore';

export const dynamic = 'force-dynamic';

// PUT /api/username { account, username } → { username } (다듬어 저장한 이름)
export async function PUT(request: Request) {
  if (!accountsEnabled()) return NextResponse.json({ error: 'store-disabled' }, { status: 503 });
  let body: { account?: unknown; username?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'invalid-json' }, { status: 400 });
  }
  const auth = await authorizeWrite(body.account);
  if ('error' in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const username = normalizeUsername(body.username);
  if (!username) return NextResponse.json({ error: 'invalid-username' }, { status: 400 });
  try {
    if (!(await saveUsername(auth.user, username))) return NextResponse.json({ error: SIGN_IN_REQUIRED }, { status: 401 });
    return NextResponse.json({ username });
  } catch (error) {
    console.error('Neo4j에 유저네임을 저장하지 못했다.', error);
    return NextResponse.json({ error: 'store-unavailable' }, { status: 503 });
  }
}
