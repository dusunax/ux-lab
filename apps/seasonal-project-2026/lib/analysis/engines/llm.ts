// LLM 엔진(클라이언트 쪽): 같은 사이트의 /api/analyze에 문장만 보낸다.
// API 키, 모델, 프롬프트는 서버(app/api/analyze)에만 있다. 브라우저 코드와 네트워크 요청 어디에도 키가 나오지 않는다.
// 규칙 엔진과 같은 계약(../types.ts)을 따르므로 분석기에서 그대로 갈아 끼울 수 있다.
import type { AnalyzeOptions, Engine } from '../types';

const ENDPOINT = '/api/analyze';
const TIMEOUT_MS = 25000;

function createLlmEngine(): Engine {
  return {
    id: 'llm',
    name: 'AI',
    async analyze(sentences: string[], { signal }: AnalyzeOptions = {}): Promise<unknown> {
      if (sentences.length === 0) return [];
      const timeout = AbortSignal.timeout(TIMEOUT_MS);
      const response = await fetch(ENDPOINT, {
        method: 'POST',
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sentences }),
      });
      if (!response.ok) throw new Error(`분석 요청 실패: ${response.status}`);
      const data: { mentions?: unknown } = await response.json();
      return data.mentions;
    },
  };
}

// 서버에 LLM이 설정돼 있으면 엔진을, 아니면 null을 돌려준다.
export async function connectLlmEngine(): Promise<Engine | null> {
  try {
    const response = await fetch(ENDPOINT);
    if (!response.ok) return null;
    const { enabled }: { enabled?: boolean } = await response.json();
    return enabled ? createLlmEngine() : null;
  } catch (error) {
    console.error('AI 분석 설정 확인 실패, 규칙 엔진만 쓴다:', error);
    return null;
  }
}
