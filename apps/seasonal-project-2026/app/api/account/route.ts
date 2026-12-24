// 계정 삭제 API. 저장소에 있는 이 사용자의 정보를 모두 지운다.
import { NextResponse } from 'next/server';
import { accountsEnabled, authorizeWrite, SIGN_IN_REQUIRED } from '../../../lib/server/auth';
import { deleteUser } from '../../../lib/server/userStore';

export const dynamic = 'force-dynamic';

// DELETE /api/account { account }
export async function DELETE(request: Request) {
  if (!accountsEnabled()) return NextResponse.json({ error: 'store-disabled' }, { status: 503 });
  let body: { account?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'invalid-json' }, { status: 400 });
  }
  const auth = await authorizeWrite(body?.account);
  if ('error' in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  try {
    if (!(await deleteUser(auth.user))) return NextResponse.json({ error: SIGN_IN_REQUIRED }, { status: 401 });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('Neo4j에서 계정을 지우지 못했다.', error);
    return NextResponse.json({ error: 'store-unavailable' }, { status: 503 });
  }
}
