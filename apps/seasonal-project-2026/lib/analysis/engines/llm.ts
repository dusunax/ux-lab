// LLM 엔진(클라이언트 쪽). /api/analyze에 문장과 이야기 id를 보낸다. 키·모델·프롬프트는 서버에만 있다.
import type { AiStatus, Engine } from '../types';

const ENDPOINT = '/api/analyze';
const TIMEOUT_MS = 25000;

export function createLlmEngine(story: string, onOff: () => void, saved: string[] = []): Engine {
  let pausedUntil = 0;
  return {
    id: 'llm',
    name: 'AI',
    saved: new Set(saved),
    paused: () => Date.now() < pausedUntil,
    async analyze(sentences: string[], context: string[] = [], after: string[] = []): Promise<unknown> {
      if (sentences.length === 0) return [];
      const response = await fetch(ENDPOINT, {
        method: 'POST',
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ story, sentences, context, after }),
      });
      if (response.status === 403) onOff();
      if (!response.ok) throw new Error(`분석 요청 실패: ${response.status}`);
      const data: { mentions?: unknown; retryAfterMs?: number } = await response.json();
      if (data.retryAfterMs) pausedUntil = Date.now() + data.retryAfterMs;
      return data.mentions;
    },
  };
}

export async function loadAiStatus(story: string): Promise<AiStatus | null> {
  try {
    const response = await fetch(`${ENDPOINT}?story=${encodeURIComponent(story)}`);
    return response.ok ? await response.json() : null;
  } catch (error) {
    console.error('AI 분석 설정 확인 실패:', error);
    return null;
  }
}

export async function saveAiOn(account: string, on: boolean): Promise<'saved' | 'signed-out' | 'failed'> {
  try {
    const response = await fetch(ENDPOINT, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ account, on }),
    });
    if (response.ok) return 'saved';
    return response.status === 401 || response.status === 409 ? 'signed-out' : 'failed';
  } catch (error) {
    console.error('AI 분석 설정 저장 실패:', error);
    return 'failed';
  }
}
