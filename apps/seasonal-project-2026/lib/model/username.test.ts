import { describe, expect, it } from 'vitest';
import { defaultUsername } from '../server/userStore';
import { normalizeUsername } from './username';

describe('normalizeUsername', () => {
  it('앞뒤 공백을 떼고 이어진 공백을 하나로 줄인다', () => {
    expect(normalizeUsername('  밤  산책자 ')).toBe('밤 산책자');
  });
  it('비었거나 문자열이 아니면 받지 않는다', () => {
    expect(normalizeUsername('   ')).toBeNull();
    expect(normalizeUsername(undefined)).toBeNull();
  });
  it('20자까지 받고, 이모지도 한 글자로 센다', () => {
    expect(normalizeUsername('별'.repeat(20))).toBe('별'.repeat(20));
    expect(normalizeUsername('🌟'.repeat(20))).toBe('🌟'.repeat(20));
    expect(normalizeUsername('별'.repeat(21))).toBeNull();
  });
  it('보이지 않는 글자만 있거나 섞인 이름은 받지 않는다', () => {
    expect(normalizeUsername('\u200b')).toBeNull();
    expect(normalizeUsername('별\u202e지기')).toBeNull();
    expect(normalizeUsername('별\u0000지기')).toBeNull();
  });
  it('자모로 나뉜 한글은 합친다', () => {
    expect(normalizeUsername('별지기'.normalize('NFD'))).toBe('별지기');
  });
});

describe('defaultUsername', () => {
  it('별지기와 네 자리 숫자이고, 같은 계정은 늘 같다', () => {
    expect(defaultUsername('google-1')).toMatch(/^별지기 \d{4}$/);
    expect(defaultUsername('google-1')).toBe(defaultUsername('google-1'));
    expect(defaultUsername('google-1')).not.toBe(defaultUsername('google-2'));
  });
});
