// 로그인 API(next-auth). Google이나 원격 저장소 설정이 없으면 없는 주소처럼 답한다.
import NextAuth from 'next-auth';
import { accountsEnabled, authOptions } from '../../../../lib/server/auth';

export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ nextauth: string[] }> };

function handler(request: Request, context: Context) {
  if (!accountsEnabled()) return new Response(null, { status: 404 });
  return NextAuth(authOptions())(request, context);
}

export { handler as GET, handler as POST };
