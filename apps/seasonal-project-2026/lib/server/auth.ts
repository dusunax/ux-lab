// Google 로그인(서버 전용). 세션은 암호화된 쿠키에만 두고, 로그인용 DB는 쓰지 않는다.
// 저장값의 주인은 여기서 세션으로만 정한다. 브라우저가 보낸 id는 믿지 않는다.
import { getServerSession, type NextAuthOptions, type Session } from 'next-auth';
import GoogleProvider from 'next-auth/providers/google';
import { neo4jEnabled } from './neo4j';
import { createUser, type SessionUser } from './userStore';

export const SIGN_IN_REQUIRED = 'sign-in-required';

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
      // account는 로그인할 때만 온다. 사용자를 만들지 못하면 로그인도 실패로 끝난다
      jwt: async ({ token, account }) => {
        if (!account) return { sub: token.sub, since: token.since };
        const since = Date.now();
        await createUser({ id: storeId(account.providerAccountId), since });
        return { sub: account.providerAccountId, since };
      },
      session: ({ session, token }) => ({ expires: session.expires, user: { id: token.sub, since: token.since } as Session['user'] }),
    },
  };
}

const storeId = (sub: string) => `google-${sub}`;

// 쿠키에 적힌 사용자. 로그인하지 않았으면 null. 계정이 아직 있는지는 저장소에서 확인한다
export async function sessionUser(): Promise<SessionUser | null> {
  const session = await getServerSession(authOptions());
  const user = session?.user as { id?: string; since?: number } | undefined;
  return user?.id ? { id: storeId(user.id), since: user.since ?? 0 } : null;
}

// 쓰기 요청의 주인을 정한다. account는 화면이 알고 있던 계정이고 세션과 비교만 한다.
// 다른 탭에서 계정을 바꿨으면 거절해, 앞 계정의 글이 새 계정에 저장되지 않게 한다
export async function authorizeWrite(account: unknown): Promise<{ user: SessionUser } | { error: string; status: number }> {
  const user = await sessionUser();
  if (!user) return { error: SIGN_IN_REQUIRED, status: 401 };
  if (account !== user.id) return { error: 'account-changed', status: 409 };
  return { user };
}
