// 기본 형태소 분석기: 어절 하나를 어간과 조사·어미로 나누고 품사를 붙인다.
// 사전 없이 조사·어미 표와 음절 분해로 판단하고, 헷갈리는 말만 작은 명사 목록으로 바로잡는다.
//
//   analyzeWord('망원경을')   → { base: '망원경', pos: 'noun', josa: '을' }
//   analyzeWord('공부했다')   → { base: '공부', pos: 'noun', suffix: '했다' }   명사 + 하다
//   analyzeWord('생일이다')   → { base: '생일', pos: 'noun', suffix: '이다' }   명사 + 서술격 조사
//   analyzeWord('받고')       → { base: '받', pos: 'predicate', ending: '고' }
//   analyzeWord('꾸준히')     → { base: '꾸준히', pos: 'adverb' }
//
// pos: noun(명사) | predicate(동사·형용사) | adverb(부사)

export type PartOfSpeech = 'noun' | 'predicate' | 'adverb';

export interface WordAnalysis {
  base: string;
  pos: PartOfSpeech;
  josa?: string;
  suffix?: string;
  ending?: string;
}

// 조사: 긴 것부터 맞춘다
export const JOSA = [
  '에서부터', '으로부터', '에서는', '에서도', '에게서', '한테서', '으로는', '으로도', '이라는', '이랑', '에서', '에게',
  '한테', '께서', '으로', '까지', '부터', '처럼', '보다', '에는', '에도', '와는', '과는', '이나', '이며', '라는',
  '마다', '조차', '밖에', '에선', '랑', '엔', '은', '는', '이', '가', '을', '를', '에', '와', '과', '도', '만', '로', '의',
  '나', '들',
];

// 명사 + 서술격 조사(이다): 생일이다, 친구였다, 휴가인데
const COPULA = [
  '이었다고', '였다고', '이었는데', '이었지만', '이었다', '이었고', '였는데', '였지만', '였다', '였고', '이라서', '입니다',
  '이에요', '이지만', '이다', '이고', '이야', '이라', '라서', '예요', '인데',
];

// 명사 + 하다/되다: 공부했다, 운동해서, 시작되었다
const LIGHT_VERB = [
  '했으면', '하면서', '했다가', '했지만', '했는데', '되었다', '시켰다', '했다', '했고', '했던', '했어', '하는', '하고',
  '하기', '하며', '해서', '하게', '한다', '하던', '해야', '하면', '하지', '하자', '됐다', '되고', '되어', '돼서', '된다',
  '되는', '되면', '해', '한', '할', '함',
];

// 이 어미로 끝나면 동사·형용사로 본다(명사 끝으로는 거의 안 나온다)
const STRONG_ENDINGS = [
  '습니다', '었는데', '았는데', '었지만', '았지만', '으면서', '으니까', '었다', '았다', '였다', '겠다', '는데', '지만',
  '면서', '니까', '려고', '으며', '어서', '아서', '어도', '아도', '는지', '은지', '느라', '다가', '도록', '으러', '었고',
  '았고', '다', '요', '죠', '네',
];

// 이 어미로도 끝나지만 명사 끝과 겹친다(학교·단어·의자). 어간이 짧고 명사 목록에 없을 때만 동사로 본다.
const WEAK_ENDINGS = ['고', '어', '아', '여', '게', '기', '지', '자', '서', '며', '면', '러', '니', '나', '라'];

// 조사이면서 어미이기도 한 글자: 만나(만나다), 했나도
const AMBIGUOUS_JOSA = new Set(['나', '도']);

// 관형형·명사형 받침(ㄴ·ㄹ·ㅁ)이 붙은 마지막 음절: 웃는, 새로운, 먹을
const MODIFIER_TAIL = /(는|던|운|은|된|한|할|될|을|울)$/;

// 약한 어미로 끝나지만 명사인 말
const NOUNS = new Set([
  '학교', '창고', '사고', '최고', '광고', '경고', '보고', '원고', '재고', '단어', '영어', '상어', '오징어', '국어', '언어',
  '의자', '과자', '여자', '남자', '부자', '모자', '왕자', '가게', '지게', '경기', '일기', '향기', '인기', '용기', '날씨',
  '바다', '동네', '시네마', '하나', '사라', '나라', '드라마', '카메라', '오로라', '여름', '마음', '사람', '모임', '처음',
  '구름', '얼음', '걸음', '그림', '마지막', '하늘', '내일', '오늘', '저녁', '아침', '서울', '도서', '지도', '사진', '여행',
  '경주', '부산', '마을', '행운', '기운', '지난해', '올해', '라면', '장면', '화면', '정면', '이면', '가면', '매니저', '야구', '친구', '피아노', '고양이', '아이',
  '어머니', '할머니', '언니', '누나', '커피', '도시', '편지', '선물', '공기', '휴가', '파티', '회의', '숲길', '산새',
]);

// 부사 꼴: 꾸준히(-히), 즐겁게(-게), 개인적으로(-적으로), 하나씩(-씩)
const ADVERB_RE = /(히|적으로|씩)$/;
const ADVERB_GE_RE = /[가-힣]{2,}게$/;

const HANGUL_BASE = 0xac00;
const HANGUL_LAST = 11171;
const MEDIALS_PER_INITIAL = 588;
const FINALS = 28;
const FINAL_SS = 20;
// 기다려줘서·생겨서처럼 받침 없는 ㅏ/ㅐ/ㅓ/ㅕ/ㅘ/ㅙ/ㅝ 음절 + 서, 또는 ㅆ 받침 + 서는 연결어미다
const CONNECTIVE_MEDIALS = new Set([0, 1, 4, 6, 9, 10, 14]);

function syllable(ch: string): { medial: number; final: number } | null {
  const code = ch.charCodeAt(0) - HANGUL_BASE;
  if (code < 0 || code > HANGUL_LAST) return null;
  return { medial: Math.floor((code % MEDIALS_PER_INITIAL) / FINALS), final: code % FINALS };
}

export function isConnectiveSeo(word: string): boolean {
  if (word.length < 2 || !word.endsWith('서')) return false;
  const s = syllable(word[word.length - 2]);
  if (!s) return false;
  return s.final === 0 ? CONNECTIVE_MEDIALS.has(s.medial) : s.final === FINAL_SS;
}

// ㅆ 받침이 든 음절이 있으면 과거 시제(갔다·봤고·했던)다
const hasPastTense = (word: string) => [...word.slice(-3)].some((ch) => syllable(ch)?.final === FINAL_SS);

const endsWithAny = (word: string, list: string[]) => list.find((e) => word.endsWith(e) && word.length > e.length);

export function stripJosa(word: string): { stem: string; josa: string } {
  const josa = endsWithAny(word, JOSA);
  return josa ? { stem: word.slice(0, -josa.length), josa } : { stem: word, josa: '' };
}

export function analyzeWord(word: string): WordAnalysis {
  if (NOUNS.has(word)) return { base: word, pos: 'noun' };

  // 1. 명사 + 하다/되다, 명사 + 이다: 앞 명사가 두 글자 이상일 때만
  for (const list of [LIGHT_VERB, COPULA]) {
    const suffix = endsWithAny(word, list);
    const base = suffix && word.slice(0, -suffix.length);
    if (base && base.length >= 2 && !/[하해했되됐]$/.test(base)) return { base, pos: 'noun', suffix };
  }

  // 2. 명사 + 조사로 깔끔하게 나뉘면 명사(친구가, 말에, 망원경을)
  const { stem, josa } = stripJosa(word);
  if (josa && NOUNS.has(stem)) return { base: stem, pos: 'noun', josa };

  // 3. 부사
  if (ADVERB_RE.test(word) || (ADVERB_GE_RE.test(word) && !NOUNS.has(word))) return { base: word, pos: 'adverb' };

  // 4. 동사·형용사
  const strong = endsWithAny(word, STRONG_ENDINGS);
  if (strong || isConnectiveSeo(word) || hasPastTense(word)) {
    return { base: strong ? word.slice(0, -strong.length) : word, pos: 'predicate', ending: strong ?? '' };
  }
  if (!josa && MODIFIER_TAIL.test(word) && word.length >= 2) return { base: word, pos: 'predicate', ending: word.slice(-1) };
  const weak = endsWithAny(word, WEAK_ENDINGS);
  // 받고·깨어·걷히고·기다리고: 어간이 1~3글자이고, 조사로 떼어 낸 명사가 없을 때
  if (weak && word.length <= 4 && (!josa || AMBIGUOUS_JOSA.has(josa))) {
    return { base: word.slice(0, -weak.length), pos: 'predicate', ending: weak };
  }

  // 5. 남은 것은 명사 + (조사)
  if (josa) return { base: stem, pos: 'noun', josa };
  return { base: word, pos: 'noun' };
}
