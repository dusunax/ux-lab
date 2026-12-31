// 화면 동작을 한데 잇는다. 마크업은 app/observatory.tsx가 그린다.
import { signIn, signOut } from 'next-auth/react';
import { createAmbient } from './audio/ambient';
import { createAnalyzer } from './analysis/analyzer';
import { createLlmEngine, loadAiStatus, saveAiOn } from './analysis/engines/llm';
import { rulesEngine } from './analysis/engines/rules';
import { sentenceRanges } from './analysis/graph';
import type { AiStatus, AnalyzeStatus, Graph } from './analysis/types';
import { $ } from './dom';
import { SAMPLE } from './sample';
import { initCamera } from './photo/camera';
import { createConstellation } from './sky/constellation';
import { readStored, removeStored, store, STORAGE_KEYS } from './storage';
import { initAccount } from './ui/account';
import { initGuide } from './ui/guide';
import { initJournalMarks } from './ui/journalMarks';
import { initSentenceHover } from './ui/sentenceHover';
import { initCleanupNotice } from './ui/cleanupNotice';
import { createConfirm, type ConfirmCopy } from './ui/confirm';
import { restoreText, textBefore } from './model/restoreText';
import { type ConstellationRecord, lostByEdit, readConstellations } from './model/constellations';
import {
  changedElsewhere, clearUnsynced, createRemoteSync, createStory, deleteAccount, deleteStory, fetchRemote, hasUnsynced, markEdited,
  markUnsynced, readStory, rememberCreated, type RemoteState, saveUsername,
} from './model/remoteStore';
import { readStarTypes, type StarTypes, withStarType, writeStarTypes } from './model/starTypes';
import { DEFAULT_TITLE, titleForAdded } from './model/storyTitle';
import { decideSync, type Snapshot } from './model/syncDecision';
import { newId } from './model/user';
import { initConstellationList } from './ui/constellationList';
import { initConstellationNames } from './ui/constellationNames';
import { createDetail } from './ui/detail';
import { initDrawer, initFullscreen, initPanelPlace, initResizeHandle } from './ui/layout';
import { bindSwitch, initPanel } from './ui/panel';
import { type Asked, forgetExamples, initSearch, requestSearch, type SearchResult } from './ui/search';
import { initSkyPan } from './ui/skyPan';
import { createStats } from './ui/stats';
import { initStories } from './ui/stories';
import { initTargetLabel, storedTitle } from './ui/targetLabel';

const MAX_CHARS = 10000; // textarea의 maxLength와 같다
const DEBOUNCE_MS = 260;
const MAX_SAVE_TRIES = 3;
const CLEANUP_DELAY_MS = 500; // 입력이 멈춘 뒤 별자리를 지우기까지
const SIGN_OUT_TIMEOUT_MS = 10000;
type SignedIn = RemoteState & { account: string };

const FIRST_STORY = '2026'; // 이야기를 여러 개 두기 전에 저장한 글의 id

const confirmSample: ConfirmCopy = {
  title: '예시로 바꿀까요?', lines: ['지금 쓴 글이 예시 글로 바뀌어요.'], ok: '교체',
};
const confirmClear: ConfirmCopy = {
  title: '이 글을 지울까요?', lines: ['지금 보이는 글만 지워요.', '지운 뒤 뜨는 알림에서 되돌릴 수 있어요.'], ok: '글 지우기',
};

const ACCOUNT_MESSAGES = {
  signInFailed: '로그인하지 못했어요. 다시 눌러 주세요.',
  expired: '로그인이 풀렸어요. 글은 이 브라우저에 남아 있어요.',
  undecided: '어느 글을 남길지 고르지 않아 계정에 저장하지 않아요. 새로고침하면 다시 물어볼게요.',
  saveFailed: '원격 저장소에 저장하지 못해 로그아웃하지 않았어요. 잠시 뒤 다시 눌러 주세요.',
  loadFailed: '계정의 글을 불러오지 못해 저장을 멈췄어요. 새로고침하면 다시 저장해요.',
  aiFailed: 'AI 분석 설정을 바꾸지 못했어요. 잠시 뒤 다시 눌러 주세요.',
  renameFailed: '이름을 저장하지 못했어요. 잠시 뒤 다시 눌러 주세요.',
  storyKept: '저장하지 못해 이야기를 바꾸지 않았어요. 잠시 뒤 다시 눌러 주세요.',
  storyLoadFailed: '이야기를 불러오지 못했어요. 잠시 뒤 다시 눌러 주세요.',
  storyGone: '다른 곳에서 삭제한 이야기예요.',
  storyAdded: '이 브라우저의 글을 새 이야기로 추가했어요. 다른 이야기는 일지 위의 제목을 누르면 볼 수 있어요.',
  storyFull: '이야기를 더 만들 수 없어요. 안 쓰는 이야기를 삭제하고 다시 해 주세요.',
  storyCreateFailed: '이야기를 만들지 못했어요. 잠시 뒤 다시 눌러 주세요.',
  storyDeleteFailed: '이야기를 삭제하지 못했어요. 잠시 뒤 다시 눌러 주세요.',
  addFailed: '이 브라우저의 글을 계정에 저장하지 못했어요. 글은 이 브라우저에 남아 있어요. 새로고침하면 다시 저장해요.',
  addFull: '이야기를 더 만들 수 없어 이 브라우저의 글을 계정에 저장하지 않아요. 글은 이 브라우저에 남아 있어요. 글을 복사해 두고 모두 지운 뒤 새로고침하면 이야기 목록을 볼 수 있어요.',
  signOutFailed: '로그아웃하지 못했어요. 잠시 뒤 다시 눌러 주세요.',
  deleting: '계정을 삭제하는 중이에요.',
  deleted: '계정을 삭제했어요.',
  deleteFailed: '계정을 삭제하지 못했어요. 잠시 뒤 다시 눌러 주세요.',
  keptUnsaved: '로그아웃했어요. 그사이 바뀐 글은 이 브라우저에 남겨 뒀어요. 다시 로그인하면 계정에 올라가요.',
};

// 핫 리로드는 모듈을 다시 실행해 모듈 변수가 초기화되므로, 시작 표시는 문서에 남긴다.
function alreadyStarted(): boolean {
  const root = document.documentElement;
  if (root.dataset.observatory !== 'started') {
    root.dataset.observatory = 'started';
    return false;
  }
  // 개발 중 핫 리로드: 같은 화면에 두 번 붙이지 않고 새 코드로 다시 불러온다
  if (process.env.NODE_ENV !== 'production') window.location.reload();
  return true;
}

function initLegend(sky: SVGSVGElement) {
  const legend = $('.legend');
  function filter(next: string | null) {
    legend.querySelectorAll<HTMLButtonElement>('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.filter === next)));
    legend.classList.toggle('filtering', Boolean(next));
    if (next) sky.dataset.filter = next;
    else delete sky.dataset.filter;
  }
  legend.addEventListener('click', (event) => {
    const button = (event.target as Element).closest<HTMLButtonElement>('button[data-filter]');
    if (!button) return;
    filter(button.getAttribute('aria-pressed') === 'true' ? null : button.dataset.filter ?? null);
  });
  return () => filter(null);
}

export function startApp() {
  // 로그인했을 때만 붙는다
  let remote: ReturnType<typeof createRemoteSync> | null = null;
  let records: readonly ConstellationRecord[] = [];
  let starTypes: StarTypes = readStarTypes();
  let applyingRemote = false; // 저장소 값을 화면에 옮기는 중에는 못 올린 변경으로 세지 않는다
  let lastText: string | null = null;
  let lastRecords: string | null = null;
  let engineChecked = false; // AI 엔진이 있는지 확인했다
  let lastStatus: AnalyzeStatus | null = null;
  let quiet = true; // 입력이 멈춰 있다
  let settled: { text: string; graph: Graph } | null = null; // 입력이 멈췄을 때의 글과 별. 다음에 멈췄을 때와 견준다
  let quietTimer: ReturnType<typeof setTimeout> | undefined;
  let leaving = false; // 로그아웃해 브라우저 값을 지운 뒤에는 다시 저장하지 않는다
  if (alreadyStarted()) return;

  const input = $<HTMLTextAreaElement>('#journal');
  const sky = $<SVGSVGElement>('#sky');
  const charCount = $('#char-count');
  let latest: Graph = { nodes: [], edges: [], sentences: [] };
  const ambient = createAmbient();
  const guide = initGuide({
    sound: ambient,
    turnOnSound: () => setSound(true),
    onWrite: startWriting,
    onReopen() {
      clist.close();
      search.close();
      pick(null);
    },
  });
  // 그래프가 바뀌면 같은 별을 다시 고르므로, 고른 별이 바뀔 때만 울린다
  let soundedId: string | null = null;
  let primed = false;

  const constellation = createConstellation(sky, {
    onSelect: (node, neighborIds) => {
      renderDetail(node, neighborIds);
      cnames.showFor(node);
      skyPan.show(node?.id ?? null);
      found = null;
      if (node) search.close(); // 상세 패널과 겹치지 않게 닫는다
      if (node && node.id !== soundedId) {
        ambient.star(node.type, node.label);
        guide.did('pick');
      }
      soundedId = node?.id ?? null;
    },
    onRest: () => skyPan.follow(),
  });
  const skyPan = initSkyPan((id) => constellation.spotOf(id));
  const pick = (id: string | null) => {
    constellation.select(id);
    if (hovered) lightSentence();
  };
  const clist = initConstellationList({ getGraph: () => latest, onPick: pick, onRemove: (id) => cnames.remove(id) });
  const cnames = initConstellationNames({
    membersOf: (anchor) => constellation.membersOf(anchor),
    onChange: (next) => {
      const json = JSON.stringify(next);
      if (lastRecords !== null && json !== lastRecords && !applyingRemote) markEdited();
      // next는 늘 같은 배열이라 records와 견줄 수 없다
      const before: ConstellationRecord[] = JSON.parse(lastRecords ?? '[]');
      const named = lastRecords !== null && !applyingRemote && next.some((c) => !before.some((b) => b.id === c.id && b.name === c.name));
      lastRecords = json;
      records = next;
      constellation.setConstellations(next);
      clist.setConstellations(next);
      remote?.saveConstellations(next);
      if (named) guide.did('name');
    },
  });
  const renderDetail = createDetail({
    getGraph: () => latest,
    onPick: pick,
    onType(id, type) {
      commitInput();
      setStarTypes(withStarType(starTypes, id, type));
      markEdited();
      saveText();
    },
    onAlike: (sentence) => search.findAlike(sentence),
  });
  const saveText = () => remote?.saveStory({ title: label.title, text: input.value, starTypes });
  function setStarTypes(next: StarTypes) {
    starTypes = next;
    writeStarTypes(next);
    analyzer.setTypes(next);
  }
  const analyzer = createAnalyzer({
    fast: rulesEngine,
    onResult(graph, status) {
      // 저장된 글을 처음 불러올 때가 아니라, 쓰는 동안 새로 뜬 별만 울린다
      if (primed) {
        const before = new Set(latest.nodes.map((n) => n.id));
        const arrived = graph.nodes.filter((n) => !before.has(n.id));
        ambient.arrive(arrived);
        if (arrived.length) guide.did('write');
      }
      latest = graph;
      constellation.update(graph, status.forming);
      if (hovered ?? found) lightSentence();
      cnames.graphChanged();
      renderStats(graph, status);
      clist.refresh();
      lastStatus = status;
      cleanUpConstellations();
    },
  });
  let hovered: string | null = null;
  let found: string | null = null; // 검색 결과에서 고른 문장
  function lightSentence(): boolean {
    const { nodes, sentences } = latest;
    const sentence = hovered ?? found;
    const ids = nodes.filter((n) => [...n.sentences].some((i) => sentences[i] === sentence)).map((n) => n.id);
    constellation.light(ids);
    return ids.length > 0;
  }
  initSentenceHover(input, (sentence) => {
    hovered = sentence;
    lightSentence();
  });
  const renderStats = createStats({ onPick: pick, hasDeep: () => analyzer.hasDeep });

  // 글을 고쳐 중심별이 사라지면 그 별자리를 지우고 알린다. 되돌리면 사라진 글도 되살린다.
  // 알림이 떠 있는 동안 그 말을 다시 써도 별자리가 돌아온다
  const journalMarks = initJournalMarks(input);
  const cleanupNotice = initCleanupNotice((undone) => {
    commitInput();
    cnames.restore(undone.map(({ record }) => record));
    const { text, marks } = restoreText(input.value, undone);
    if (text === input.value || text.length > MAX_CHARS) return;
    input.value = text;
    refresh();
    waitForQuiet();
    journalMarks.show(marks);
  });
  let replaced = false; // 글을 통째로 바꿨다. 사라진 별자리는 그 알림이 글과 함께 되돌린다
  function cleanUpConstellations() {
    if (!quiet) return; // 쓰는 중에 잠깐 뜬 별로 되살리지 않는다
    const present = new Set(latest.nodes.map((n) => n.id));
    const back = cleanupNotice.takeBack(present);
    if (back.length) cnames.restore(back);
    // AI 엔진만 찾는 별도 있으므로, 그 엔진이 있으면 이 글을 끝까지 읽은 뒤에 본다
    if (!engineChecked || !lastStatus || !lastStatus.done) return;
    const before = settled;
    settled = { text: input.value, graph: latest };
    const whole = replaced;
    replaced = false;
    if (!before || before.text === input.value) return;
    const was = new Map(before.graph.nodes.map((n) => [n.id, n]));
    const gone = lostByEdit(records, before.graph, latest);
    if (!gone.length) return;
    const edit = { before: before.text, after: input.value, count: gone.length };
    cnames.removeMany(gone);
    if (whole) return;
    guide.close(); // 알림과 같은 자리에 뜬다
    cleanupNotice.add(gone.map((record) => ({
      record, edit, sentences: [...was.get(record.anchor)!.sentences].map((i) => before.graph.sentences[i]),
    })));
  }
  function waitForQuiet() {
    holdCleanup();
    quietTimer = setTimeout(() => {
      quiet = true;
      cleanUpConstellations();
    }, CLEANUP_DELAY_MS);
  }
  function holdCleanup() {
    clearTimeout(quietTimer);
    quiet = false;
  }

  function renderCount() {
    const count = input.value.length; // maxLength와 같은 기준(UTF-16)으로 센다
    charCount.textContent = count ? `${count.toLocaleString('ko-KR')} / ${MAX_CHARS.toLocaleString('ko-KR')}자` : '';
    charCount.classList.toggle('full', count >= MAX_CHARS);
  }

  function refresh() {
    if (leaving) return;
    // 멈췄던 탭에서는 이야기가 바뀐 것을 storage 이벤트보다 먼저 만날 수 있다. 이 글은 원래 이야기에만 올린다
    if (remote && readStored(STORAGE_KEYS.story) !== storyId) return void saveText();
    renderCount();
    analyzer.update(input.value);
    store(STORAGE_KEYS.journal, input.value);
    if (lastText !== null && input.value !== lastText && !applyingRemote) markEdited();
    lastText = input.value;
    saveText();
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  input.addEventListener('input', () => {
    renderCount();
    journalMarks.hide();
    waitForQuiet();
    clearTimeout(timer);
    timer = setTimeout(commitInput, DEBOUNCE_MS);
  });
  // 기다리던 입력이 있으면 바로 반영한다
  function commitInput() {
    if (timer === undefined) return;
    clearTimeout(timer);
    timer = undefined;
    refresh();
  }

  const confirmThen = createConfirm();
  function putText(text: string, types: StarTypes) {
    input.value = text;
    journalMarks.hide();
    if (!text) pick(null);
    clearFilter();
    waitForQuiet(); // 종류를 비울 때 이전 글의 별이 새 글의 별로 남지 않게 먼저 멈춘다
    setStarTypes(types);
    refresh();
    clearSearch();
    void saveAll(); // 다음 예시 질문을 지운 글로 만들지 않게 바로 저장한다
  }
  function replaceText(text: string) {
    commitInput();
    const before = { ...localValues(), constellations: [...records] };
    replaced = true;
    putText(text, []);
    input.focus();
    if (!before.text.trim()) return;
    guide.close(); // 알림과 같은 자리에 뜬다
    cleanupNotice.offer(text ? '예시 글로 바꿨어요.' : '별이 사라졌어요.', () => {
      commitInput();
      const back = textBefore(before.text, text, input.value);
      if (back.length > MAX_CHARS) return `되돌리면 ${MAX_CHARS.toLocaleString('ko-KR')}자가 넘어요. 새로 쓴 글을 줄이고 다시 눌러 주세요.`;
      cnames.restore(before.constellations);
      putText(back, starTypes.reduce((types, [id, type]) => withStarType(types, id, type), before.starTypes));
      return null;
    });
  }
  $('#sample').addEventListener('click', (event) => {
    if (input.value === SAMPLE) return input.focus(); // 이미 예시 글이면 바꿀 것이 없다
    const action = () => replaceText(SAMPLE);
    if (!input.value.trim()) return action();
    return confirmThen(confirmSample, event.currentTarget as HTMLElement, action);
  });
  $('#clear').addEventListener('click', (event) => {
    const action = () => replaceText('');
    if (!input.value.trim()) return action();
    return confirmThen(confirmClear, event.currentTarget as HTMLElement, action);
  });

  const clearFilter = initLegend(sky);
  initResizeHandle($('.layout'), $('#resize-handle'));
  // 휴대폰에서 글을 고치고 서랍을 닫을 때 별이 출렁이지 않게, 밤하늘이 드러나기 전에 자리를 다 잡아 둔다
  function settleSky() {
    commitInput();
    constellation.settle();
  }
  const drawer = initDrawer({
    paper: $('#paper'), body: $('#paper-body'), handle: $('#drawer-handle'), closeButton: $('#drawer-close'), scrim: $('#drawer-scrim'),
    onToggle: (open) => {
      cleanupNotice.place(open);
      if (!open) settleSky();
    },
  });
  // 손잡이를 끌어 내리면 닫히기 전부터 밤하늘이 보인다
  $('#drawer-handle').addEventListener('pointerdown', () => { if (drawer.isOpen) settleSky(); });
  // 빈 하늘 문구를 누르면 일지에 바로 쓰게 한다(모바일은 서랍부터 연다)
  async function startWriting() {
    // 전체 화면에는 일지가 보이지 않는다
    if (document.fullscreenElement) await document.exitFullscreen();
    drawer.open();
    input.focus();
  }
  $('.empty-text').addEventListener('click', startWriting);

  initPanelPlace($('#panel'), $('#paper-body'), $<HTMLDialogElement>('#panel-pop'), $('#panel-btn'));
  const targetInput = $<HTMLInputElement>('#year-input');
  initPanel({
    box: $('#panel'),
    lock: $('#panel-lock'),
    hook: $('#panel-hook'),
    cover: $('#panel-cover'),
    controls: [...document.querySelectorAll<HTMLButtonElement>('#panel .toggle-switch'), targetInput],
    onKey: ambient.key,
    onCover: ambient.cover,
    onStuck: ambient.stuck,
  });
  // 한글 조합이 끝날 때는 글자가 그대로여도 입력 이벤트가 온다
  [input, targetInput].forEach((field) => {
    let before = '';
    field.addEventListener('beforeinput', () => { before = field.value; });
    field.addEventListener('input', () => { if (field.value !== before) ambient.type(); });
  });
  bindSwitch($('#redlight'), (on) => {
    document.body.classList.toggle('red-light', on);
    ambient.flip(on);
  });
  bindSwitch($('#labels'), (on) => {
    sky.classList.toggle('hide-labels', !on);
    ambient.flip(on);
  });

  $('#detail-close').addEventListener('click', () => pick(null));
  // 범례·버튼 줄의 틈을 눌러도 선택을 푼다. 모바일에서는 범례 줄이 위쪽 하늘을 덮는다
  $('.sky-wrap').addEventListener('pointerdown', (event) => {
    const target = event.target as Element;
    if (target.matches('.legend, .sky-tools')) pick(null);
  });
  // Esc는 가장 위에 열린 것 하나만 닫는다: 확인·계정·조종 패널 팝업(스스로 닫힘) → 모바일 서랍 → 별자리 목록 → 기억 찾기 → 고른 별 → 길잡이
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || document.querySelector('dialog[open]') || account.isOpen || storyMenu.isOpen) return;
    if (drawer.isOpen) drawer.close();
    else if (clist.isOpen) clist.close();
    else if (search.isOpen) search.close();
    else if (soundedId) pick(null);
    else if (guide.isOpen) guide.close();
  });
  initFullscreen($('.sky-wrap'), $('#fullscreen'));
  const soundButtons = [$('#sound'), $('#cam-sound')];
  soundButtons.forEach((button) => {
    button.hidden = !ambient.supported;
    button.addEventListener('click', () => setSound(!ambient.on));
  });
  function setSound(on: boolean) {
    ambient.setOn(on);
    soundButtons.forEach((button) => button.setAttribute('aria-pressed', String(ambient.on)));
    if (ambient.on) store(STORAGE_KEYS.sound, 'on');
    else removeStored(STORAGE_KEYS.sound);
  }
  if (ambient.supported && readStored(STORAGE_KEYS.sound) === 'on') {
    // 브라우저는 사용자가 누르기 전의 소리를 막으므로, 처음 누를 때 이어서 켠다
    const resume = (event: Event) => {
      if (navigator.userActivation?.hasBeenActive === false) return;
      ['pointerup', 'keydown'].forEach((type) => removeEventListener(type, resume, true));
      // 소리 버튼을 누른 것이면 그 버튼이 켜고 끈다
      if (!soundButtons.some((button) => button.contains(event.target as Node))) setSound(true);
    };
    ['pointerup', 'keydown'].forEach((type) => addEventListener(type, resume, true));
  }

  const label = initTargetLabel(targetInput, sky, (title) => {
    storyMenu.rename(title);
    markEdited();
    saveText();
  });

  const camera = initCamera({
    takeSky: () => constellation.snapshot(), getTitle: () => label.title,
    namesShown: () => !sky.classList.contains('hide-labels'), flip: ambient.flip, sounds: ambient.camera,
  });
  [$('#cam-btn'), $('#cam-sky-btn')].forEach((button) => button.addEventListener('click', () => {
    // 서랍에 가려진 별은 자리를 덜 잡았을 수 있다
    if (drawer.isOpen) settleSky();
    else commitInput();
    camera.open();
  }));

  input.value = (readStored(STORAGE_KEYS.journal) ?? '').slice(0, MAX_CHARS);
  analyzer.setTypes(starTypes);
  refresh();
  primed = true;

  let accountId: string | null = null; // 이 화면이 알고 있는 계정
  let storyId = readStored(STORAGE_KEYS.story) ?? FIRST_STORY; // 이 화면에 열린 이야기
  let aiStatus: AiStatus = {};
  let aiChecks = 0;
  function applyAi(status: AiStatus) {
    aiStatus = status;
    const on = Boolean(status.enabled && status.on);
    if (on !== analyzer.hasDeep) analyzer.setDeep(on ? createLlmEngine(storyId, refreshAi, status.saved) : null);
    account.showAi(status);
    showSearch();
  }
  // 확인하지 못했으면 앞서 알던 설정을 그대로 두고 false를 돌려준다
  async function refreshAi(): Promise<boolean> {
    aiChecks += 1;
    const check = aiChecks;
    const status = await loadAiStatus(storyId);
    if (check !== aiChecks) return true; // 더 늦게 물은 답을 쓴다
    if (status) applyAi(status);
    return Boolean(status);
  }
  // 저장을 멈춘다. 이야기를 바꾸면 저장하지 않은 글을 잃으므로 목록도 감춘다
  function detach() {
    remote?.stop();
    remote = null;
    storyMenu.hide();
  }
  // 로그인이 풀렸거나 다른 탭에서 계정이 바뀌었다
  const expire = () => {
    detach();
    showSignedOut();
    account.notify(ACCOUNT_MESSAGES.expired);
  };
  // 다른 기기나 탭에서 계정의 글을 바꿨다. 덮지 않고, 처음 열 때처럼 무엇을 남길지 다시 정한다
  let reconnecting: Promise<void> | null = null;
  const reconnect = async () => {
    detach();
    if (!(await connectAccount())) account.notify(ACCOUNT_MESSAGES.loadFailed);
  };
  const account = initAccount({
    onOpen: () => void refreshAi(),
    async onSignIn() {
      commitInput();
      try {
        await signIn('google', { callbackUrl: '/' });
      } catch {
        account.notify(ACCOUNT_MESSAGES.signInFailed);
      }
    },
    async onSignOut() {
      const notice = await locked(leave);
      if (notice) account.notify(notice);
    },
    onDelete() {
      const synced = Boolean(remote); // 어느 글을 남길지 고르지 않았으면 브라우저의 글은 계정의 것이 아니다
      confirmThen({
        title: '계정을 삭제할까요?',
        lines: [
          '계정에 저장된 모든 이야기와 별자리, 이름이 사라져요.',
          synced ? '이 브라우저의 글도 함께 지워지고, 되돌릴 수 없어요.' : '되돌릴 수 없어요. 이 브라우저의 글은 남아요.',
        ],
        ok: '계정 삭제',
      }, $('#account-btn'), () => void removeAccount(synced));
    },
    async onToggleAi(on) {
      const result = accountId ? await saveAiOn(accountId, on) : 'signed-out';
      if (result === 'signed-out') return expire();
      if (result === 'failed') account.notify(ACCOUNT_MESSAGES.aiFailed);
      if (!(await refreshAi())) applyAi({ ...aiStatus, on: result === 'saved' ? on : !on });
    },
    async onRename(username) {
      const result = accountId ? await saveUsername(accountId, username) : 'signed-out';
      if (result === 'signed-out') {
        expire();
        return null;
      }
      return result ?? { error: ACCOUNT_MESSAGES.renameFailed };
    },
  });

  async function removeAccount(synced: boolean) {
    const layout = $('.layout');
    layout.inert = true;
    holdCleanup();
    account.notify(ACCOUNT_MESSAGES.deleting);
    const result = accountId ? await deleteAccount(accountId) : 'signed-out';
    if (result !== 'deleted') {
      layout.inert = false;
      if (result === 'failed') return account.notify(ACCOUNT_MESSAGES.deleteFailed);
      return expire();
    }
    detach();
    // 서버는 삭제한 계정의 쿠키를 받지 않으므로, 쿠키를 지우지 못해도 로그인은 이미 풀렸다
    await signOutWithin();
    if (synced) forgetAccount();
    window.location.replace('/?deleted');
  }

  // 응답이 없으면 화면을 잠근 채 기다리지 않는다. 늦게라도 로그아웃되면 다음 저장 때 알게 된다
  const signOutWithin = () => Promise.race([
    signOut({ redirect: false }).then(() => true, () => true),
    new Promise<boolean>((resolve) => { setTimeout(resolve, SIGN_OUT_TIMEOUT_MS, false); }),
  ]);

  // 이 브라우저에서 계정의 글을 지운다. 부른 뒤에는 화면을 새로 연다
  function forgetAccount() {
    leaving = true;
    // 다른 탭은 계정 표시가 지워지는 것을 보고 새로고침하므로 맨 뒤에 지운다
    [STORAGE_KEYS.journal, STORAGE_KEYS.starTypes, STORAGE_KEYS.constellations, STORAGE_KEYS.target, STORAGE_KEYS.story, STORAGE_KEYS.unsynced, STORAGE_KEYS.known, STORAGE_KEYS.edited, STORAGE_KEYS.account]
      .forEach(removeStored);
  }

  // 저장을 마치는 동안 글과 별자리를 바꾸지 못하게 한다
  async function locked<T>(work: () => Promise<T>): Promise<T> {
    const layout = $('.layout');
    layout.inert = true;
    try {
      return await work();
    } finally {
      layout.inert = false;
    }
  }

  // 이 이야기에서 바뀐 값을 모두 올린다. 마지막 값까지 저장됐으면 true
  async function saveAll(): Promise<boolean> {
    // 올리는 동안 다른 탭에서 이어 쓰면 다시 올린다. 계속 쓰고 있으면 끝없이 기다리지 않는다
    for (let tries = 0; remote && tries < MAX_SAVE_TRIES; tries += 1) {
      if (hasUnsynced()) {
        // 다른 탭이 못 올린 변경도 있을 수 있어, 이 탭의 값이 아니라 브라우저에 저장된 값을 올린다
        remote.adoptKnown();
        remote.saveStory(readStory());
        const stored = readConstellations();
        remote.saveConstellations(stored.writable ? stored.records : records);
      }
      const saved = await remote.flush();
      if (!remote) await reconnecting; // 다른 탭이 먼저 저장했으면 다시 이은 뒤 마저 올린다
      else if (!saved) return false;
      else if (!hasUnsynced()) return true;
    }
    return false;
  }

  // 저장을 마친 뒤에만 로그아웃하고, 로그아웃이 확인된 뒤에만 브라우저의 글을 지운다. 알릴 말이 있으면 돌려준다
  async function leave(): Promise<string | null> {
    commitInput();
    holdCleanup(); // 저장을 마치는 동안 별자리를 바꾸지 않는다
    const synced = Boolean(remote);
    if (remote) {
      const saved = await saveAll();
      if (!remote) return null; // 저장하다가 로그인이 풀린 것을 알았다. 안내는 이미 떴다
      if (!saved) return ACCOUNT_MESSAGES.saveFailed;
    }
    if (!(await signOutWithin())) return ACCOUNT_MESSAGES.signOutFailed;
    const after = await fetchRemote();
    if (!after || after.account) return ACCOUNT_MESSAGES.signOutFailed;
    detach();
    showSignedOut();
    if (!synced) return null; // 계정에 저장하지 않던 글이라 브라우저에 남긴다
    if (hasUnsynced()) return ACCOUNT_MESSAGES.keptUnsaved; // 로그아웃하는 동안 다른 탭에서 글을 바꿨다
    forgetAccount();
    window.location.reload();
    return null;
  }

  // 다른 탭에서 로그인하거나 로그아웃하면 새로고침해 같은 상태로 맞춘다
  window.addEventListener('storage', (event) => {
    if (event.key === STORAGE_KEYS.story && event.oldValue && event.newValue) {
      // 다른 탭에서 이야기를 바꿨다. 쓰던 글은 브라우저에 적지 않고 원래 이야기에만 올린다(새로고침할 때 바로 보낸다)
      if (timer !== undefined) saveText();
      clearTimeout(timer);
      leaving = true;
      window.location.reload();
      return;
    }
    if (event.key !== STORAGE_KEYS.account) return;
    remote?.stop();
    if (event.newValue === null) {
      leaving = true;
    } else if (timer !== undefined) {
      // 쓰던 글은 새 계정의 것이 아니다. 앞 계정의 글로 되돌려 적어, 새로 열 때 어느 글을 남길지 묻게 한다
      commitInput();
      if (event.oldValue === null) removeStored(STORAGE_KEYS.account);
      else store(STORAGE_KEYS.account, event.oldValue);
    }
    window.location.reload();
  });

  // 계정이나 다른 탭의 값을 이 화면에 옮긴다
  function applyValues({ title, text, starTypes: types, constellations }: Snapshot) {
    primed = false; // 불러온 별은 새로 뜬 별처럼 울리지 않는다
    applyingRemote = true;
    // 앞 글에서 지운 별자리를 이 글에 되살리지 않는다
    holdCleanup();
    settled = null;
    cleanupNotice.clear();
    clearFilter();
    journalMarks.hide();
    label.set(title);
    input.value = text.slice(0, MAX_CHARS);
    setStarTypes(types);
    refresh();
    cnames.replaceAll(constellations);
    applyingRemote = false;
    quiet = true;
    cleanUpConstellations();
    primed = true;
  }

  const localValues = (): Snapshot => ({ title: label.title, text: input.value, starTypes, constellations: records });

  // 다른 탭이 그사이 저장한 값이 있으면 이 화면에 옮긴다. 낡은 값을 보고 정하지 않게 한다
  function adoptStored() {
    commitInput();
    const text = readStored(STORAGE_KEYS.journal) ?? input.value;
    const { records: constellations, writable } = readConstellations();
    const stored = { title: storedTitle(), text, starTypes: readStarTypes(), constellations: writable ? constellations : records };
    if (JSON.stringify(stored) !== JSON.stringify(localValues())) applyValues(stored);
  }

  // 이 화면과 브라우저의 글을 계정의 한 이야기에 잇는다. 글을 옮기는 것과 한 번에 끝나, 글과 이야기가 어긋난 채 남지 않는다
  function attach({ account: owner, stories, versions }: Pick<SignedIn, 'account' | 'stories' | 'versions'>, id: string) {
    if (id !== storyId) {
      storyId = id;
      analyzer.setDeep(null);
      void refreshAi(); // 분석 요청에 이 이야기의 id를 싣게 한다
    }
    store(STORAGE_KEYS.story, id);
    store(STORAGE_KEYS.account, owner);
    storyMenu.show(stories, id);
    storyMenu.rename(label.title);
    remote = createRemoteSync({ account: owner, story: id, versions, onSignedOut: expire, onChanged: () => { reconnecting = reconnect(); } });
    showSearch();
  }

  // 계정의 이야기를 열어 화면의 글을 바꾼다. 앞 이야기의 저장은 이미 끝나 있어야 한다
  function openStory(stored: SignedIn, story: NonNullable<RemoteState['story']>) {
    detach();
    pick(null);
    if (story.id !== storyId) analyzer.setDeep(null); // 같은 문장이라도 결과는 이야기마다 따로 읽고 저장한다
    store(STORAGE_KEYS.story, story.id);
    applyValues({ ...story, constellations: stored.constellations });
    store(STORAGE_KEYS.edited, story.updatedAt);
    clearUnsynced();
    attach(stored, story.id);
  }

  // 계정의 글을 불러오지 못했으면 false
  async function connectAccount(): Promise<boolean> {
    const wanted = readStored(STORAGE_KEYS.story) ?? (readStored(STORAGE_KEYS.account) ? FIRST_STORY : null);
    const stored = await fetchRemote(wanted);
    if (!stored) return false;
    if (!stored.account) {
      showSignedOut();
      return true;
    }
    accountId = stored.account;
    account.show('signed-in', stored.username);
    adoptStored();
    const last = readStored(STORAGE_KEYS.account);
    const { story } = stored;
    const found = story?.id === wanted;
    // 새로 만든 id는 겹치지 않으므로, 계정에 있으면 이 브라우저가 만들고 응답을 받지 못한 이야기다
    const own = last === stored.account || (found && wanted !== FIRST_STORY);
    let action = decideSync({
      remote: story && { ...story, constellations: stored.constellations },
      local: localValues(),
      owner: own ? 'same' : last === null ? 'unknown' : 'other',
      unsynced: hasUnsynced(),
      changed: changedElsewhere(stored.versions),
      deleted: own && !found,
    });
    if (action === 'ask' || action === 'ask-add') {
      const keep = await account.askKeep(action === 'ask' ? { account: story?.updatedAt, browser: readStored(STORAGE_KEYS.edited) } : null);
      if (!keep) {
        account.notify(ACCOUNT_MESSAGES.undecided);
        return true;
      }
      if (keep === 'browser') {
        adoptStored(); // 묻는 동안 다른 탭에서 이어 쓴 글까지 올린다
        action = action === 'ask' ? 'push' : 'add';
      } else if (story) {
        action = 'pull';
      } else {
        applyValues({ title: DEFAULT_TITLE, text: '', starTypes: [], constellations: [] });
        action = 'add';
      }
    }
    if (action === 'add') {
      await addStory(stored as SignedIn);
      return true;
    }
    if (!story) return true;
    if (action === 'pull') {
      openStory(stored as SignedIn, story);
      return true;
    }
    // 브라우저의 별자리를 읽지 못했으면 빈 목록이 계정의 별자리를 덮지 않게, 계정의 것을 이어 쓴다
    if (!readConstellations().writable) applyValues({ ...localValues(), constellations: stored.constellations });
    if (action === 'none' || (!own && label.title === DEFAULT_TITLE)) label.set(story.title);
    // 올리다가 탭을 닫아도 다음에 열 때 다시 올리도록, 계정을 적기 전에 표시한다
    if (action === 'push') markUnsynced();
    else clearUnsynced();
    attach(stored as SignedIn, story.id);
    if (action === 'push') {
      saveText();
      remote!.saveConstellations(records);
    }
    return true;
  }

  // 브라우저의 글로 새 이야기를 만든다
  async function addStory(stored: SignedIn): Promise<void> {
    const id = newId();
    const version = newId();
    label.set(titleForAdded(label.title, stored.stories.length));
    const values = localValues();
    markUnsynced();
    store(STORAGE_KEYS.story, id);
    rememberCreated(version);
    const result = await createStory(stored.account, id, version, values);
    if (result === 'signed-out') return expire();
    if (result !== 'ok') return account.notify(result === 'refused' ? ACCOUNT_MESSAGES.addFull : ACCOUNT_MESSAGES.addFailed);
    if (JSON.stringify(localValues()) === JSON.stringify(values)) clearUnsynced();
    attach({ ...stored, stories: [{ id, title: values.title }, ...stored.stories], versions: { story: version, constellations: version } }, id);
    if (hasUnsynced()) { // 만드는 동안 이어 쓴 글
      saveText();
      remote!.saveConstellations(records);
    }
    if (stored.stories.length) account.notify(ACCOUNT_MESSAGES.storyAdded);
  }

  // 지금 이야기를 모두 저장한 뒤에만 다른 이야기를 연다. 알릴 말이 있으면 돌려준다
  async function switchStory(id: string): Promise<string | null> {
    commitInput();
    holdCleanup();
    const saved = await saveAll();
    if (!remote) return null; // 저장하다가 알게 된 일은 이미 안내했다
    if (!saved) return ACCOUNT_MESSAGES.storyKept;
    const stored = await fetchRemote(id);
    if (!stored) return ACCOUNT_MESSAGES.storyLoadFailed;
    if (stored.account !== accountId || !stored.account) {
      expire();
      return null;
    }
    if (stored.story?.id !== id) {
      storyMenu.show(stored.stories, storyId);
      return ACCOUNT_MESSAGES.storyGone;
    }
    openStory(stored as SignedIn, stored.story);
    return null;
  }

  // 계정에 이어진 글만 찾을 수 있다
  const showSearch = () => search.setEnabled(Boolean(remote && aiStatus.enabled && aiStatus.on));
  // 지운 글의 문장과 예시 질문이 남지 않게 한다
  function clearSearch() {
    search.reset();
    forgetExamples();
  }
  function showSignedOut() {
    showSearch();
    forgetExamples();
    account.show('signed-out');
  }
  async function findMemories(asked: Asked): Promise<SearchResult> {
    commitInput();
    if (!(await saveAll()) || !accountId) return 'failed'; // 방금 쓴 글도 찾을 수 있게 먼저 저장한다
    const result = await requestSearch(accountId, asked);
    if (result === 'signed-out') expire();
    return result;
  }
  $('#clist-btn').addEventListener('click', () => search.close());
  const search = initSearch({
    getAccount: () => accountId,
    onWait: (on) => constellation.wait(on),
    onOpen() {
      clist.close();
      pick(null);
    },
    onClose() {
      found = null;
      lightSentence();
      journalMarks.hide();
    },
    search: (query) => findMemories({ query }),
    searchAlike: (text) => findMemories({ from: { story: storyId, text } }),
    async onPick({ story, text }) {
      if (story !== storyId) await runStory(() => switchStory(story));
      if (story !== storyId) return 'failed';
      pick(null);
      found = text;
      const range = sentenceRanges(input.value).find(([from, to]) => input.value.slice(from, to) === text);
      if (range) journalMarks.show([range]);
      return lightSentence() ? 'shown' : 'starless';
    },
  });

  async function newStory(title: string): Promise<string | null> {
    commitInput();
    holdCleanup();
    const saved = await saveAll();
    if (!remote || !accountId) return null;
    if (!saved) return ACCOUNT_MESSAGES.storyKept;
    const id = newId();
    const result = await createStory(accountId, id, newId(), { title, text: '', starTypes: [], constellations: [] });
    if (result === 'signed-out') {
      expire();
      return null;
    }
    if (result !== 'ok') return result === 'refused' ? ACCOUNT_MESSAGES.storyFull : ACCOUNT_MESSAGES.storyCreateFailed;
    return switchStory(id);
  }

  async function removeStory(): Promise<string | null> {
    const current = remote;
    if (!current || !accountId) return null;
    commitInput();
    holdCleanup();
    await current.flush(); // 보내던 저장이 삭제한 뒤에 닿아 다른 곳에서 삭제한 것으로 보이지 않게 한다
    if (remote !== current) return null;
    const result = await deleteStory(accountId, storyId);
    if (result === 'signed-out') {
      expire();
      return null;
    }
    if (result !== 'ok') return ACCOUNT_MESSAGES.storyDeleteFailed;
    detach();
    clearUnsynced();
    clearSearch();
    return (await connectAccount()) ? null : ACCOUNT_MESSAGES.loadFailed;
  }

  async function runStory(work: () => Promise<string | null>) {
    const notice = await locked(work);
    waitForQuiet();
    storyMenu.focus();
    if (notice) account.notify(notice);
  }
  const storyMenu = initStories({
    onPick: (id) => void runStory(() => switchStory(id)),
    onCreate: async (title) => {
      const before = storyId;
      await runStory(() => newStory(title));
      if (storyId !== before) storyMenu.open();
    },
    onRename: (title) => label.rename(title),
    onDelete: (title) => confirmThen({
      title: '이야기를 삭제할까요?',
      lines: [`'${title}'의 글과 별자리가 모두 사라져요.`, '삭제한 이야기는 되돌릴 수 없어요.'],
      ok: '삭제',
    }, $('#story-btn'), () => void runStory(removeStory)),
  });

  // 비어 있던 브라우저에 계정의 글이 들어왔으면 처음 온 사람이 아니다
  const hadText = Boolean(input.value);
  void connectAccount().then(() => {
    if (!hadText && input.value) guide.close();
    else guide.start(hadText);
  });

  // 로그인을 취소했거나 실패하면 next-auth가 /?error=…로, 계정을 삭제하면 removeAccount가 /?deleted로 보낸다
  const query = new URLSearchParams(window.location.search);
  if (query.has('error') || query.has('deleted')) {
    account.notify(query.has('error') ? ACCOUNT_MESSAGES.signInFailed : ACCOUNT_MESSAGES.deleted);
    window.history.replaceState(null, '', window.location.pathname);
  }

  void refreshAi().then(() => {
    engineChecked = true;
    cleanUpConstellations();
  });
}
