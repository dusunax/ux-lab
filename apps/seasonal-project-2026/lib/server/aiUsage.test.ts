import { describe, expect, test } from 'vitest';
import { koreaDate, msUntilReset, takeQuota } from './aiUsage';

const TODAY = '2026-12-25';

describe('koreaDate', () => {
  test('한국 시간 자정에 날짜가 바뀐다', () => {
    expect(koreaDate(new Date('2026-12-25T14:59:59Z'))).toBe('2026-12-25');
    expect(koreaDate(new Date('2026-12-25T15:00:00Z'))).toBe('2026-12-26');
  });
});

test('초기화까지 남은 시간은 한국 시간 자정에 맞춘다', () => {
  expect(msUntilReset(Date.parse('2026-12-25T14:59:59Z'))).toBe(1000);
  expect(msUntilReset(Date.parse('2026-12-25T15:00:00Z'))).toBe(24 * 60 * 60 * 1000);
});

describe('takeQuota', () => {
  test('처음 쓰면 보낼 만큼 더하고 오늘의 새 사용자로 센다', () => {
    expect(takeQuota(null, 0, TODAY, 40)).toEqual({ granted: 40, used: 40, firstToday: true, hitLimit: false });
  });
  test('날짜가 바뀌면 0부터 센다', () => {
    expect(takeQuota('2026-12-24', 500, TODAY, 3)).toEqual({ granted: 3, used: 3, firstToday: true, hitLimit: false });
  });
  test('남은 한도만큼만 주고, 한도에 닿은 것은 한 번만 센다', () => {
    expect(takeQuota(TODAY, 480, TODAY, 40)).toEqual({ granted: 20, used: 500, firstToday: false, hitLimit: true });
    expect(takeQuota(TODAY, 500, TODAY, 40)).toEqual({ granted: 0, used: 500, firstToday: false, hitLimit: false });
  });
});
