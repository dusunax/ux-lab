import { expect, test } from 'vitest';
import type { ManagedTransaction } from 'neo4j-driver';
import { mergeReadings, packReadings, parseReadings, pruneReadings } from './aiReadings';

const mentions = [{ label: '별', type: 'topic' as const, surface: '별을', role: undefined }];

test('모델이나 프롬프트가 바뀌면 저장한 결과를 버린다', () => {
  const json = packReadings('v1', new Map([['별을 봤다.', mentions], ['constructor', []]]));
  expect(parseReadings(json, 'v1').get('별을 봤다.')).toMatchObject([{ label: '별', type: 'topic', surface: '별을' }]);
  expect([...parseReadings(json, 'v1').keys()]).toEqual(['별을 봤다.', 'constructor']);
  expect(parseReadings(json, 'v2').size).toBe(0);
  expect(parseReadings(null, 'v1').size).toBe(0);
  expect(parseReadings('{깨진 값', 'v1').size).toBe(0);
});

test('지금 글에 없는 문장의 결과를 지우고 버전은 그대로 둔다', () => {
  const json = packReadings('v1', new Map([['남는다.', mentions], ['지운다.', []]]));
  expect([...parseReadings(pruneReadings(json, ['남는다.', '새 문장.']), 'v1').keys()]).toEqual(['남는다.']);
});

test('AI가 읽는 동안 글에서 지운 문장은 저장하지 않는다', async () => {
  const journal = { text: '남길 문장. 전에 읽은 문장.', json: packReadings('v1', new Map([['전에 읽은 문장.', []]])) };
  const tx = {
    run: async (_: string, params: { json?: string }) => {
      if (params.json) journal.json = params.json;
      return { records: [{ get: (key: 'text' | 'json') => journal[key] }] };
    },
  } as unknown as ManagedTransaction;
  await mergeReadings(tx, 'j', 'v1', new Map([['남길 문장.', mentions], ['지운 문장.', []]]));
  expect([...parseReadings(journal.json, 'v1').keys()]).toEqual(['전에 읽은 문장.', '남길 문장.']);
});
