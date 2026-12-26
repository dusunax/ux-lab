import { expect, test } from 'vitest';
import type { Mention } from '../types';
import { rulesEngine } from './rules';

const read = (sentence: string) => (rulesEngine.analyze([sentence]) as Mention[][])[0];

test.each([
  ['"안드로메다 은하"를 봤다.', ['안드로메다 은하']],
  ['친구와 “작은 별 여행”을 읽었다.', ['친구', '작은 별 여행']],
  ['"은하"를 봤다.', ['은하']],
  ['"안드로메다 은하","작은 별"을 봤다.', ['안드로메다 은하', '작은 별']],
  ['"안드로메다 은하"와"여행"을 적었다.', ['안드로메다 은하', '여행']],
])('큰따옴표로 감싼 말은 띄어쓰기까지 별 하나로 읽는다: %s', (sentence, expected) => {
  expect(read(sentence).map((m) => m.label)).toEqual(expected);
});

test.each([
  ['엄마가 "정말 고마워"라고 했다.', ['엄마', '감사']],
  ['"별이 참 예쁘다."', ['별']],
  ['엄마가 "동생 내일 출근"이라고 했다.', ['엄마', '동생', '출근']],
  ['엄마가 "나는 못했다."라고 했다.', ['엄마']],
  ['친구가 "동생 내일 출근"이라며 웃었다.', ['친구', '동생', '출근']],
])('따옴표 안이 대사면 풀어서 읽는다: %s', (sentence, expected) => {
  expect(read(sentence).map((m) => m.label)).toEqual(expected);
});
