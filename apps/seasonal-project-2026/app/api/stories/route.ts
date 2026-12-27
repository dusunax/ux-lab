// 이야기 저장소 API. Neo4j 접속 정보는 서버 환경변수에만 있고, 브라우저에는 켜졌는지만 알린다.
import { NextResponse } from 'next/server';
import { normalizeTitle } from '../../../lib/model/storyTitle';
import { parseStarTypes } from '../../../lib/model/starTypes';
import { accountsEnabled, authorizeWrite, SIGN_IN_REQUIRED, sessionUser } from '../../../lib/server/auth';
import { createStory, deleteStory, loadStory, saveStory, type StoryText } from '../../../lib/server/storyStore';
import { loadUsername, type SessionUser } from '../../../lib/server/userStore';
import { parseConstellations, parseSaveVersion, validStoryKey, validText } from '../../../lib/server/validate';

export const dynamic = 'force-dynamic';

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

// GET /api/stories?story= → { enabled: false } | { enabled: true, account: null } | { enabled: true, account, username, stories, story, constellations, versions }
// 사용자는 세션 쿠키로만 정한다. 다른 기기에서 계정을 삭제했으면 로그인하지 않은 것으로 답한다
export async function GET(request: Request) {
  if (!accountsEnabled()) return NextResponse.json({ enabled: false });
  const user = await sessionUser();
  if (!user) return NextResponse.json({ enabled: true, account: null });
  try {
    const wanted = new URL(request.url).searchParams.get('story');
    const [username, stored] = await Promise.all([loadUsername(user), loadStory(user.id, wanted)]);
    if (username === null) return NextResponse.json({ enabled: true, account: null });
    return NextResponse.json({ enabled: true, account: user.id, username, ...stored });
  } catch (error) {
    console.error('Neo4j에서 이야기를 불러오지 못했다.', error);
    return fail('store-unavailable', 503);
  }
}

type Body = Record<string, unknown>;

// 쓰기 요청마다 되풀이하는 확인: 설정, 본문, 세션, 이야기 id
async function handleWrite(request: Request, work: (user: SessionUser, story: string, body: Body) => Promise<NextResponse>) {
  if (!accountsEnabled()) return fail('store-disabled', 503);
  let body: Body | null;
  try {
    body = await request.json();
  } catch {
    return fail('invalid-json', 400);
  }
  const auth = await authorizeWrite(body?.account);
  if ('error' in auth) return fail(auth.error, auth.status);
  if (!body || !validStoryKey(body.story)) return fail('invalid-story', 400);
  try {
    return await work(auth.user, body.story, body);
  } catch (error) {
    console.error('Neo4j에 이야기를 저장하지 못했다.', error);
    return fail('store-unavailable', 503);
  }
}

function parseValues(body: Body): StoryText | { error: string } {
  const title = normalizeTitle(body.title);
  if (!title) return { error: 'invalid-title' };
  if (!validText(body.text)) return { error: 'invalid-text' };
  const starTypes = parseStarTypes(body.starTypes ?? []);
  return starTypes ? { title, text: body.text, starTypes } : { error: 'invalid-star-types' };
}

// PUT /api/stories { account, story, title, text, starTypes, base, version } → 서버가 원문을 다시 분석해 그래프를 쓴다.
// 이야기가 삭제됐거나 저장된 버전이 base에 없으면 덮지 않고 412로 답한다
export async function PUT(request: Request) {
  return handleWrite(request, async (user, story, body) => {
    const values = parseValues(body);
    if ('error' in values) return fail(values.error, 400);
    const version = parseSaveVersion(body);
    if (!version) return fail('invalid-version', 400);
    const result = await saveStory(user, story, values, version);
    if (result === 'signed-out') return fail(SIGN_IN_REQUIRED, 401);
    return result === 'changed' ? fail('changed-elsewhere', 412) : NextResponse.json({ ok: true });
  });
}

// POST /api/stories { account, story, title, text, starTypes, constellations, version } → 새 이야기. 더 만들 수 없으면 422
export async function POST(request: Request) {
  return handleWrite(request, async (user, story, body) => {
    const values = parseValues(body);
    if ('error' in values) return fail(values.error, 400);
    const constellations = parseConstellations(body.constellations);
    if (!constellations) return fail('invalid-constellations', 400);
    const parsed = parseSaveVersion({ base: [], version: body.version });
    if (!parsed) return fail('invalid-version', 400);
    const result = await createStory(user, story, values, constellations, parsed.version);
    if (result === 'signed-out') return fail(SIGN_IN_REQUIRED, 401);
    return result === 'full' ? fail('too-many-stories', 422) : NextResponse.json({ ok: true });
  });
}

// DELETE /api/stories { account, story } → 하나 남은 이야기면 422
export async function DELETE(request: Request) {
  return handleWrite(request, async (user, story) => {
    const result = await deleteStory(user, story);
    if (result === 'signed-out') return fail(SIGN_IN_REQUIRED, 401);
    return result === 'last' ? fail('last-story', 422) : NextResponse.json({ ok: true });
  });
}
