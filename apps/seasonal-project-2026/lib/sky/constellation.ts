// 외부 라이브러리 없이 SVG로 그리는 힘 기반 레이아웃
import { MENTION_TYPES, type Graph, type GraphEdge, type GraphNode, type RelationType } from '../analysis/types';
import { drawDialLayer, drawField, monthAngle, svgEl as el, type View } from './backdrop';
import type { ConstellationRecord } from '../model/constellations';
import { catalogId } from './catalog';

const RING_RATIO = 0.4;
// 고리 바깥 달 이름이 화면 밖으로 나가지 않게 남기는 여백, 위쪽 범례·통계 줄과 겹치지 않게 내리는 거리
const DIAL_MARGIN = 44;
const RING_OFFSET_Y = 10;
// 이 반지름을 기준(1배)으로 별 사이 거리를 늘리고 줄인다
const REFERENCE_RADIUS = 320;
const SCALE_MIN = 0.5;
const SCALE_MAX = 1.1;
const INNER_LIMIT = 0.8;
const REPULSE = 2600;
const MIN_DISTANCE = 18;
const LINK_BASE = 86;
const LINK_SHRINK = 7;
const LINK_MAX_WEIGHT = 4;
const SPRING = 0.035;
const GRAVITY = 0.0035;
const WALL = 0.08;
const DAMPING = 0.82;
const ALPHA_DECAY = 0.985;
const ALPHA_REHEAT = 0.7;
const ALPHA_MIN = 0.008;
const CLICK_TOLERANCE = 4;
const SPAWN_JITTER = 30;
const SPIKE_MIN_COUNT = 3;
const SPIKE_LENGTH = 3.2;
const TWINKLE_MIN_S = 1.8;
const TWINKLE_SPREAD_S = 3;
// 선 위 관계 이름(Wikidata 속성). 방향은 lib/analysis/graph.ts에 있다
const RELATION_WORDS: Record<RelationType, string> = {
  with: 'participant', at: 'location', when: 'pointInTime', cause: 'hasCause',
};
const RELATION_TYPES = Object.keys(RELATION_WORDS) as RelationType[];

// 화면 위 별: 그래프 별에 위치·속도·DOM을 더한다
interface StarNode extends GraphNode {
  x: number;
  y: number;
  vx: number;
  vy: number;
  fx: number | null;
  fy: number | null;
  el: SVGGElement;
}

interface Drag {
  node: StarNode;
  startX: number;
  startY: number;
  moved: boolean;
  // 별자리 이름을 잡고 끌 때: 함께 옮길 별들과 잡은 순간의 자리
  group?: { node: StarNode; x: number; y: number }[];
}

export type SelectHandler = (node: GraphNode | null, neighborIds: string[]) => void;

// 지금 하늘에 보이는 것들의 자리. 고리의 가운데(cx, cy)와 반지름(r)도 같은 좌표로 센다
export interface SkySnapshot {
  cx: number;
  cy: number;
  r: number;
  dust: { x: number; y: number; r: number; opacity: number }[];
  edges: { x1: number; y1: number; x2: number; y2: number; relation?: RelationType; named: boolean }[];
  stars: { name: string; x: number; y: number; r: number; color: string }[];
}

export interface Constellation {
  // forming: 태어날 준비를 하는 별의 id
  update(data: Graph, forming: ReadonlySet<string>): void;
  settle(): void;
  select(id: string | null): void;
  // 고르지 않고 이 별들만 밝힌다. 비우면 고른 별로 돌아간다
  light(ids: readonly string[]): void;
  // 답을 기다리는 동안 모든 별을 성운으로 바꾼다
  wait(on: boolean): void;
  setConstellations(records: readonly ConstellationRecord[]): void;
  membersOf(anchor: string): string[] | null;
  // 하늘을 옮기지 않았을 때 별의 자리
  spotOf(id: string): { x: number; y: number } | null;
  snapshot(): SkySnapshot;
}

export function nodeRadius(count: number): number {
  return 4 + Math.sqrt(count) * 3.6;
}

export function createConstellation(svg: SVGSVGElement, { onSelect, onRest }: { onSelect: SelectHandler; onRest: () => void }): Constellation {
  const layers = {
    field: el('g', { class: 'field' }, svg),
    ring: el('g', { class: 'ring' }, svg),
    edges: el('g', { class: 'edges' }, svg),
    edgeLabels: el('g', { class: 'edge-labels' }, svg),
    names: el('g', { class: 'constellation-names' }, svg),
    nodes: el('g', { class: 'nodes' }, svg),
  };
  // 태어날 별의 성운. filter: blur()는 별이 많으면 느려서 가장자리가 옅어지는 그라데이션으로 칠한다
  const defs = el('defs', {}, svg);
  MENTION_TYPES.forEach((type) => {
    const nebula = el('radialGradient', { id: `nebula-${type}`, class: `t-${type}` }, defs);
    [['0', '0.75'], ['0.35', '0.32'], ['1', '0']].forEach(([offset, opacity]) => {
      el('stop', { offset, 'stop-opacity': opacity }, nebula);
    });
  });
  // 이름 지은 별자리와 그 이름 글자(별자리 id → text)
  let records: readonly ConstellationRecord[] = [];
  const nameEls = new Map<string, SVGTextElement>();
  const nodes = new Map<string, StarNode>();
  let edges: GraphEdge[] = [];
  const edgeEls = new Map<string, SVGLineElement>();
  const labelEls = new Map<string, SVGTextElement>();
  const view: View = { w: 0, h: 0, cx: 0, cy: 0, r: 0, k: 1 };
  let alpha = 0;
  let frame = 0;
  let drag: Drag | null = null;
  let selected: string | null = null;

  function ringPoint(month: number, radius = view.r) {
    const a = monthAngle(month);
    return { x: view.cx + Math.cos(a) * radius, y: view.cy + Math.sin(a) * radius };
  }

  // 휴대폰은 주소창이나 키보드가 나올 때마다 높이가 바뀐다. 다시 계산하면 별이 출렁이므로 지금 배치를 새 고리에 맞춰 옮기기만 한다
  function resize() {
    const before = { ...view };
    const box = svg.getBoundingClientRect();
    const short = Math.min(box.width, box.height);
    Object.assign(view, { w: box.width, h: box.height, cx: box.width / 2, cy: box.height / 2 + RING_OFFSET_Y });
    view.r = Math.max(0, Math.min(short * RING_RATIO, short / 2 - DIAL_MARGIN));
    view.k = Math.min(SCALE_MAX, Math.max(SCALE_MIN, view.r / REFERENCE_RADIUS));
    svg.setAttribute('viewBox', `0 0 ${view.w} ${view.h}`);
    drawField(layers.field, view);
    drawDialLayer(layers.ring, view);
    markMonths();
    const scale = before.r && view.r ? view.r / before.r : 1;
    nodes.forEach((n) => {
      if (n.month) Object.assign(n, ringPoint(n.month));
      else Object.assign(n, { x: view.cx + (n.x - before.cx) * scale, y: view.cy + (n.y - before.cy) * scale });
    });
    render();
    if (!before.r && view.r) reheat(); // 고리가 없던 동안에는 옮길 기준이 없어 별이 뭉쳐 있다. 이때만 다시 펼친다
  }

  function neighborsOf(id: string): Set<string> {
    const set = new Set([id]);
    edges.forEach((e) => {
      if (e.source === id) set.add(e.target);
      if (e.target === id) set.add(e.source);
    });
    return set;
  }

  function highlight(id: string | null) {
    paintLit(id ? neighborsOf(id) : null, (s, t) => s === id || t === id);
  }

  let lightIds: readonly string[] = [];
  function light(ids: readonly string[]) {
    lightIds = ids;
    rest();
  }

  // 별에 마우스를 올리지 않았을 때의 밝기
  function rest() {
    if (!lightIds.length) return highlight(selected);
    const lit = new Set(lightIds);
    paintLit(lit, (s, t) => lit.has(s) && lit.has(t));
    labelEls.forEach((label) => label.classList.remove('lit')); // 한꺼번에 뜨면 별 이름을 가린다
  }

  function paintLit(lit: ReadonlySet<string> | null, isLitEdge: (source: string, target: string) => boolean) {
    svg.classList.toggle('has-focus', Boolean(lit));
    nodes.forEach((n) => n.el.classList.toggle('lit', Boolean(lit?.has(n.id))));
    edgeEls.forEach((line, key) => {
      const [s, t] = key.split('|');
      const on = isLitEdge(s, t);
      line.classList.toggle('lit', on);
      labelEls.get(key)?.classList.toggle('lit', on);
    });
    // 달 별이 밝으면 고리의 그 달 글자도 밝힌다. 별 이름을 꺼도 이 글자는 보인다.
    layers.ring.querySelectorAll<SVGTextElement>('.ring-label').forEach((label) => {
      label.classList.toggle('lit', Boolean(lit?.has(`${label.dataset.month}월`)));
    });
  }

  function select(id: string | null) {
    selected = id;
    lightIds = [];
    nodes.forEach((n) => n.el.classList.toggle('selected', n.id === id));
    highlight(id);
    onSelect(id ? nodes.get(id) ?? null : null, id ? [...neighborsOf(id)].filter((x) => x !== id) : []);
  }

  function toLocal(event: PointerEvent) {
    // 하늘은 CSS로 옮기므로, 옮긴 자리까지 담긴 상자를 기준으로 삼는다
    const box = svg.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  }

  function bindNode(node: StarNode) {
    node.el.addEventListener('pointerenter', () => { if (!drag) highlight(node.id); });
    node.el.addEventListener('pointerleave', () => { if (!drag) rest(); });
    node.el.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        select(selected === node.id ? null : node.id);
      }
    });
    node.el.addEventListener('pointerdown', (event) => {
      event.stopPropagation();
      const p = toLocal(event);
      drag = { node, startX: p.x, startY: p.y, moved: false };
      svg.setPointerCapture(event.pointerId);
    });
  }

  svg.addEventListener('pointermove', (event) => {
    if (!drag) return;
    const p = toLocal(event);
    const dx = p.x - drag.startX;
    const dy = p.y - drag.startY;
    // 누르는 손가락은 조금씩 밀린다. 그때마다 끌기로 보면 고르거나 풀 때 전체 별이 흔들린다
    if (!drag.moved && Math.hypot(dx, dy) <= CLICK_TOLERANCE) return;
    drag.moved = true;
    if (drag.group) {
      drag.group.forEach(({ node, x, y }) => Object.assign(node, { fx: x + dx, fy: y + dy, x: x + dx, y: y + dy }));
    } else if (!drag.node.month) {
      Object.assign(drag.node, { fx: p.x, fy: p.y, x: p.x, y: p.y });
    } else {
      return;
    }
    reheat(0.3);
  });

  // 손을 떼면 끝내고, 끊기면(pointercancel·포인터 놓침) 고르지 않고 끝낸다.
  // 끝내지 않으면 drag가 남아 가리키기가 막히고 그리기 루프가 멈추지 않는다.
  function endDrag(cancelled: boolean) {
    if (!drag) return;
    const { node, moved, group } = drag;
    drag = null;
    [node, ...(group ?? []).map((g) => g.node)].forEach((n) => { n.fx = null; n.fy = null; });
    if (!moved && !cancelled) select(selected === node.id ? null : node.id);
  }
  svg.addEventListener('pointerup', () => endDrag(false));
  svg.addEventListener('pointercancel', () => endDrag(true));
  // 손을 떼면 브라우저가 같은 자리에 클릭을 한 번 더 보내, 막 뜬 상세 패널의 버튼이 눌린다
  svg.addEventListener('touchend', (event) => event.preventDefault());
  svg.addEventListener('lostpointercapture', () => endDrag(true));

  svg.addEventListener('pointerdown', () => { if (selected) select(null); });

  function spawnPoint(data: Graph, id: string) {
    const link = data.edges.find((e) => e.source === id || e.target === id);
    const anchor = link && nodes.get(link.source === id ? link.target : link.source);
    const base = anchor ?? { x: view.cx, y: view.cy };
    return {
      x: base.x + (Math.random() - 0.5) * SPAWN_JITTER * view.k * 2,
      y: base.y + (Math.random() - 0.5) * SPAWN_JITTER * view.k * 2,
    };
  }

  function createNodeEl(data: GraphNode): SVGGElement {
    const g = el('g', { class: `node t-${data.type}`, tabindex: '0', role: 'button' });
    const pop = el('g', { class: 'pop' }, g);
    // 별 몸체(원·빛줄기)만 따로 묶어, 이름 글자와 상관없이 별 중심을 기준으로 줄이고 반짝이게 한다
    const body = el('g', { class: 'body' }, pop);
    body.style.setProperty('--twinkle-duration', `${(TWINKLE_MIN_S + Math.random() * TWINKLE_SPREAD_S).toFixed(2)}s`);
    body.style.setProperty('--twinkle-delay', `${(-Math.random() * TWINKLE_SPREAD_S).toFixed(2)}s`);
    el('circle', { class: 'halo' }, body);
    el('path', { class: 'spikes' }, body);
    el('circle', { class: 'core' }, body);
    el('text', { class: 'label', dy: '0.32em' }, pop);
    layers.nodes.appendChild(g);
    return g;
  }

  function paintNode(node: StarNode) {
    const r = nodeRadius(node.count);
    const [halo, core] = node.el.querySelectorAll('circle');
    halo.setAttribute('r', String(r * 2.2));
    core.setAttribute('r', String(r));
    const spike = r * SPIKE_LENGTH;
    node.el.querySelector('.spikes')?.setAttribute('d', node.count >= SPIKE_MIN_COUNT
      ? `M${-spike} 0H${spike}M0 ${-spike}V${spike}` : '');
    const label = node.el.querySelector('text');
    if (label) {
      label.textContent = node.label;
      label.setAttribute('x', String(r + 6));
    }
    node.el.classList.toggle('faint', node.count < 2 && node.type === 'topic');
    node.el.classList.toggle('month', Number.isInteger(node.month));
    node.el.setAttribute('aria-label', `${node.label}(${catalogId(node.label)}), ${node.count}번 언급`);
  }

  function syncNodes(data: Graph) {
    const nextIds = new Set(data.nodes.map((n) => n.id));
    nodes.forEach((n, id) => {
      if (!nextIds.has(id)) {
        n.el.remove();
        nodes.delete(id);
      }
    });
    data.nodes.forEach((d) => {
      const prev = nodes.get(d.id);
      if (prev) {
        prev.el.classList.replace(`t-${prev.type}`, `t-${d.type}`);
        Object.assign(prev, d);
        paintNode(prev);
        return;
      }
      const pos = d.month ? ringPoint(d.month) : spawnPoint(data, d.id);
      const node: StarNode = { ...d, ...pos, vx: 0, vy: 0, fx: null, fy: null, el: createNodeEl(d) };
      nodes.set(d.id, node);
      bindNode(node);
      paintNode(node);
    });
  }

  // 관계 종류를 선 모양으로 표시한다. 관계가 없는(같은 문장에 나오기만 한) 선은 처음 그대로 둔다.
  function paintRelation(line: SVGLineElement, edge: GraphEdge) {
    const type = edge.relation?.type ?? null;
    RELATION_TYPES.forEach((t) => line.classList.toggle(`rel-${t}`, t === type));
    // 점선 무늬는 실제 길이(px)로 그려야 해서, 관계 선은 pathLength(그려지는 애니메이션용)를 뗀다
    if (type) line.removeAttribute('pathLength');
    else line.setAttribute('pathLength', '1');
    if (type && edge.relation) line.dataset.from = edge.relation.from;
    else delete line.dataset.from;

    let label = labelEls.get(edge.id);
    if (!type) return;
    if (!label) {
      label = el('text', { class: 'edge-label', dy: '0.35em' }, layers.edgeLabels);
      labelEls.set(edge.id, label);
    }
    label.textContent = RELATION_WORDS[type];
    label.dataset.rel = type;
  }

  function syncEdges(data: Graph) {
    edges = data.edges;
    const nextIds = new Set(edges.map((e) => e.id));
    edgeEls.forEach((line, id) => {
      if (!nextIds.has(id)) {
        line.remove();
        edgeEls.delete(id);
      }
    });
    labelEls.forEach((label, id) => {
      const edge = edges.find((e) => e.id === id);
      if (!edge?.relation) {
        label.remove();
        labelEls.delete(id);
      }
    });
    edges.forEach((e) => {
      const line = edgeEls.get(e.id) ?? el('line', { class: 'edge', pathLength: '1' }, layers.edges);
      edgeEls.set(e.id, line);
      line.style.strokeWidth = `${Math.min(e.weight, LINK_MAX_WEIGHT) * 0.6 + 0.4}px`;
      // 범례 필터가 양 끝 별의 종류로 선을 고를 수 있게 남긴다
      line.dataset.types = `${nodes.get(e.source)?.type ?? ''} ${nodes.get(e.target)?.type ?? ''}`;
      paintRelation(line, e);
    });
  }

  function presentMembers(record: ConstellationRecord): StarNode[] {
    return (record.members.length ? record.members : [record.anchor])
      .map((m) => nodes.get(m))
      .filter((n): n is StarNode => Boolean(n));
  }

  // 같은 별자리 구성원끼리 잇는 선을 별자리 선으로 칠하고, 중심별이 하늘에 있는 것만 이름을 띄운다
  function paintNames() {
    const memberSets = records.map((r) => new Set(r.members));
    edgeEls.forEach((line, key) => {
      const [s, t] = key.split('|');
      line.classList.toggle('cline', memberSets.some((set) => set.has(s) && set.has(t)));
    });
    const shown = new Map(records.filter((r) => nodes.has(r.anchor)).map((r) => [r.id, r]));
    nameEls.forEach((text, id) => {
      if (shown.has(id)) return;
      text.remove();
      nameEls.delete(id);
    });
    shown.forEach((record, id) => {
      let text = nameEls.get(id);
      if (!text) {
        // 마우스·터치용 손잡이다. 키보드와 스크린 리더는 별과 별자리 목록으로 같은 별자리를 고른다
        text = el('text', { class: 'constellation-name', 'aria-hidden': 'true' }, layers.names);
        bindName(text, id);
        nameEls.set(id, text);
      }
      text.textContent = record.name;
    });
  }

  const recordOf = (id: string) => records.find((r) => r.id === id);

  // 별자리 이름은 손잡이다: 잡고 끌면 별자리가 통째로 움직이고, 누르기만 하면 중심별을 고른다.
  // 고리에 고정된 달 별은 제자리에 둔다
  function bindName(text: SVGTextElement, id: string) {
    text.addEventListener('pointerdown', (event) => {
      const record = recordOf(id);
      const anchor = record && nodes.get(record.anchor);
      if (!record || !anchor) return;
      event.stopPropagation();
      const p = toLocal(event);
      const group = presentMembers(record)
        .filter((n) => !n.month)
        .map((n) => ({ node: n, x: n.x, y: n.y }));
      drag = { node: anchor, startX: p.x, startY: p.y, moved: false, group };
      svg.setPointerCapture(event.pointerId);
    });
  }

  // 이름 자리: 별자리 별들의 가운데. 고리에 고정된 달 별은 멀리 있어 빼고 잡는다
  function nameSpot(record: ConstellationRecord) {
    const free = presentMembers(record).filter((n) => n.id === record.anchor || !n.month);
    const x = free.reduce((sum, n) => sum + n.x, 0) / free.length;
    const y = free.reduce((sum, n) => sum + n.y, 0) / free.length;
    return { x, y };
  }

  function applyForces() {
    const list = [...nodes.values()];
    for (let i = 0; i < list.length; i += 1) {
      for (let j = i + 1; j < list.length; j += 1) {
        const a = list[i];
        const b = list[j];
        const dx = b.x - a.x || 0.01;
        const dy = b.y - a.y || 0.01;
        const d = Math.max(Math.hypot(dx, dy), MIN_DISTANCE);
        const f = ((REPULSE * view.k * view.k) / (d * d)) * alpha;
        a.vx -= (dx / d) * f; a.vy -= (dy / d) * f;
        b.vx += (dx / d) * f; b.vy += (dy / d) * f;
      }
    }
    edges.forEach((e) => {
      const a = nodes.get(e.source);
      const b = nodes.get(e.target);
      if (!a || !b) return;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy) || 1;
      const length = (LINK_BASE - Math.min(e.weight, LINK_MAX_WEIGHT) * LINK_SHRINK) * view.k;
      const f = (d - length) * SPRING * alpha;
      a.vx += (dx / d) * f; a.vy += (dy / d) * f;
      b.vx -= (dx / d) * f; b.vy -= (dy / d) * f;
    });
  }

  function integrate() {
    const limit = view.r * INNER_LIMIT;
    nodes.forEach((n) => {
      if (n.month) return Object.assign(n, ringPoint(n.month));
      if (n.fx != null && n.fy != null) return Object.assign(n, { x: n.fx, y: n.fy, vx: 0, vy: 0 });
      n.vx += (view.cx - n.x) * GRAVITY * alpha;
      n.vy += (view.cy - n.y) * GRAVITY * alpha;
      const dx = n.x - view.cx;
      const dy = n.y - view.cy;
      const dist = Math.hypot(dx, dy);
      if (dist > limit) {
        n.vx -= (dx / dist) * (dist - limit) * WALL;
        n.vy -= (dy / dist) * (dist - limit) * WALL;
      }
      n.vx *= DAMPING; n.vy *= DAMPING;
      n.x += n.vx; n.y += n.vy;
      return n;
    });
  }

  function render() {
    nodes.forEach((n) => n.el.setAttribute('transform', `translate(${n.x.toFixed(1)},${n.y.toFixed(1)})`));
    edgeEls.forEach((line, id) => {
      const [s, t] = id.split('|');
      // 방향 있는 관계는 from 쪽에서 출발하게 그려, 흐르는 점선이 원인 → 결과로 움직이게 한다
      const reversed = line.dataset.from === t;
      const a = nodes.get(reversed ? t : s);
      const b = nodes.get(reversed ? s : t);
      if (!a || !b) return;
      line.setAttribute('x1', a.x.toFixed(1)); line.setAttribute('y1', a.y.toFixed(1));
      line.setAttribute('x2', b.x.toFixed(1)); line.setAttribute('y2', b.y.toFixed(1));
      const label = labelEls.get(id);
      if (label) {
        label.setAttribute('x', ((a.x + b.x) / 2).toFixed(1));
        label.setAttribute('y', ((a.y + b.y) / 2).toFixed(1));
      }
    });
    nameEls.forEach((text, id) => {
      const record = recordOf(id);
      if (!record) return;
      const { x, y } = nameSpot(record);
      text.setAttribute('x', x.toFixed(1));
      text.setAttribute('y', y.toFixed(1));
    });
  }

  function step() {
    applyForces();
    integrate();
    alpha *= ALPHA_DECAY;
  }

  // 남은 움직임을 보여 주지 않고 한 번에 끝낸다
  function settle() {
    if (!frame) return;
    cancelAnimationFrame(frame);
    frame = 0;
    while (alpha > ALPHA_MIN) step();
    render();
    onRest();
  }

  function tick() {
    step();
    render();
    frame = alpha > ALPHA_MIN || drag ? requestAnimationFrame(tick) : 0;
    if (!frame) onRest();
  }

  function reheat(value = ALPHA_REHEAT) {
    alpha = Math.max(alpha, value);
    if (!frame) frame = requestAnimationFrame(tick);
  }

  // 언급된 달은 고리 위 달 이름을 밝힌다. 별 자체에는 라벨을 다시 붙이지 않는다.
  function markMonths() {
    layers.ring.querySelectorAll<SVGTextElement>('.ring-label').forEach((label) => {
      label.classList.toggle('active', nodes.has(`${label.dataset.month}월`));
    });
  }

  let formingIds: ReadonlySet<string> = new Set();
  let waiting = false;
  function paintForming() {
    nodes.forEach((n) => {
      n.el.classList.toggle('forming', waiting || formingIds.has(n.id));
      n.el.classList.toggle('wait', waiting && !formingIds.has(n.id));
    });
  }
  function wait(on: boolean) {
    waiting = on;
    paintForming();
  }

  function update(data: Graph, forming: ReadonlySet<string>) {
    syncNodes(data);
    formingIds = forming;
    paintForming();
    markMonths();
    syncEdges(data);
    paintNames();
    if (selected && !nodes.has(selected)) select(null);
    else if (selected) select(selected);
    render();
    reheat();
  }

  new ResizeObserver(() => {
    resize();
    onRest();
  }).observe(svg);
  resize();

  function setConstellations(next: readonly ConstellationRecord[]) {
    records = next;
    paintNames();
    render();
  }

  // 중심별과 선으로 이어진 별들(중심별 포함). 하늘에 없으면 null
  function membersOf(anchor: string): string[] | null {
    return nodes.has(anchor) ? [...neighborsOf(anchor)] : null;
  }

  function spotOf(id: string) {
    const node = nodes.get(id);
    return node ? { x: node.x, y: node.y } : null;
  }

  function snapshot(): SkySnapshot {
    settle();
    const { cx, cy, r } = view;
    return {
      cx,
      cy,
      r,
      dust: [...layers.field.querySelectorAll('circle')].map((dot) => ({
        x: dot.cx.baseVal.value, y: dot.cy.baseVal.value, r: dot.r.baseVal.value, opacity: Number(dot.style.opacity),
      })),
      edges: edges.flatMap(({ id, source, target, relation }) => {
        const [a, b] = [nodes.get(source), nodes.get(target)];
        const named = Boolean(edgeEls.get(id)?.classList.contains('cline'));
        return a && b ? [{ x1: a.x, y1: a.y, x2: b.x, y2: b.y, relation: relation?.type, named }] : [];
      }),
      stars: [...nodes.values()].map((n) => ({
        name: n.label, x: n.x, y: n.y, r: nodeRadius(n.count), color: getComputedStyle(n.el).getPropertyValue('--c').trim(),
      })),
    };
  }

  return { snapshot, update, settle, select, light, wait, setConstellations, membersOf, spotOf };
}
