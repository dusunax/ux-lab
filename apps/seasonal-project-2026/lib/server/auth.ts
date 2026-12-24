// Google 로그인(서버 전용). 세션은 암호화된 쿠키에만 두고, 로그인용 DB는 쓰지 않는다.
// 저장값의 주인은 여기서 세션으로만 정한다. 브라우저가 보낸 id는 믿지 않는다.
import { getServerSession, type NextAuthOptions, type Session } from 'next-auth';
import GoogleProvider from 'next-auth/providers/google';
import { neo4jEnabled } from './neo4j';

export function authEnabled(): boolean {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && process.env.NEXTAUTH_SECRET);
}

// 로그인은 원격 저장소에 저장하려고 하는 것이라, 둘 다 설정했을 때만 켠다
export function accountsEnabled(): boolean {
  return neo4jEnabled() && authEnabled();
}

export function authOptions(): NextAuthOptions {
  return {
    secret: process.env.NEXTAUTH_SECRET,
    session: { strategy: 'jwt' },
    providers: [
      GoogleProvider({
        clientId: process.env.GOOGLE_CLIENT_ID!,
        clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
        // 이름과 이메일은 받지 않는다. Google 고유 번호(sub)만 쓴다
        authorization: { params: { scope: 'openid', prompt: 'select_account' } },
        profile: (profile) => ({ id: profile.sub }),
      }),
    ],
    // 로그인을 취소하거나 실패하면 앱으로 돌아온다(/?error=…)
    pages: { signIn: '/', error: '/' },
    callbacks: {
      jwt: ({ token, account }) => ({ sub: account?.providerAccountId ?? token.sub }),
      session: ({ session, token }) => ({ expires: session.expires, user: { id: token.sub } as Session['user'] }),
    },
  };
}

// 로그인한 사용자의 저장소 id. 로그인하지 않았으면 null
export async function sessionUserId(): Promise<string | null> {
  const session = await getServerSession(authOptions());
  const sub = (session?.user as { id?: string } | undefined)?.id;
  return sub ? `google-${sub}` : null;
}

// 쓰기 요청의 주인을 정한다. account는 화면이 알고 있던 계정이고 세션과 비교만 한다.
// 다른 탭에서 계정을 바꿨으면 거절해, 앞 계정의 글이 새 계정에 저장되지 않게 한다
export async function authorizeWrite(account: unknown): Promise<{ user: string } | { error: string; status: number }> {
  const user = await sessionUserId();
  if (!user) return { error: 'sign-in-required', status: 401 };
  if (account !== user) return { error: 'account-changed', status: 409 };
  return { user };
}
