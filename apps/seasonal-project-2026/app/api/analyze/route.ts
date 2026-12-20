// 분석 프록시: 브라우저는 문장만 보내고, 키를 쓰는 호출은 여기서만 한다.
import { NextResponse } from 'next/server';
import { analyzeWithLlm, llmConfig } from './llm';

const MAX_SENTENCES = 60;
const MAX_SENTENCE_LENGTH = 500;

// 클라이언트가 AI 엔진을 붙일지 묻는다. 키·모델 이름은 돌려주지 않는다.
export function GET() {
  return NextResponse.json({ enabled: llmConfig().enabled });
}

export async function POST(request: Request) {
  if (!llmConfig().enabled) return NextResponse.json({ error: 'llm-disabled' }, { status: 503 });

  let sentences: unknown;
  try {
    ({ sentences } = await request.json());
  } catch {
    return NextResponse.json({ error: 'invalid-json' }, { status: 400 });
  }
  const valid = Array.isArray(sentences)
    && sentences.length > 0
    && sentences.length <= MAX_SENTENCES
    && sentences.every((s) => typeof s === 'string' && s.length <= MAX_SENTENCE_LENGTH);
  if (!valid) return NextResponse.json({ error: 'invalid-sentences' }, { status: 400 });

  try {
    const mentions = await analyzeWithLlm(sentences as string[], request.signal);
    return NextResponse.json({ mentions });
  } catch (error) {
    console.error('LLM 분석 실패:', error);
    return NextResponse.json({ error: 'llm-failed' }, { status: 502 });
  }
}
