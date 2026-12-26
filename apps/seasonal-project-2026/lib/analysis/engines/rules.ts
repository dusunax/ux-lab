// 규칙 엔진: 형태소 분석 결과와 사전·조사 규칙으로 문장마다 말(언급)을 뽑는다.
// 동기로 바로 끝나서, 입력하는 즉시 별이 뜬다. 엔진 계약은 ../types.ts 참고.
import { MAX_LABEL_LENGTH, TIME_WORDS } from '../graph';
import type { Engine, Mention, MentionType, Role } from '../types';
import { analyzeWord, isConnectiveSeo, stripJosa } from './morph';
import { isStopword, ONE_CHAR_NOUNS } from './stopwords';

// 어절 하나에서 뽑은 별 후보
interface Term {
  id: string;
  type: MentionType;
  surface?: string;
  josa?: string;
  suffix?: string;
  stemEnd?: number;
}

const MIN_STEM_LENGTH = 2;
// 한 글자 + 이 조사로 떼어지면 사실은 두 글자 명사일 가능성이 크다(회의, 종이, 사과)
const FALLBACK_JOSA = new Set(['의', '이', '가', '과', '와']);

const PLACE_WORDS = new Set([
  '서울', '부산', '제주', '도쿄', '오사카', '교토', '파리', '런던', '뉴욕', '강릉', '경주', '전주', '대전', '대구',
  '광주', '인천', '속초', '여수', '판교', '성수', '홍대', '강남', '방콕', '일본', '대만', '타이베이', '베트남', '바다',
  '집', '본가', '한강', '강원', '강원도', '첨성대', '지리산', '핀란드',
]);
const PLACE_SUFFIX = ['천문대', '산장', '공원', '카페', '회사', '사무실', '학교', '대학', '병원', '도서관', '공항', '해변', '호텔', '역'];
const PERSON_WORDS = new Set(['엄마', '아빠', '친구', '동료', '가족', '부모님', '동생', '언니', '오빠', '누나', '형', '아내', '남편', '할머니', '할아버지']);
// 씨로 끝나지만 사람이 아닌 말
const NOT_PERSON = new Set(['날씨', '솜씨', '글씨', '말씨', '마음씨']);
const PERSON_SUFFIX = ['님', '씨', '쌤', '선배', '후배', '팀장', '대표'];

const EMOTIONS: [stem: string, emotion: string][] = [
  ['번아웃', '번아웃'], ['스트레스', '스트레스'], ['뿌듯', '뿌듯함'], ['설레', '설렘'], ['설렜', '설렘'], ['설렘', '설렘'],
  ['행복', '행복'], ['기쁘', '기쁨'], ['기뻤', '기쁨'], ['기쁨', '기쁨'], ['감사', '감사'], ['고마', '감사'],
  ['고맙', '감사'], ['슬프', '슬픔'], ['슬펐', '슬픔'], ['슬픔', '슬픔'], ['불안', '불안'], ['걱정', '걱정'],
  ['외로', '외로움'], ['외롭', '외로움'], ['지쳤', '지침'], ['지치', '지침'], ['후회', '후회'], ['아쉬', '아쉬움'],
  ['아쉽', '아쉬움'], ['두려', '두려움'], ['무서', '두려움'], ['즐거', '즐거움'], ['즐겁', '즐거움'],
  ['재밌', '재미'], ['재미', '재미'], ['힘들', '힘듦'], ['힘든', '힘듦'], ['힘들었', '힘듦'], ['편안', '편안함'],
  ['편했', '편안함'], ['우울', '우울'], ['기대', '기대'], ['자신감', '자신감'], ['성취', '성취감'], ['벅차', '벅참'],
  ['벅찼', '벅참'], ['신났', '신남'], ['신나', '신남'], ['막막', '막막함'], ['허무', '허무함'], ['그리웠', '그리움'],
  ['그립', '그리움'], ['그리움', '그리움'], ['후련', '후련함'], ['답답', '답답함'], ['억울', '억울함'], ['짜릿', '짜릿함'],
  // 아쉬움·서운함
  ['서운', '서운함'], ['섭섭', '서운함'], ['속상', '속상함'], ['서러', '서러움'], ['서럽', '서러움'], ['실망', '실망'],
  ['좌절', '좌절'], ['허전', '허전함'], ['쓸쓸', '쓸쓸함'], ['공허', '공허함'], ['원망', '원망'], ['미안', '미안함'],
  ['죄책', '죄책감'], ['질투', '질투'], ['부럽', '부러움'], ['부러웠', '부러움'], ['부러워', '부러움'],
  // 화·긴장
  ['짜증', '짜증'], ['화났', '화남'], ['화나', '화남'], ['분노', '분노'], ['긴장', '긴장'], ['초조', '초조함'],
  ['부담', '부담감'], ['당황', '당황'], ['놀랐', '놀람'], ['놀라', '놀람'], ['혼란', '혼란'], ['피곤', '피곤함'],
  ['무기력', '무기력'], ['지루', '지루함'], ['심심', '심심함'], ['귀찮', '귀찮음'], ['어색', '어색함'], ['낯설', '낯섦'],
  ['부끄', '부끄러움'], ['창피', '창피함'], ['민망', '민망함'], ['쑥스', '쑥스러움'], ['불편', '불편함'],
  // 기쁨·안도
  ['홀가분', '홀가분함'], ['뭉클', '뭉클함'], ['감동', '감동'], ['감격', '감격'], ['만족', '만족'], ['평온', '평온함'],
  ['차분', '차분함'], ['다행', '다행'], ['안도', '안도'], ['든든', '든든함'], ['자랑스', '자랑스러움'], ['반가', '반가움'],
  ['반갑', '반가움'], ['두근', '설렘'], ['신기했', '신기함'], ['신기하', '신기함'], ['희망', '희망'], ['용기', '용기'],
  ['포근', '포근함'], ['황홀', '황홀함'], ['상쾌', '상쾌함'], ['조마조마', '조마조마함'], ['개운', '개운함'],
];

// 감정처럼 보이지만 다른 뜻인 꼴: 벽에 기대어(기대다), 신기록
const LEAN_VERB_RE = /^(기대어|기대서|기대고|기대며|기대앉|기대었|기댔)/;
const EMOTION_EXCEPTIONS = new RegExp(`${LEAN_VERB_RE.source}|^신기록`);
// 부정: 안/못 + 감정, 감정 + 않다/못하다/없다
const NEGATION_WORDS = new Set(['안', '못']);
const NEGATION_AFTER_RE = /(않|없|못)/;
const NEGATION_NEXT_RE = /^(않|없|못)/;
// 스트레스가 풀렸다·걱정이 해소됐다처럼 괴로운 감정이 풀리면 후련함으로 본다
const RELIEVABLE = new Set(['스트레스', '걱정', '불안', '답답함', '긴장', '부담감']);
const RELIEF_RE = /^(풀렸|풀었|풀려|풀리|해소|사라졌|덜었|덜어)/;
const RELIEF = '후련함';
const NEGATED_SUFFIX = ' 없음';

function matchTime(raw: string): Term | null {
  const month = raw.match(/^(1[0-2]|[1-9])월/);
  if (month) return { id: `${month[1]}월`, type: 'time' };
  // 25일, 3일에처럼 날짜는 시간 별이지만 고리에 고정하지 않는다(어느 달인지는 같은 문장의 달 별과 이어져 드러난다).
  const day = raw.match(/^(3[01]|[12][0-9]|[1-9])일/);
  if (day) return { id: `${day[1]}일`, type: 'time' };
  const { stem } = stripJosa(raw);
  if (stem in TIME_WORDS) return { id: stem, type: 'time' };
  return null;
}

// 단어 안에서 가장 앞에 나온, 같은 자리면 가장 긴 어간을 고른다(불편했다 → 편했 대신 불편).
function matchEmotion(raw: string): Term | null {
  if (EMOTION_EXCEPTIONS.test(raw)) return null;
  let best: { at: number; stem: string; id: string } | null = null;
  for (const [stem, id] of EMOTIONS) {
    const at = raw.indexOf(stem);
    if (at < 0) continue;
    if (!best || at < best.at || (at === best.at && stem.length > best.stem.length)) best = { at, stem, id };
  }
  return best ? { id: best.id, type: 'emotion', stemEnd: best.at + best.stem.length } : null;
}

const cleanToken = (token = ''): string => token.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');

// 앞뒤 어절을 보고 감정을 뒤집거나 풀린 감정으로 바꾼다.
//   안 행복했다 · 행복하지 않았다 · 재미없었다 · 걱정 안 했다 → 행복 없음 · 즐거움 없음 · 걱정 없음
//   스트레스가 풀렸다 → 후련함
function applyNegation(term: Term, prev?: string, next?: string): Term {
  const before = cleanToken(prev);
  const after = cleanToken(next);
  if (RELIEVABLE.has(term.id) && RELIEF_RE.test(after)) return { ...term, id: RELIEF };
  const tail = (term.surface ?? '').slice(term.stemEnd ?? 0);
  const negated = NEGATION_WORDS.has(before) || NEGATION_WORDS.has(after)
    || NEGATION_AFTER_RE.test(tail) || NEGATION_NEXT_RE.test(after);
  return negated ? { ...term, id: `${term.id}${NEGATED_SUFFIX}` } : term;
}

function classifyNoun(stem: string): Term {
  const base = stem.endsWith('들') && stem.length > 2 ? stem.slice(0, -1) : stem;
  if (!NOT_PERSON.has(base) && (PERSON_WORDS.has(base) || PERSON_SUFFIX.some((s) => base.endsWith(s) && base.length > s.length))) {
    return { id: base, type: 'person' };
  }
  if (PLACE_WORDS.has(base) || PLACE_SUFFIX.some((s) => base.endsWith(s) && base.length >= Math.max(s.length, MIN_STEM_LENGTH))) {
    return { id: base, type: 'place' };
  }
  return { id: base, type: 'topic' };
}

function matchLatin(raw: string): Term | null {
  const word = raw.match(/^[0-9]*[A-Za-z][A-Za-z0-9.+#-]*/);
  if (!word || word[0].length < 2) return null;
  return { id: word[0].replace(/[.,-]+$/, ''), type: 'topic' };
}

// 큰따옴표로 감싼 여러 어절을 한 토큰으로 묶는다. 대사는 별 이름이 아니므로 따옴표만 벗겨 풀어서 읽는다.
const QUOTED_RE = /["“]([^"“”]+)["”]([^\s"“”]*)/g;
const SAID_RE = /^이?(라고|라며|라면서)[가-힣]*/;
const SPACE = '\u0000';

function isSpeech(quoted: string, after: string): boolean {
  const last = quoted.split(/\s+/).at(-1) ?? '';
  return /[.!?…~]$/.test(last) || SAID_RE.test(after) || after.startsWith('하고')
    || analyzeWord(last).pos !== 'noun' || matchEmotion(last) !== null;
}

function tokenize(sentence: string): string[] {
  return sentence.replace(QUOTED_RE, (_, inner: string, after: string) => {
    const quoted = inner.trim();
    const isTitle = /\s/.test(quoted) && quoted.length <= MAX_LABEL_LENGTH && !isSpeech(quoted, after);
    return ` ${isTitle ? `"${quoted.replace(/\s/g, SPACE)}"` : quoted}${after.replace(SAID_RE, '')}`;
  }).split(/\s+/);
}

// 형태소 분석 결과에서 명사만 별 후보로 남긴다.
function matchHangul(raw: string): Term | null {
  const { base, pos, josa, suffix } = analyzeWord(raw);
  if (pos !== 'noun') return null;
  // 한 글자 명사는 목록에 있는 것만(일·책·별). 회의·종이처럼 조사로 잘못 떼면 원형을 쓰고,
  // 웃는·먹을처럼 관형형 어미가 조사로 보인 경우는 버린다.
  const shortFallback = josa && FALLBACK_JOSA.has(josa) ? raw : '';
  const stem = base.length >= MIN_STEM_LENGTH || ONE_CHAR_NOUNS.has(base) ? base : shortFallback;
  if (!stem) return null;
  if (stem.length < MIN_STEM_LENGTH && !ONE_CHAR_NOUNS.has(stem)) return null;
  if (isStopword(raw, stem)) return null;
  return { ...classifyNoun(stem), josa, suffix };
}

// 한 토큰을 노드 후보로 바꾼다. 노드가 아니면 null.
export function toTerm(token: string): Term | null {
  if (token.startsWith('#')) {
    const tag = token.slice(1).replace(/[^\p{L}\p{N}_-]/gu, '');
    return tag ? { id: tag, type: 'topic', surface: tag } : null;
  }
  if (token.includes(SPACE)) {
    const title = token.slice(1, token.lastIndexOf('"')).replaceAll(SPACE, ' ');
    return { id: title, type: 'topic', surface: title };
  }
  const raw = token.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
  if (!raw) return null;
  if (LEAN_VERB_RE.test(raw)) return null;
  const term = matchTime(raw) ?? matchEmotion(raw) ?? (/^[가-힣]/.test(raw) ? matchHangul(raw) : matchLatin(raw));
  return term ? { ...term, surface: raw } : null;
}

// 관계 단서
// 함께: 동생과·친구랑·엄마하고 + 사람
const WITH_JOSA = new Set(['과', '와', '랑', '이랑', '과는', '와는']);
// 장소: 경주로·천문대에서·집에 + 장소
const AT_JOSA = new Set(['에서', '에서는', '에서도', '에선', '로', '으로', '으로는', '에', '에는', '엔', '에도', '에서부터']);
// 이유: 달려서·많아서·바빠서, 때문에·덕분에, 읽느라, 바쁘니까, 흐림이라
const CAUSE_TOKEN_RE = /(때문에|덕분에|탓에|느라|느라고|니까|길래|어서|아서|여서|해서|라서|이라)$/;
const CAUSE_SUFFIX = new Set(['해서', '돼서', '이라서', '라서', '이라']);

function isCauseToken(raw: string, term: Term | null): boolean {
  return CAUSE_TOKEN_RE.test(raw) || isConnectiveSeo(raw) || CAUSE_SUFFIX.has(term?.suffix ?? '');
}

function roleOf(term: Term): Role | undefined {
  const josa = term.josa ?? '';
  if (term.type === 'person' && (WITH_JOSA.has(josa) || term.suffix === '하고')) return 'with';
  if (term.type === 'place' && AT_JOSA.has(josa)) return 'at';
  return undefined;
}

// 문장 하나를 언급 목록으로 바꾼다.
function analyzeSentence(sentence: string): Mention[] {
  const tokens = tokenize(sentence);
  const mentions: Mention[] = [];
  let clauseStart = 0;
  tokens.forEach((token, ti) => {
    let term = toTerm(token);
    if (term?.type === 'emotion') term = applyNegation(term, tokens[ti - 1], tokens[ti + 1]);
    if (term) mentions.push({ label: term.id, type: term.type, surface: term.surface, role: roleOf(term) });
    const raw = token.replace(/[^\p{L}\p{N}]+$/gu, '');
    if (isCauseToken(raw, term)) {
      // 이 어절까지 나온 말(감정·시간 제외)을 이유로 표시하고 다음 절로 넘어간다
      for (let i = clauseStart; i < mentions.length; i += 1) {
        const m = mentions[i];
        if (m.type !== 'emotion' && m.type !== 'time' && !m.role) m.role = 'cause';
      }
      clauseStart = mentions.length;
    }
  });
  return mentions;
}

export const rulesEngine: Engine = {
  id: 'rules',
  name: '규칙',
  analyze: (sentences: string[]): Mention[][] => sentences.map(analyzeSentence),
};
