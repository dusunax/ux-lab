// 분석기: 빠른 엔진(규칙)으로 즉시 그리고, 깊은 엔진(LLM)이 붙으면 쉬는 동안 문장 단위로 다듬는다.
//
// - 깊은 엔진 결과는 문장 문자열을 키로 캐시한다. 바뀐 문장만 한 묶음씩 차례로 보내고, 결과가 올 때까지 빠른 엔진 결과로 채운다.
// - 깊은 엔진이 실패하면 빠른 엔진 결과를 그대로 둔다(그래프가 비지 않는다).
import { canSend, contextAfter, contextBefore, FIRST_SENTENCES, takeBatch } from './batch';
import { buildGraph, normalizeMentions, splitSentences } from './graph';
import type { AnalyzeStatus, Engine, Graph, Mention, MentionType } from './types';

const DEFAULT_IDLE_MS = 2500;
const CACHE_LIMIT = 5000; // 1만 자 글에 들어갈 수 있는 문장 수. 이보다 작으면 읽은 문장을 잊고 다시 보낸다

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
  setTypes(types: Iterable<readonly [id: string, type: MentionType]>): void;
  readonly hasDeep: boolean;
}

export function createAnalyzer({
  fast, deep: initialDeep = null, idleMs = DEFAULT_IDLE_MS, onResult, onError = console.error,
}: AnalyzerOptions): Analyzer {
  const deepCache = new Map<string, Mention[]>();
  let deep = initialDeep;
  let chosenTypes: ReadonlyMap<string, MentionType> = new Map();
  let text = '';
  let timer: ReturnType<typeof setTimeout> | undefined;
  let reading: Set<string> | null = null; // 깊은 엔진의 답을 기다리는 문장
  let finished: string | null = null; // 끝까지 읽어 본 글. 실패했거나 빠진 문장이 있어도 다음에 고칠 때까지 다시 보내지 않는다

  function compose(sentences: string[]) {
    const fastMentions = normalizeMentions(fast.analyze(sentences), sentences);
    const mentions = sentences.map((s, i) => deepCache.get(s) ?? fastMentions[i]);
    const refined = sentences.filter((s) => deepCache.has(s)).length;
    return { graph: buildGraph(sentences, mentions, chosenTypes), refined, total: sentences.length };
  }

  // 깊은 엔진에 보낼 문장
  const unread = () => [...new Set(splitSentences(text))].filter((s) => !deepCache.has(s) && canSend(s));

  // 이미 읽은 문장에도 나온 별은 결과가 있으므로, 켜진 별이 다시 흐려지지 않게 뺀다
  function formingIn({ nodes, sentences }: Graph): Set<string> {
    const batch = deep && reading;
    if (!batch) return new Set();
    const known = (s: string) => deepCache.has(s) || Boolean(deep?.saved?.has(s));
    return new Set(nodes.filter((n) => {
      const own = [...n.sentences].map((i) => sentences[i]);
      return own.some((s) => batch.has(s)) && !own.some(known);
    }).map((n) => n.id));
  }

  function emit() {
    const { graph, refined, total } = compose(splitSentences(text));
    const done = !reading && (!deep || Boolean(deep.paused?.()) || finished === text || unread().length === 0);
    const engine = refined > 0 && deep ? deep.id : fast.id;
    onResult(graph, { engine, refined, total, pending: Boolean(reading), forming: formingIn(graph), done });
  }

  function remember(sentence: string, mentions: Mention[]) {
    deepCache.delete(sentence);
    deepCache.set(sentence, mentions);
    const oldest = deepCache.keys().next().value;
    if (deepCache.size > CACHE_LIMIT && oldest !== undefined) deepCache.delete(oldest);
  }

  async function refine() {
    const engine = deep;
    let rest = unread();
    // 보낸 문장은 이미 하루 한도에 더해졌다. 답을 버리거나 겹쳐 보내면 한도를 두 번 쓴다
    if (!engine || reading || engine.paused?.() || rest.length === 0) return;
    const sentText = text;
    const all = splitSentences(sentText);
    // 짧은 글은 나눠도 첫 결과가 별로 빨라지지 않는다
    let limit = rest.length > FIRST_SENTENCES * 2 ? FIRST_SENTENCES : undefined;
    try {
      // 도중에 한도에 닿아도 이 글은 끝까지 묻는다. 뒤 묶음에 저장된 결과가 있으면 서버가 돌려준다
      while (rest.length && text === sentText) {
        const batch = takeBatch(rest, limit);
        const after = limit ? contextAfter(all, batch) : [];
        limit = undefined;
        reading = new Set(batch);
        emit();
        rest = rest.slice(batch.length);
        const raw = await engine.analyze(batch, contextBefore(all, all.indexOf(batch[0])), after);
        if (deep !== engine) break; // 기다리는 동안 껐다
        const rows: unknown[] = Array.isArray(raw) ? raw : [];
        // AI가 읽지 않은 문장은 null로 온다. 규칙 결과를 그대로 둔다
        normalizeMentions(rows, batch).forEach((mentions, i) => {
          if (Array.isArray(rows[i])) remember(batch[i], mentions);
        });
      }
    } catch (error) {
      onError(`${engine.name} 분석 실패, 규칙 결과를 유지한다:`, error);
    }
    reading = null;
    const changed = text !== sentText || deep !== engine; // 기다리는 동안 글을 고쳤거나 껐다 켰다
    if (!changed) finished = text;
    emit();
    if (changed) schedule();
  }

  function schedule() {
    clearTimeout(timer);
    if (deep && text) timer = setTimeout(refine, idleMs);
  }

  return {
    update(next) {
      text = next;
      emit();
      schedule();
    },
    refine,
    setDeep(next) {
      deep = next;
      finished = null;
      if (!next) deepCache.clear();
      if (text) emit(); // 아직 읽지 않았다는 상태를 알린다
      schedule();
    },
    // 사용자가 직접 고른 별 종류
    setTypes(types) {
      chosenTypes = new Map(types);
      if (text) emit();
    },
    get hasDeep() {
      return Boolean(deep);
    },
  };
}
