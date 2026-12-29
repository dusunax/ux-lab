// 임베딩 모델의 한국어 의미 검색 품질을 eval-set.json으로 잰다. 쓰는 법: OPENROUTER_API_KEY=… node evaluate.mjs 결과폴더 [모델 이름을 고르는 정규식] [재정렬 모델]
// 외부로 보내는 글은 eval-set.json의 지어낸 문장뿐이다.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const MAX_COST = 0.05; // 달러
const LATENCY_RUNS = 10;
const BATCH = 64; // 한 번에 받는 문장 수를 제한하는 제공처가 있다
const RERANK_TOP = 20;
const [, , out, only = '', reranker] = process.argv;
const { sentences, queries } = JSON.parse(readFileSync(new URL('./eval-set.json', import.meta.url)));
const TASK = 'Given a search query, retrieve diary sentences whose meaning matches the query';
const typed = { query: { input_type: 'search_query' }, document: { input_type: 'search_document' } };
const size = (dimensions, way = {}) => ({ ...way, query: { ...way.query, dimensions }, document: { ...way.document, dimensions } });
const instruct = { q: (t) => `Instruct: ${TASK}\nQuery: ${t}` };

// 검색어와 문장을 다르게 넣도록 만든 모델은 권장하는 방식으로도 잰다
const CANDIDATES = [
  ['baai/bge-m3'],
  ['intfloat/multilingual-e5-large', 'prefix', { q: (t) => `query: ${t}`, d: (t) => `passage: ${t}` }],
  ['qwen/qwen3-embedding-8b'], ['qwen/qwen3-embedding-8b', 'instruct', instruct],
  ['qwen/qwen3-embedding-4b'], ['qwen/qwen3-embedding-4b', 'instruct', instruct],
  ['openai/text-embedding-3-small'], ['openai/text-embedding-3-large'],
  ['google/gemini-embedding-001'], ['google/gemini-embedding-001', 'typed', typed],
  // 벡터를 줄여도 품질이 남는지
  ...[512, 768, 1024].map((n) => ['google/gemini-embedding-001', `size-${n}`, size(n)]),
  ...[512, 1024].map((n) => ['cohere/embed-5-pro', `typed-size-${n}`, size(n, typed)]),
  ...[512, 1024].map((n) => ['qwen/qwen3-embedding-8b', `instruct-size-${n}`, size(n, instruct)]),
  ['cohere/embed-multilingual-v3.0', 'typed', typed], ['cohere/embed-v4', 'typed', typed],
  ['cohere/embed-5-fast', 'typed', typed], ['cohere/embed-5-pro', 'typed', typed],
  ['perplexity/pplx-embed-v1-0.6b'], ['perplexity/pplx-embed-v1-4b'],
  ['nvidia/nemotron-3.5-embed-1b'], ['nvidia/nemotron-3.5-embed-1b', 'typed', typed],
  ['mistralai/mistral-embed-2312'], ['amazon/titan-embed-text-v2'],
];

let spent = 0;
const log = [];
async function request(path, body, count) {
  const at = new Date().toISOString();
  const start = performance.now();
  let status;
  let data;
  try {
    const response = await fetch(`https://openrouter.ai/api/v1/${path}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({ ...body, provider: { zdr: true } }),
      signal: AbortSignal.timeout(30000),
    });
    status = response.status;
    data = await response.json();
  } catch (error) {
    data = { error }; // 시간 초과나 JSON이 아닌 응답도 기록에 남긴다
  }
  const ok = Boolean(data.data ?? data.results);
  const ms = Math.round(performance.now() - start);
  const cost = data.usage?.cost ?? 0;
  spent += cost;
  log.push({ at, model: body.model, count, ok, status, ms, tokens: data.usage?.total_tokens, cost, provider: data.provider, error: data.error?.message });
  if (!ok) throw new Error(`${status ?? ''} ${data.error?.message ?? ''}`.trim().slice(0, 200));
  return data;
}

async function embed(model, input, extra = {}) {
  const { data } = await request('embeddings', { model, input, ...extra }, input.length);
  return data.sort((a, b) => a.index - b.index).map((item) => item.embedding);
}

async function embedAll(model, input, extra) {
  const vectors = [];
  for (let i = 0; i < input.length; i += BATCH) vectors.push(...await embed(model, input.slice(i, i + BATCH), extra));
  return vectors;
}

const cosine = (a, b) => {
  let dot = 0, x = 0, y = 0;
  for (let i = 0; i < a.length; i += 1) { dot += a[i] * b[i]; x += a[i] * a[i]; y += b[i] * b[i]; }
  return dot / Math.sqrt(x * y);
};
const mean = (values) => values.reduce((sum, v) => sum + v, 0) / values.length;
const percentile = (values, p) => [...values].sort((a, b) => a - b)[Math.ceil(values.length * p) - 1];

// 점수를 받아 검색어마다 순위를 매기고 품질을 낸다
function measure(score) {
  const rows = queries.map((q, qi) => {
    const ranked = sentences.map((s, si) => ({ id: s.id, score: score(qi, si) })).sort((a, b) => b.score - a.score);
    const grade = (id) => (q.relevant.includes(id) ? 2 : q.partial.includes(id) ? 1 : 0);
    const top = ranked.slice(0, 10).map((r) => ({ ...r, grade: grade(r.id) }));
    const first = ranked.findIndex((r) => grade(r.id) === 2);
    return {
      query: q.query, set: q.set, kind: q.kind, top, answers: q.relevant.length,
      recall5: q.relevant.length ? top.slice(0, 5).filter((r) => r.grade === 2).length / Math.min(5, q.relevant.length) : null,
      precision5: q.relevant.length ? top.slice(0, 5).filter((r) => r.grade > 0).length / Math.min(5, q.relevant.length + q.partial.length) : null,
      mrr: first < 0 ? null : 1 / (first + 1),
    };
  });
  const summary = (set) => {
    const picked = rows.filter((r) => r.answers && (!set || r.set === set));
    return Object.fromEntries(['recall5', 'precision5', 'mrr'].map((k) => [k, Number(mean(picked.map((r) => r[k])).toFixed(3))]));
  };
  // 1위 점수로 기록이 없는 검색어를 가려낼 수 있는지 본다
  const best = (picked) => picked.map((r) => r.top[0].score);
  const noAnswerMax = Math.max(...best(rows.filter((r) => !r.answers)));
  const answerMin = Math.min(...best(rows.filter((r) => r.answers)));
  return { all: summary(), tune: summary('tune'), check: summary('check'), noAnswerMax, answerMin, rows };
}

const TEXTS = {
  문장: sentences.map((s) => s.text),
  '문장+감정': sentences.map((s) => (s.emotions ? `${s.text} (감정: ${s.emotions.join(', ')})` : s.text)),
};
const timing = (times) => ({ medianMs: percentile(times, 0.5), p90Ms: percentile(times, 0.9), p95Ms: percentile(times, 0.95), maxMs: Math.max(...times) });
const report = (r) => console.log(r.model, r.way, r.text, r.reranker ?? '', r.dimensions, JSON.stringify(r.all), `| 1위 점수: 답 없음 최고 ${r.noAnswerMax.toFixed(3)}, 답 있음 최저 ${r.answerMin.toFixed(3)} | ${r.medianMs}/${r.p95Ms}/${r.maxMs}ms`);

mkdirSync(out, { recursive: true });
const results = [];
// 비교 기준: 같은 두 글자가 얼마나 겹치는지만 본다
const grams = (t) => new Set([...t.replace(/[^가-힣a-z0-9]/gi, '')].map((c, i, all) => c + (all[i + 1] ?? '')).slice(0, -1));
const lexical = (a, b) => { const x = grams(a), y = grams(b); return [...x].filter((g) => y.has(g)).length / Math.sqrt(x.size * y.size); };
results.push({ model: '글자 겹침', ...measure((q, s) => lexical(queries[q].query, sentences[s].text)) });

for (const [model, way = 'plain', { q = (t) => t, d = (t) => t, query = {}, document = {} } = {}] of CANDIDATES) {
  if (!new RegExp(only).test(`${model} ${way}`)) continue;
  if (spent > MAX_COST) { console.log('비용 한도에 닿아 멈춘다'); break; }
  const fail = (error, text) => {
    results.push({ model, way, text, error: error.message });
    console.log(model, way, text ?? '', '실패', error.message);
  };
  try {
    const asked = await embedAll(model, queries.map((item) => q(item.query)), query);
    const times = [];
    for (let i = 0; i < LATENCY_RUNS; i += 1) {
      await embed(model, [q(queries[i].query)], query);
      times.push(log.at(-1).ms);
    }
    const run = async (text, inputs) => {
      const docs = await embedAll(model, inputs.map(d), document);
      const result = { model, way, text, dimensions: docs[0].length, ...timing(times), ...measure((a, b) => cosine(asked[a], docs[b])) };
      results.push(result);
      report(result);
      if (!reranker) return;
      const totals = [];
      const scores = [];
      for (const item of queries) {
        const start = performance.now();
        const [vector] = await embed(model, [q(item.query)], query);
        const near = docs.map((doc) => cosine(vector, doc));
        const top = near.map((_, i) => i).sort((a, b) => near[b] - near[a]).slice(0, RERANK_TOP);
        const { results: ranked } = await request('rerank', { model: reranker, query: item.query, documents: top.map((i) => inputs[i]) }, top.length);
        totals.push(Math.round(performance.now() - start));
        const row = near.map((value) => value - 10); // 후보에 들지 못한 문장은 원래 순서대로 뒤에 둔다
        for (const { index, relevance_score } of ranked) row[top[index]] = relevance_score;
        scores.push(row);
      }
      const reranked = { model, way, text, reranker, dimensions: docs[0].length, ...timing(totals), ...measure((a, b) => scores[a][b]) };
      results.push(reranked);
      report(reranked);
    };
    await Promise.all(Object.entries(TEXTS).map(([text, inputs]) => run(text, inputs).catch((error) => fail(error, text))));
  } catch (error) {
    fail(error);
  }
  writeFileSync(`${out}/results.json`, JSON.stringify(results));
  writeFileSync(`${out}/requests.json`, JSON.stringify(log, null, 1));
}
console.log('글자 겹침', JSON.stringify(results[0].all), '| 비용 $', spent.toFixed(6), '| 요청', log.length, '실패', log.filter((l) => !l.ok).length);
