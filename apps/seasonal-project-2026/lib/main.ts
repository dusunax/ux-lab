// 화면 동작을 한데 잇는다. 마크업은 app/observatory.tsx가 그린다.
import { createAmbient } from './audio/ambient';
import { createAnalyzer } from './analysis/analyzer';
import { connectLlmEngine } from './analysis/engines/llm';
import { rulesEngine } from './analysis/engines/rules';
import type { Graph } from './analysis/types';
import { $ } from './dom';
import { SAMPLE } from './sample';
import { createConstellation } from './sky/constellation';
import { readStored, store, STORAGE_KEYS } from './storage';
import { createConfirm, type ConfirmCopy } from './ui/confirm';
import { createRemoteSync, fetchRemote, hasUnsynced, markUnsynced } from './model/remoteStore';
import type { ConstellationRecord } from './model/constellations';
import { currentUser } from './model/user';
import { initConstellationList } from './ui/constellationList';
import { initConstellationNames } from './ui/constellationNames';
import { createDetail } from './ui/detail';
import { initDrawer, initFullscreen, initResizeHandle } from './ui/layout';
import { bindSwitch, initPanel } from './ui/panel';
import { createStats } from './ui/stats';
import { initTargetLabel } from './ui/targetLabel';

const MAX_CHARS = 10000; // textarea의 maxLength와 같다
const DEBOUNCE_MS = 260;

const CONFIRMS: Record<'sample' | 'clear', ConfirmCopy> = {
  sample: { title: '예시로 바꿀까?', lines: ['지금 쓴 글이 예시 글로 바뀐다.', '지금 글은 되돌릴 수 없다.'], ok: '교체' },
  clear: { title: '일지를 모두 지울까?', lines: ['쓴 글과 밤하늘의 별이 모두 사라진다.', '지운 글은 되돌릴 수 없다.'], ok: '모두 지우기' },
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
  const user = currentUser(); // 임시 사용자 id를 처음 방문 때 만들어 둔다(로그인 전까지 모든 저장값의 주인)
  // Neo4j 저장소. 서버에 설정이 있을 때만 시작할 때 붙는다
  let remote: ReturnType<typeof createRemoteSync> | null = null;
  let records: readonly ConstellationRecord[] = [];
  let typed = false; // 저장소 값이 오기 전에 이미 쓰기 시작했는지
  let applyingRemote = false; // 저장소 값을 화면에 옮기는 중에는 못 올린 변경으로 세지 않는다
  let lastText: string | null = null;
  let lastRecords: string | null = null;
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
  const pick = (id: string | null) => constellation.select(id);
  const clist = initConstellationList({ getGraph: () => latest, onPick: pick, onRemove: (id) => cnames.remove(id) });
  const cnames = initConstellationNames({
    membersOf: (anchor) => constellation.membersOf(anchor),
    onChange: (next) => {
      const json = JSON.stringify(next);
      if (lastRecords !== null && json !== lastRecords && !applyingRemote) markUnsynced();
      lastRecords = json;
      records = next;
      constellation.setConstellations(next);
      clist.setConstellations(next);
      remote?.saveConstellations(next);
    },
  });
  const renderDetail = createDetail({ getGraph: () => latest, onPick: pick });
  const analyzer = createAnalyzer({
    fast: rulesEngine,
    onResult(graph, status) {
      // 저장된 글을 처음 불러올 때가 아니라, 쓰는 동안 새로 뜬 별만 울린다
      if (primed) {
        const before = new Set(latest.nodes.map((n) => n.id));
        ambient.arrive(graph.nodes.filter((n) => !before.has(n.id)));
      }
      latest = graph;
      constellation.update(graph);
      cnames.graphChanged();
      renderStats(graph, status);
      clist.refresh();
    },
  });
  const renderStats = createStats({ onPick: pick, hasDeep: () => analyzer.hasDeep });

  function renderCount() {
    const count = input.value.length; // maxLength와 같은 기준(UTF-16)으로 센다
    charCount.textContent = count ? `${count.toLocaleString('ko-KR')} / ${MAX_CHARS.toLocaleString('ko-KR')}자` : '';
    charCount.classList.toggle('full', count >= MAX_CHARS);
  }

  function refresh() {
    renderCount();
    analyzer.update(input.value);
    store(STORAGE_KEYS.journal, input.value);
    if (lastText !== null && input.value !== lastText && !applyingRemote) markUnsynced();
    lastText = input.value;
    remote?.saveJournal(input.value);
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  input.addEventListener('input', () => {
    typed = true;
    renderCount();
    clearTimeout(timer);
    timer = setTimeout(refresh, DEBOUNCE_MS);
  });

  // 글이 비어 있으면 묻지 않고 바로 한다
  const confirmThen = createConfirm();
  function replaceText(text: string) {
    input.value = text;
    if (!text) pick(null);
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
  const drawer = initDrawer({ paper: $('#paper'), body: $('#paper-body'), handle: $('#drawer-handle'), scrim: $('#drawer-scrim') });
  // 빈 하늘 문구를 누르면 일지에 바로 쓰게 한다(모바일은 서랍부터 연다)
  $('.empty-text').addEventListener('click', () => {
    drawer.open();
    input.focus();
  });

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
  // 밤하늘 위에 겹친 범례·버튼 줄의 빈 곳(칩·버튼 사이 틈)도 밤하늘 배경처럼 눌리면 선택을 푼다.
  // 폰에서는 범례 줄이 화면 너비를 다 덮어, 위쪽 빈 하늘을 누르면 이 줄에 닿는다
  $('.sky-wrap').addEventListener('pointerdown', (event) => {
    const target = event.target as Element;
    if (target.matches('.legend, .sky-tools')) pick(null);
  });
  // Esc는 가장 위에 열린 것 하나만 닫는다: 확인 팝업(스스로 닫힘) → 모바일 서랍 → 별자리 목록 → 고른 별
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || document.querySelector('dialog[open]')) return;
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
  refresh();
  primed = true;

  // Neo4j에 일지가 있으면 그것을 따르고(브라우저 값을 덮는다), 없으면 브라우저 값을 올린다.
  // 아직 못 올린 변경이 있거나 값이 오기 전에 쓰기 시작했으면, 브라우저 값을 지키려고 그것을 올린다
  fetchRemote(user.id).then((stored) => {
    if (!stored) return;
    const sync = createRemoteSync(user.id);
    if (stored.journal && !typed && !hasUnsynced()) {
      primed = false; // 불러온 별은 새로 뜬 별처럼 울리지 않는다
      applyingRemote = true;
      if (stored.journal.text !== input.value) {
        input.value = stored.journal.text.slice(0, MAX_CHARS);
        refresh();
      }
      cnames.replaceAll(stored.constellations);
      applyingRemote = false;
      primed = true;
    } else if (input.value || records.length || hasUnsynced()) { // 모두 지운 것도 올린다
      sync.saveJournal(input.value);
      sync.saveConstellations(records);
    }
    remote = sync;
  });

  // 서버에 LLM 키가 설정돼 있을 때만 AI 엔진을 붙인다. 키는 서버에만 있다.
  connectLlmEngine().then((engine) => {
    if (engine) analyzer.setDeep(engine);
  });
}
