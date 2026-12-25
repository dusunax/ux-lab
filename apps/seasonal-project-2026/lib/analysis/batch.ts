// AI에 한 번에 보내는 양. 서버가 20초 안에 답을 받도록 정했다(docs/llm-plan.md의 "한 번에 보내는 양").
// 브라우저가 이만큼씩 나누고, 서버도 같은 값으로 확인한다.
export const MAX_SENTENCES = 40;
export const MAX_CHARS = 1000;
const MAX_SENTENCE_LENGTH = 500;

export const canSend = (sentence: string) => sentence.length <= MAX_SENTENCE_LENGTH;

// 앞에서부터 한 묶음
export function takeBatch(sentences: string[]): string[] {
  let chars = 0;
  const end = sentences.findIndex((s, i) => i === MAX_SENTENCES || (chars += s.length) > MAX_CHARS);
  return end === -1 ? sentences : sentences.slice(0, end);
}
