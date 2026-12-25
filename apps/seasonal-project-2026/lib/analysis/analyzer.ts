// 분석기: 빠른 엔진(규칙)으로 즉시 그리고, 깊은 엔진(LLM)이 붙으면 쉬는 동안 문장 단위로 다듬는다.
//
// - 깊은 엔진 결과는 문장 문자열을 키로 캐시한다. 바뀐 문장만 보내고, 결과가 올 때까지 빠른 엔진 결과로 채운다.
// - 깊은 엔진이 실패하면 빠른 엔진 결과를 그대로 둔다(그래프가 비지 않는다).
import { buildGraph, normalizeMentions, splitSentences } from './graph';
import type { AnalyzeStatus, Engine, Graph, Mention } from './types';

const DEFAULT_IDLE_MS = 2500;
const CACHE_LIMIT = 500;

interface AnalyzerOptions {
  fast: Engine;
  deep?: Engine | null;
  idleMs?: number;
  onResult: (graph: Graph, status: AnalyzeStatus) => void;
  onError?: (message: string, error: unknown) => void;
}

export interface Analyzer {
  update(text: string): void;
  refine(): Promise<void>;
  setDeep(engine: Engine | null): void;
  readonly hasDeep: boolean;
}

export function createAnalyzer({
  fast, deep: initialDeep = null, idleMs = DEFAULT_IDLE_MS, onResult, onError = console.error,
}: AnalyzerOptions): Analyzer {
  const deepCache = new Map<string, Mention[]>();
  let deep = initialDeep;
  let text = '';
  let timer: ReturnType<typeof setTimeout> | undefined;
  let controller: AbortController | null = null;

  function compose(sentences: string[]) {
    const fastMentions = normalizeMentions(fast.analyze(sentences), sentences);
    const mentions = sentences.map((s, i) => deepCache.get(s) ?? fastMentions[i]);
    const refined = sentences.filter((s) => deepCache.has(s)).length;
    return { graph: buildGraph(sentences, mentions), refined, total: sentences.length };
  }

  function emit(pending: boolean) {
    const { graph, refined, total } = compose(splitSentences(text));
    const engine = refined > 0 && deep ? deep.id : fast.id;
    onResult(graph, { engine, refined, total, pending });
  }

  function remember(sentence: string, mentions: Mention[]) {
    deepCache.delete(sentence);
    deepCache.set(sentence, mentions);
    const oldest = deepCache.keys().next().value;
    if (deepCache.size > CACHE_LIMIT && oldest !== undefined) deepCache.delete(oldest);
  }

  async function refine() {
    const engine = deep;
    const missing = [...new Set(splitSentences(text).filter((s) => !deepCache.has(s)))];
    if (!engine || missing.length === 0) return;
    controller?.abort();
    controller = new AbortController();
    const { signal } = controller;
    emit(true);
    try {
      const raw = await engine.analyze(missing, { signal });
      const rows: unknown[] = Array.isArray(raw) ? raw : [];
      // 하루 한도를 넘어 AI가 읽지 않은 문장은 null로 온다. 규칙 결과를 그대로 둔다
      normalizeMentions(rows, missing).forEach((mentions, i) => {
        if (Array.isArray(rows[i])) remember(missing[i], mentions);
      });
    } catch (error) {
      if (signal.aborted) return;
      onError(`${engine.name} 분석 실패, 규칙 결과를 유지한다:`, error);
    }
    if (!signal.aborted) emit(false);
  }

  function schedule() {
    clearTimeout(timer);
    if (deep && text) timer = setTimeout(refine, idleMs);
  }

  return {
    update(next) {
      text = next;
      controller?.abort();
      emit(false);
      schedule();
    },
    refine,
    // 깊은 엔진은 나중에(서버 설정을 확인한 뒤) 붙을 수 있다
    setDeep(next) {
      deep = next;
      schedule();
    },
    get hasDeep() {
      return Boolean(deep);
    },
  };
}
