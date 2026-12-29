// 별들에게 물어보는 창(의미 검색). 찾은 문장을 누르면 그 이야기를 열고 문장과 별을 밝힌다.
import { $, create } from '../dom';

interface Memory {
  story: string;
  title: string;
  text: string;
  emotions: string[];
}

export type SearchResult = { results: Memory[]; limited: boolean } | 'signed-out' | 'limit' | 'failed';

const FIRST = 3; // 처음에 보여 주는 문장 수
const TIMEOUT_MS = 60000; // 글이 많으면 첫 검색이 오래 걸린다

const MESSAGES = {
  searching: '별들이 비슷한 마음을 찾고 있어요.',
  empty: '비슷한 기억을 찾지 못했어요. 다르게 물어보세요.',
  unlike: '가까운 기억을 찾지 못했어요. 글이 쌓이면 다시 찾아보세요.',
  limited: '글이 많아 일부 문장은 아직 찾을 수 없어요. 내일 다시 물어보세요.',
  limit: '오늘은 더 물어볼 수 없어요. 한국 시간 밤 12시부터 다시 물어볼 수 있어요.',
  failed: '찾지 못했어요. 잠시 뒤 다시 물어보세요.',
  starless: '이 문장에는 별이 없어요.',
};

export type Asked = { query: string } | { from: { story: string; text: string } };

export async function requestSearch(account: string, asked: Asked): Promise<SearchResult> {
  try {
    const response = await fetch('/api/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ account, ...asked }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.ok) return await response.json();
    if (response.status === 401 || response.status === 409) return 'signed-out';
    return response.status === 429 ? 'limit' : 'failed';
  } catch {
    return 'failed';
  }
}

// 탭을 닫을 때까지 같은 질문을 보여 준다. 글에 나온 말이 들어 있어 로그아웃하면 지운다
const EXAMPLES_KEY = 'year-constellation-2026:examples';

export function forgetExamples() {
  try {
    sessionStorage.removeItem(EXAMPLES_KEY);
  } catch {}
}

async function loadExamples(account: string): Promise<string[]> {
  try {
    const kept = JSON.parse(sessionStorage.getItem(EXAMPLES_KEY) ?? 'null');
    if (kept?.account === account) return kept.examples;
  } catch {}
  try {
    const response = await fetch('/api/search', { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!response.ok) return [];
    const { examples } = await response.json();
    if (examples.length) sessionStorage.setItem(EXAMPLES_KEY, JSON.stringify({ account, examples }));
    return examples;
  } catch {
    return [];
  }
}

interface SearchOptions {
  getAccount: () => string | null;
  search: (query: string) => Promise<SearchResult>;
  searchAlike: (sentence: string) => Promise<SearchResult>;
  onPick: (memory: Memory) => Promise<'shown' | 'starless' | 'failed'>;
  onWait: (on: boolean) => void;
  onOpen: () => void;
  onClose: () => void;
}

export function initSearch({ getAccount, search, searchAlike, onPick, onWait, onOpen, onClose }: SearchOptions) {
  const bar = $('#search');
  const pop = $('#search-pop');
  const form = $<HTMLFormElement>('#search-form');
  const input = $<HTMLInputElement>('#search-input');
  const submit = $<HTMLButtonElement>('#search-submit');
  const status = $('#search-status');
  const about = $('#search-about');
  const hint = $('#search-hint');
  const examples = $('#search-examples');
  const items = $('#search-items');
  let turn = 0; // 답을 기다리는 동안 비웠거나 다른 것을 찾으면 늦게 온 답을 버린다
  let returning = false; // 닫으면서 포커스를 돌려줄 때 다시 열리지 않게 한다

  function resultButton(memory: Memory) {
    const meta = create('span', { className: 'clist-meta', text: memory.title });
    if (memory.emotions.length) meta.append(create('span', { className: 'ask-feel', text: memory.emotions.join(' · ') }));
    const pick = create('button', { className: 'clist-pick' }, [meta, create('span', { className: 'ask-text', text: memory.text })]);
    pick.type = 'button';
    pick.addEventListener('click', async () => {
      const picked = await onPick(memory);
      status.textContent = picked === 'starless' ? MESSAGES.starless : '';
      if (picked === 'failed') return;
      unmark();
      pick.setAttribute('aria-current', 'true');
      pick.focus();
      pick.scrollIntoView({ block: 'nearest' }); // 이미 포커스가 있으면 focus()는 스크롤하지 않는다
    });
    return create('li', {}, [pick]);
  }
  function showResults(results: Memory[]) {
    items.replaceChildren(...results.slice(0, FIRST).map(resultButton));
    const rest = results.slice(FIRST);
    if (!rest.length) return;
    const more = create('button', { className: 'ask-more', text: `${rest.length}개 더 보기` });
    more.type = 'button';
    const row = create('li', {}, [more]);
    more.addEventListener('click', () => {
      unmark(); // 고른 문장이 있으면 창이 줄어 있어 펼친 문장이 가려진다
      const shown = rest.map(resultButton);
      row.replaceWith(...shown);
      shown[0].querySelector('button')?.focus(); // 누른 버튼이 없어진다
    });
    items.append(row);
  }
  // 마우스를 떼면 창이 줄어 고른 문장이 밀려날 수 있다
  pop.addEventListener('mouseleave', () => items.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' }));
  const unmark = () => items.querySelector('[aria-current]')?.removeAttribute('aria-current');

  async function showExamples() {
    const account = getAccount();
    if (!account || examples.childElementCount) return;
    const questions = await loadExamples(account);
    if (account !== getAccount()) return;
    examples.replaceChildren(...questions.map((question) => {
      const button = create('button', { text: question });
      button.type = 'button';
      button.addEventListener('click', () => {
        input.value = question;
        input.focus(); // 누른 버튼은 곧 숨는다
        form.requestSubmit();
      });
      return button;
    }));
  }

  function open() {
    if (!pop.hidden || returning) return;
    onOpen();
    pop.hidden = false;
    void showExamples();
  }
  function close() {
    if (pop.hidden) return;
    const hadFocus = document.activeElement !== input && bar.contains(document.activeElement);
    pop.hidden = true;
    unmark();
    if (hadFocus) {
      returning = true;
      input.focus();
      returning = false;
    }
    onClose();
  }
  function clear() {
    input.value = '';
    items.replaceChildren();
    status.textContent = '';
    about.hidden = true;
    hint.hidden = false;
  }
  // 예시 질문까지 비운다. 글을 모두 바꾸거나 계정이 바뀌면 앞의 글에서 나온 말이 남지 않게 한다
  function reset() {
    turn += 1;
    waitFor(false);
    close();
    clear();
    examples.replaceChildren();
  }

  function waitFor(on: boolean) {
    submit.disabled = on;
    onWait(on);
  }

  async function ask(request: () => Promise<SearchResult>, empty: string) {
    turn += 1;
    const mine = turn;
    open();
    onClose(); // 앞에서 고른 문장의 강조를 끈다
    items.replaceChildren();
    hint.hidden = true;
    status.textContent = MESSAGES.searching;
    waitFor(true);
    const found = await request();
    if (mine !== turn) return;
    waitFor(false);
    if (typeof found === 'string') {
      hint.hidden = false;
      status.textContent = found === 'signed-out' ? '' : MESSAGES[found];
      return;
    }
    showResults(found.results);
    hint.hidden = found.results.length > 0;
    if (found.limited) status.textContent = MESSAGES.limited;
    else status.textContent = found.results.length ? '' : empty;
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const query = input.value.trim();
    if (!query || submit.disabled) return;
    if (matchMedia('(pointer: coarse)').matches) input.blur(); // 화면 키보드가 결과를 가리지 않게 닫는다
    about.hidden = true;
    void ask(() => search(query), MESSAGES.empty);
  });

  function findAlike(sentence: string) {
    input.value = '';
    about.hidden = false;
    $('#search-from').textContent = sentence;
    void ask(() => searchAlike(sentence), MESSAGES.unlike);
    $('#search-close').focus(); // 누른 버튼은 상세 패널과 함께 숨는다
  }

  for (const type of ['focus', 'click', 'input']) input.addEventListener(type, open);
  $('#search-close').addEventListener('click', reset);
  document.addEventListener('pointerdown', (event) => {
    // 찾은 문장이 있으면 밤하늘과 일지를 보는 동안 그대로 둔다
    if (!items.childElementCount && !submit.disabled && !bar.contains(event.target as Node)) close();
  });

  return {
    close,
    reset,
    findAlike,
    setEnabled(enabled: boolean) {
      bar.hidden = !enabled;
      if (!enabled) reset();
    },
    get isOpen() {
      return !pop.hidden;
    },
  };
}
