// 이야기 제목 규칙. 화면과 서버가 같이 쓴다. 밤하늘 가운데 큰 글자로도 보여 짧게 받는다.
import { normalizeName } from './username';

export const DEFAULT_TITLE = '2026';
export const NEW_TITLE = '새 이야기';
export const MAX_TITLE = 10;

export const normalizeTitle = (value: unknown) => normalizeName(value, MAX_TITLE);

export const titleOrDefault = (value: unknown) => normalizeTitle(value) ?? DEFAULT_TITLE;

// 제목을 정한 적 없는 글을 계정에 더할 때, 이미 있는 이야기와 제목이 겹치지 않게 한다
export const titleForAdded = (title: string, stories: number) => (title === DEFAULT_TITLE && stories ? NEW_TITLE : title);
