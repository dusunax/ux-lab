// AI에 한 번에 보내는 양. 서버가 20초 안에 답을 받도록 정했다(docs/llm-engine.md의 "한 번에 보내는 양").
// 브라우저가 이만큼씩 나누고, 서버도 같은 값으로 확인한다.
export const MAX_SENTENCES = 40;
export const FIRST_SENTENCES = 10; // 첫 결과를 빨리 보여 주려고 첫 묶음만 줄인다
export const MAX_CHARS = 1000;
export const MAX_CONTEXT = 3;
const MAX_SENTENCE_LENGTH = 500;

export const canSend = (sentence: string) => sentence.length <= MAX_SENTENCE_LENGTH;

// 앞에서부터 한 묶음
export function takeBatch(sentences: string[], limit = MAX_SENTENCES): string[] {
  let chars = 0;
  const end = sentences.findIndex((s, i) => i === limit || (chars += s.length) > MAX_CHARS);
  return end === -1 ? sentences : sentences.slice(0, end);
}

// index번째 문장의 바로 앞 문장들. 반어와 숨은 감정은 앞 상황이 있어야 읽힌다
export const contextBefore = (sentences: string[], index: number): string[] =>
  sentences.slice(Math.max(0, index - MAX_CONTEXT), index).filter(canSend);

// batch 뒤로 이어지는 문장들. 반어의 단서가 뒤에 나오기도 한다. batch와 합쳐 한 묶음의 상한을 지킨다
export function contextAfter(sentences: string[], batch: string[]): string[] {
  const next = sentences.slice(sentences.indexOf(batch[batch.length - 1]) + 1).filter(canSend);
  return takeBatch([...batch, ...next]).slice(batch.length);
}
