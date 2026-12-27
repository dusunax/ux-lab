// 서버 전용: OpenRouter(OpenAI 호환 Chat Completions)로 문장마다 말을 뽑는다.
// 이 파일은 Route Handler에서만 import한다. 키는 process.env에서만 읽고 응답에 담지 않는다.

import { createHash } from 'node:crypto';

const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';
const TIMEOUT_MS = 20000;

// LLM이 돌려준 그대로의 언급. 형식 검증은 클라이언트의 normalizeMentions(lib/analysis/graph.ts)가 한다.
export type LlmMention = { label: string; type: string; surface?: string; role?: string };

const SYSTEM_PROMPT = `너는 한국어 회고 글에서 지식 그래프의 별(노드)이 될 말을 뽑는다.
문장마다 의미 있는 명사·감정만 뽑고, 부사·동사·조사·대명사는 뽑지 않는다.
모든 문장에서 글쓴이나 등장인물이 느꼈을 감정을 먼저 살핀다. 감정 단어가 없어도 행동·상황·반어에 감정이 드러나면 반드시 emotion을 하나 넣는다. 사실만 적은 문장에는 넣지 않는다.

type은 다섯 가지 중 하나다.
- time: 1월~12월은 "3월"처럼, 날짜는 "25일"처럼, 계절·시기는 봄/여름/가을/겨울/연초/연말/상반기/하반기 중 하나로 쓴다.
- emotion: 감정 이름을 명사로 쓴다(설렜다 → 설렘, 지쳤다 → 지침). 단어가 없어도 문장에 드러난 감정이면 뽑는다. 비꼬는 말은 겉말이 아니라 속마음의 감정을 쓴다. 비꼬는지는 말투와 앞뒤 문장을 함께 보고 가린다.
  부정이면 "행복 없음"처럼 " 없음"을 붙인다. 괴로운 감정이 풀리면 후련함으로 쓴다.
- person: 사람·관계(친구, 동생, 강사님).
- place: 장소(경주, 천문대, 회사).
- topic: 그 밖의 중요한 명사.

label은 조사를 뗀 기본형이다. surface는 원문에 실제로 나온 어절을 그대로 쓴다(감정이 단어 없이 드러나면 생략).
role은 문장 안에서 맡은 역할이 분명할 때만 붙이고, 아니면 뺀다.
- with: 함께한 사람. "동생과 여행을 갔다"의 동생. 함께하지 않고 언급만 한 사람에는 붙이지 않는다.
- at: 일이 일어난 곳이나 향한 곳. "경주로 여행을 갔다"의 경주.
- cause: 같은 문장에 나온 감정의 이유. "댓글이 달려서 뿌듯했다"의 댓글. 감정 자신에는 붙이지 않는다.
  mentions는 원문에 나온 순서로 쓰되, cause는 그 감정보다 앞에 쓴다.

context가 있으면 sentences 바로 앞에, after가 있으면 바로 뒤에 있던 문장들이다. 상황을 이해하는 데만 참고하고, 결과에는 넣지 않는다.

문장마다 mentions보다 feeling을 먼저 쓴다. feeling은 글쓴이나 등장인물이 느꼈을 감정 이름이고, 사실만 적은 문장이면 null이다. feeling이 있으면 mentions 맨 뒤에 emotion으로도 넣고, 그 감정의 이유인 말에는 cause를 붙인다.

반드시 JSON만 답한다: {"sentences":[{"i":0,"feeling":null,"mentions":[{"label":"동생","type":"person","surface":"동생과","role":"with"},{"label":"망원경","type":"topic","surface":"망원경을"}]}]}`;

export function llmConfig() {
  const apiKey = process.env.OPENROUTER_API_KEY ?? '';
  const model = process.env.LLM_MODEL ?? '';
  const enabled = Boolean(apiKey && model);
  return { apiKey, model, enabled };
}

// 모델이나 프롬프트가 바뀌면 달라진다. 저장한 결과를 계속 써도 되는지 가린다
export function readingsVersion(): string {
  return createHash('sha256').update(`${llmConfig().model}\n${SYSTEM_PROMPT}`).digest('hex').slice(0, 16);
}

// feeling에만 감정을 적고 mentions에는 빠뜨리는 응답이 있다. 이유(cause)는 뒤에 오는 감정과 이어지므로 맨 뒤에 채운다
function withFeeling(mentions: LlmMention[], feeling: unknown): LlmMention[] {
  if (typeof feeling !== 'string' || !feeling.trim() || mentions.some((m) => m?.type === 'emotion')) return mentions;
  return [...mentions, { label: feeling.trim(), type: 'emotion' }];
}

// 응답에서 빠진 문장의 자리는 null이다
function parseResponse(content: string, count: number): (LlmMention[] | null)[] {
  const json = JSON.parse(content.replace(/^```(?:json)?\s*|\s*```$/g, ''));
  const result: (LlmMention[] | null)[] = Array(count).fill(null);
  for (const s of json.sentences ?? []) {
    if (Number.isInteger(s?.i) && s.i >= 0 && s.i < count && Array.isArray(s.mentions)) result[s.i] = withFeeling(s.mentions, s.feeling);
  }
  return result;
}

export async function analyzeWithLlm(sentences: string[], context: string[] = [], after: string[] = []): Promise<{ mentions: (LlmMention[] | null)[]; tokens: number }> {
  const { apiKey, model } = llmConfig();
  const response = await fetch(OPENROUTER_URL, {
    method: 'POST',
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model,
      temperature: 0,
      provider: { zdr: true }, // 글을 보관하지 않는 제공처만 쓴다
      reasoning: { enabled: false },
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: JSON.stringify({
          ...(context.length && { context }),
          sentences: sentences.map((text, i) => ({ i, text })),
          ...(after.length && { after }),
        }) },
      ],
    }),
  });
  if (!response.ok) throw new Error(`LLM 요청 실패: ${response.status}`);
  const data = await response.json();
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content !== 'string') throw new Error('LLM 응답에 내용이 없다.');
  return { mentions: parseResponse(content, sentences.length), tokens: data.usage?.total_tokens ?? 0 };
}
