// LLM 엔진(클라이언트 쪽). /api/analyze에 문장만 보낸다. 키·모델·프롬프트는 서버에만 있다.
import type { AiUsage, AnalyzeOptions, Engine } from '../types';

const ENDPOINT = '/api/analyze';
const TIMEOUT_MS = 25000;

export function createLlmEngine(): Engine {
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

// 서버에서 AI 분석을 쓸 수 있는지와 오늘 사용량
export async function loadAiStatus(): Promise<{ enabled?: boolean; usage?: AiUsage }> {
  try {
    const response = await fetch(ENDPOINT);
    return response.ok ? await response.json() : {};
  } catch (error) {
    console.error('AI 분석 설정 확인 실패:', error);
    return {};
  }
}
