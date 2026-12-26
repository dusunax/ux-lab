// 화면 동작을 한데 잇는다. 마크업은 app/observatory.tsx가 그린다.
import { signIn, signOut } from 'next-auth/react';
import { createAmbient } from './audio/ambient';
import { createAnalyzer } from './analysis/analyzer';
import { createLlmEngine, loadAiStatus, saveAiOn } from './analysis/engines/llm';
import { rulesEngine } from './analysis/engines/rules';
import type { AiStatus, AnalyzeStatus, Graph } from './analysis/types';
import { $ } from './dom';
import { SAMPLE } from './sample';
import { createConstellation } from './sky/constellation';
import { readStored, removeStored, store, STORAGE_KEYS } from './storage';
import { initAccount } from './ui/account';
import { initJournalMarks } from './ui/journalMarks';
import { initSentenceHover } from './ui/sentenceHover';
import { initCleanupNotice } from './ui/cleanupNotice';
import { createConfirm, type ConfirmCopy } from './ui/confirm';
import { restoreText } from './model/restoreText';
import { type ConstellationRecord, lostByEdit, readConstellations } from './model/constellations';
import {
  changedElsewhere, clearUnsynced, createRemoteSync, deleteAccount, fetchRemote, hasUnsynced, markEdited, markUnsynced, saveUsername,
} from './model/remoteStore';
import { readStarTypes, type StarTypes, withStarType, writeStarTypes } from './model/starTypes';
import { decideSync, type Snapshot } from './model/syncDecision';
import { initConstellationList } from './ui/constellationList';
import { initConstellationNames } from './ui/constellationNames';
import { createDetail } from './ui/detail';
import { initDrawer, initFullscreen, initPanelPlace, initResizeHandle } from './ui/layout';
import { bindSwitch, initPanel } from './ui/panel';
import { createStats } from './ui/stats';
import { initTargetLabel } from './ui/targetLabel';

const MAX_CHARS = 10000; // textarea의 maxLength와 같다
const DEBOUNCE_MS = 260;
const CLEANUP_DELAY_MS = 500; // 입력이 멈춘 뒤 별자리를 지우기까지
const SIGN_OUT_TIMEOUT_MS = 10000;

const CONFIRMS: Record<'sample' | 'clear', ConfirmCopy> = {
  sample: { title: '예시로 바꿀까요?', lines: ['지금 쓴 글이 예시 글로 바뀌어요.', '지금 글은 되돌릴 수 없어요.'], ok: '교체' },
  clear: { title: '일지를 모두 지울까요?', lines: ['쓴 글과 밤하늘의 별이 모두 사라져요.', '지운 글은 되돌릴 수 없어요.'], ok: '모두 지우기' },
};

const ACCOUNT_MESSAGES = {
  signInFailed: '로그인하지 못했어요. 다시 눌러 주세요.',
  expired: '로그인이 풀렸어요. 글은 이 브라우저에 남아 있어요.',
  undecided: '어느 글을 남길지 고르지 않아 계정에 저장하지 않아요. 새로고침하면 다시 물어볼게요.',
  saveFailed: '원격 저장소에 저장하지 못해 로그아웃하지 않았어요. 잠시 뒤 다시 눌러 주세요.',
  loadFailed: '계정의 글을 불러오지 못해 저장을 멈췄어요. 새로고침하면 다시 저장해요.',
  aiFailed: 'AI 분석 설정을 바꾸지 못했어요. 잠시 뒤 다시 눌러 주세요.',
  renameFailed: '이름을 저장하지 못했어요. 잠시 뒤 다시 눌러 주세요.',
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
  legend.addEventListener('click', (event) => {
    const button = (event.target as Element).closest<HTMLButtonElement>('button[data-filter]');
    if (!button) return;
    const next = button.getAttribute('aria-pressed') === 'true' ? null : button.dataset.filter ?? null;
    legend.querySelectorAll<HTMLButtonElement>('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.filter === next)));
    legend.classList.toggle('filtering', Boolean(next));
    if (next) sky.dataset.filter = next;
    else delete sky.dataset.filter;
  });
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
  // 그래프가 바뀌면 같은 별을 다시 고르므로, 고른 별이 바뀔 때만 울린다
  let soundedId: string | null = null;
  let primed = false;

  const constellation = createConstellation(sky, {
    onSelect: (node, neighborIds) => {
      renderDetail(node, neighborIds);
      cnames.showFor(node);
      if (node && node.id !== soundedId) ambient.star(node.type, node.label);
      soundedId = node?.id ?? null;
    },
  });
  const pick = (id: string | null) => {
    constellation.select(id);
    if (hovered) lightHovered();
  };
  const clist = initConstellationList({ getGraph: () => latest, onPick: pick, onRemove: (id) => cnames.remove(id) });
  const cnames = initConstellationNames({
    membersOf: (anchor) => constellation.membersOf(anchor),
    onChange: (next) => {
      const json = JSON.stringify(next);
      if (lastRecords !== null && json !== lastRecords && !applyingRemote) markEdited();
      lastRecords = json;
      records = next;
      constellation.setConstellations(next);
      clist.setConstellations(next);
      remote?.saveConstellations(next);
    },
  });
  const renderDetail = createDetail({
    getGraph: () => latest,
    onPick: pick,
    onType(id, type) {
      commitInput();
      setStarTypes(withStarType(starTypes, id, type));
      markEdited();
      remote?.saveJournal(input.value, starTypes);
    },
  });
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
        ambient.arrive(graph.nodes.filter((n) => !before.has(n.id)));
      }
      latest = graph;
      constellation.update(graph, status.forming);
      if (hovered) lightHovered();
      cnames.graphChanged();
      renderStats(graph, status);
      clist.refresh();
      lastStatus = status;
      cleanUpConstellations();
    },
  });
  let hovered: string | null = null;
  function lightHovered() {
    const { nodes, sentences } = latest;
    constellation.light(nodes.filter((n) => [...n.sentences].some((i) => sentences[i] === hovered)).map((n) => n.id));
  }
  initSentenceHover(input, (sentence) => {
    hovered = sentence;
    lightHovered();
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
  function cleanUpConstellations() {
    if (!quiet) return; // 쓰는 중에 잠깐 뜬 별로 되살리지 않는다
    const present = new Set(latest.nodes.map((n) => n.id));
    const back = cleanupNotice.takeBack(present);
    if (back.length) cnames.restore(back);
    // AI 엔진만 찾는 별도 있으므로, 그 엔진이 있으면 이 글을 끝까지 읽은 뒤에 본다
    if (!engineChecked || !lastStatus || !lastStatus.done) return;
    const before = settled;
    settled = { text: input.value, graph: latest };
    if (!before || before.text === input.value) return;
    const was = new Map(before.graph.nodes.map((n) => [n.id, n]));
    const gone = lostByEdit(records, before.graph, latest);
    if (!gone.length) return;
    const edit = { before: before.text, after: input.value, count: gone.length };
    cnames.removeMany(gone);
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
    renderCount();
    analyzer.update(input.value);
    store(STORAGE_KEYS.journal, input.value);
    if (lastText !== null && input.value !== lastText && !applyingRemote) markEdited();
    lastText = input.value;
    remote?.saveJournal(input.value, starTypes);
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
  function replaceText(text: string) {
    input.value = text;
    journalMarks.hide();
    if (!text) pick(null);
    waitForQuiet(); // 종류를 비울 때 이전 글의 별이 새 글의 별로 남지 않게 먼저 멈춘다
    setStarTypes([]);
    refresh();
    input.focus();
  }
  $('#sample').addEventListener('click', (event) => {
    if (input.value === SAMPLE) return input.focus(); // 이미 예시 글이면 바꿀 것이 없다
    const action = () => replaceText(SAMPLE);
    if (!input.value.trim()) return action();
    return confirmThen(CONFIRMS.sample, event.currentTarget as HTMLElement, action);
  });
  $('#clear').addEventListener('click', (event) => {
    const action = () => replaceText('');
    if (!input.value.trim()) return action();
    return confirmThen(CONFIRMS.clear, event.currentTarget as HTMLElement, action);
  });

  initLegend(sky);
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
  $('.empty-text').addEventListener('click', () => {
    drawer.open();
    input.focus();
  });

  initPanelPlace($('#panel'), $('#paper-body'), $<HTMLDialogElement>('#panel-pop'), $('#panel-btn'));
  const targetInput = $<HTMLInputElement>('#year-input');
  initPanel({
    box: $('#panel'),
    lock: $('#panel-lock'),
    hook: $('#panel-hook'),
    cover: $('#panel-cover'),
    controls: [...document.querySelectorAll<HTMLButtonElement>('#panel .toggle-switch'), targetInput],
  });
  initTargetLabel(targetInput, sky);
  bindSwitch($('#redlight'), (on) => document.body.classList.toggle('red-light', on));
  bindSwitch($('#labels'), (on) => sky.classList.toggle('hide-labels', !on));

  $('#detail-close').addEventListener('click', () => pick(null));
  // 범례·버튼 줄의 틈을 눌러도 선택을 푼다. 모바일에서는 범례 줄이 위쪽 하늘을 덮는다
  $('.sky-wrap').addEventListener('pointerdown', (event) => {
    const target = event.target as Element;
    if (target.matches('.legend, .sky-tools')) pick(null);
  });
  // Esc는 가장 위에 열린 것 하나만 닫는다: 확인·계정·조종 패널 팝업(스스로 닫힘) → 모바일 서랍 → 별자리 목록 → 고른 별
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || document.querySelector('dialog[open]') || account.isOpen) return;
    if (drawer.isOpen) drawer.close();
    else if (clist.isOpen) clist.close();
    else pick(null);
  });
  initFullscreen($('.sky-wrap'), $('#fullscreen'));
  const soundButton = $('#sound');
  soundButton.hidden = !ambient.supported;
  soundButton.addEventListener('click', () => {
    ambient.setOn(!ambient.on);
    soundButton.setAttribute('aria-pressed', String(ambient.on));
  });

  input.value = (readStored(STORAGE_KEYS.journal) ?? '').slice(0, MAX_CHARS);
  analyzer.setTypes(starTypes);
  refresh();
  primed = true;

  let accountId: string | null = null; // 이 화면이 알고 있는 계정
  let aiStatus: AiStatus = {};
  let aiChecks = 0;
  function applyAi(status: AiStatus) {
    aiStatus = status;
    const on = Boolean(status.enabled && status.on);
    if (on !== analyzer.hasDeep) analyzer.setDeep(on ? createLlmEngine(refreshAi, status.saved) : null);
    account.showAi(status);
  }
  // 확인하지 못했으면 앞서 알던 설정을 그대로 두고 false를 돌려준다
  async function refreshAi(): Promise<boolean> {
    aiChecks += 1;
    const check = aiChecks;
    const status = await loadAiStatus();
    if (check !== aiChecks) return true; // 더 늦게 물은 답을 쓴다
    if (status) applyAi(status);
    return Boolean(status);
  }
  // 로그인이 풀렸거나 다른 탭에서 계정이 바뀌었다
  const expire = () => {
    remote = null;
    account.show('signed-out');
    account.notify(ACCOUNT_MESSAGES.expired);
  };
  // 다른 기기나 탭에서 계정의 글을 바꿨다. 덮지 않고, 처음 열 때처럼 무엇을 남길지 다시 정한다
  const reconnect = async () => {
    remote = null;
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
      const layout = $('.layout');
      layout.inert = true; // 저장을 마치는 동안 글과 별자리를 바꾸지 못하게 한다
      let notice: string | null = null;
      try {
        notice = await leave();
      } finally {
        layout.inert = false;
      }
      if (notice) account.notify(notice);
    },
    onDelete() {
      const synced = Boolean(remote); // 어느 글을 남길지 고르지 않았으면 브라우저의 글은 계정의 것이 아니다
      confirmThen({
        title: '계정을 삭제할까요?',
        lines: [
          '계정에 저장된 글과 별자리, 이름이 모두 사라져요.',
          synced ? '이 브라우저의 글도 함께 지워지고, 되돌릴 수 없어요.' : '되돌릴 수 없어요. 이 브라우저의 글은 남아요.',
        ],
        ok: '계정 삭제',
      }, $('#account-btn'), () => void removeAccount(synced));
    },
    async onToggleAi(on) {
      const result = accountId ? await saveAiOn(accountId, on) : 'signed-out';
      if (result === 'signed-out') {
        remote?.stop();
        return expire();
      }
      if (result === 'failed') account.notify(ACCOUNT_MESSAGES.aiFailed);
      if (!(await refreshAi())) applyAi({ ...aiStatus, on: result === 'saved' ? on : !on });
    },
    async onRename(username) {
      const result = accountId ? await saveUsername(accountId, username) : 'signed-out';
      if (result === 'signed-out') {
        remote?.stop();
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
      remote?.stop();
      return expire();
    }
    remote?.stop();
    remote = null;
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
    [STORAGE_KEYS.journal, STORAGE_KEYS.starTypes, STORAGE_KEYS.constellations, STORAGE_KEYS.unsynced, STORAGE_KEYS.known, STORAGE_KEYS.edited, STORAGE_KEYS.account]
      .forEach(removeStored);
  }

  // 저장을 마친 뒤에만 로그아웃하고, 로그아웃이 확인된 뒤에만 브라우저의 글을 지운다. 알릴 말이 있으면 돌려준다
  async function leave(): Promise<string | null> {
    commitInput();
    holdCleanup(); // 저장을 마치는 동안 별자리를 바꾸지 않는다
    const synced = Boolean(remote);
    if (remote) {
      if (hasUnsynced()) {
        // 다른 탭이 못 올린 변경도 있을 수 있어, 이 탭의 값이 아니라 브라우저에 저장된 값을 올린다
        remote.adoptKnown();
        remote.saveJournal(readStored(STORAGE_KEYS.journal) ?? '', readStarTypes());
        const stored = readConstellations();
        remote.saveConstellations(stored.writable ? stored.records : records);
      }
      const saved = await remote.flush();
      if (!remote) return null; // 저장하다가 로그인이 풀린 것을 알았다. 안내는 이미 떴다
      if (!saved || hasUnsynced()) return ACCOUNT_MESSAGES.saveFailed;
    }
    if (!(await signOutWithin())) return ACCOUNT_MESSAGES.signOutFailed;
    const after = await fetchRemote();
    if (!after || after.account) return ACCOUNT_MESSAGES.signOutFailed;
    remote?.stop();
    remote = null;
    account.show('signed-out');
    if (!synced) return null; // 계정에 저장하지 않던 글이라 브라우저에 남긴다
    if (hasUnsynced()) return ACCOUNT_MESSAGES.keptUnsaved; // 로그아웃하는 동안 다른 탭에서 글을 바꿨다
    forgetAccount();
    window.location.reload();
    return null;
  }

  // 다른 탭에서 로그인하거나 로그아웃하면 새로고침해 같은 상태로 맞춘다
  window.addEventListener('storage', (event) => {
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
  function applyValues({ text, starTypes: types, constellations }: Snapshot) {
    primed = false; // 불러온 별은 새로 뜬 별처럼 울리지 않는다
    applyingRemote = true;
    // 앞 글에서 지운 별자리를 이 글에 되살리지 않는다
    holdCleanup();
    settled = null;
    cleanupNotice.clear();
    journalMarks.hide();
    input.value = text.slice(0, MAX_CHARS);
    setStarTypes(types);
    refresh();
    cnames.replaceAll(constellations);
    applyingRemote = false;
    quiet = true;
    cleanUpConstellations();
    primed = true;
  }

  const localValues = (): Snapshot => ({ text: input.value, starTypes, constellations: records });

  // 다른 탭이 그사이 저장한 값이 있으면 이 화면에 옮긴다. 낡은 값을 보고 정하지 않게 한다
  function adoptStored() {
    commitInput();
    const text = readStored(STORAGE_KEYS.journal) ?? input.value;
    const { records: constellations, writable } = readConstellations();
    const stored = { text, starTypes: readStarTypes(), constellations: writable ? constellations : records };
    if (JSON.stringify(stored) !== JSON.stringify(localValues())) applyValues(stored);
  }

  // 계정의 글을 불러오지 못했으면 false
  async function connectAccount(): Promise<boolean> {
    const stored = await fetchRemote();
    if (!stored) return false;
    if (!stored.account) {
      account.show('signed-out');
      return true;
    }
    accountId = stored.account;
    account.show('signed-in', stored.username);
    adoptStored();
    const last = readStored(STORAGE_KEYS.account);
    let action = decideSync({
      remote: stored.journal && { text: stored.journal.text, starTypes: stored.journal.starTypes, constellations: stored.constellations },
      local: localValues(),
      owner: last === null ? 'unknown' : last === stored.account ? 'same' : 'other',
      unsynced: hasUnsynced(),
      changed: changedElsewhere(stored.versions),
    });
    if (action === 'ask') {
      const keep = await account.askKeep({ account: stored.journal?.updatedAt, browser: readStored(STORAGE_KEYS.edited) });
      if (!keep) {
        account.notify(ACCOUNT_MESSAGES.undecided);
        return true;
      }
      action = keep === 'account' ? 'pull' : 'push';
      if (action === 'push') adoptStored(); // 묻는 동안 다른 탭에서 이어 쓴 글까지 올린다
    }
    if (action === 'pull') {
      applyValues({ text: stored.journal?.text ?? '', starTypes: stored.journal?.starTypes ?? [], constellations: stored.constellations });
      store(STORAGE_KEYS.edited, stored.journal?.updatedAt ?? '');
    }
    // 브라우저의 별자리를 읽지 못했으면 빈 목록이 계정의 별자리를 덮지 않게, 계정의 것을 이어 쓴다
    else if (!readConstellations().writable) applyValues({ text: input.value, starTypes, constellations: stored.constellations });
    // 올리다가 탭을 닫아도 다음에 열 때 다시 올리도록, 계정을 적기 전에 표시한다
    if (action === 'push') markUnsynced();
    else clearUnsynced();
    store(STORAGE_KEYS.account, stored.account);
    remote = createRemoteSync({ account: stored.account, versions: stored.versions, onSignedOut: expire, onChanged: () => void reconnect() });
    if (action === 'push') {
      remote.saveJournal(input.value, starTypes);
      remote.saveConstellations(records);
    }
    return true;
  }
  void connectAccount();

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
