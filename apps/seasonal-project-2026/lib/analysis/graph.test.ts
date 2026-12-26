import { describe, expect, it } from 'vitest';
import { sentenceRanges, splitSentences } from './graph';

describe('sentenceRanges', () => {
  it('앞뒤 공백과 빈 줄을 뺀 문장의 자리를 준다', () => {
    const text = '  4월에 갔다.  동생과\n\n 영화를 봤다!\n';
    const parts = sentenceRanges(text).map(([from, to]) => text.slice(from, to));
    expect(parts).toEqual(['4월에 갔다.', '동생과', '영화를 봤다!']);
    expect(parts).toEqual(splitSentences(text));
  });

  it('같은 문장이 되풀이되면 자리를 따로 준다', () => {
    expect(sentenceRanges('쉬었다. 쉬었다.')).toEqual([[0, 4], [5, 9]]);
  });

  it('빈 글에는 문장이 없다', () => {
    expect(sentenceRanges(' \n ')).toEqual([]);
  });
});
