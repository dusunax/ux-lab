// 고른 별의 관측 기록: 나온 문장, 관계, 함께 나온 말
import type { Graph, GraphNode, MentionType, Relation } from '../analysis/types';
import { $, create } from '../dom';
import { catalogId } from '../sky/catalog';

// 고른 별의 처지에서 관계를 읽히는 말로 묶는다. 예: 뿌듯함 → 이유: 댓글, 여행 → 장소: 경주
const RELATION_ORDER = ['이유', '이어진 감정', '함께한 사람', '함께한 일', '장소', '여기서 한 일', '때', '이때 있었던 일'];

function relationTitle(relation: Relation, node: GraphNode): string {
  const incoming = relation.to === node.id;
  if (relation.type === 'cause') return incoming ? '이어진 감정' : '이유';
  if (relation.type === 'with') return incoming ? '함께한 일' : '함께한 사람';
  if (relation.type === 'at') return incoming ? '여기서 한 일' : '장소';
  return incoming ? '이때 있었던 일' : '때';
}

function relationGroups(graph: Graph, node: GraphNode, byId: Map<string, GraphNode>): Map<string, Set<string>> {
  const groups = new Map<string, Set<string>>();
  graph.edges.forEach((edge) => {
    if (edge.source !== node.id && edge.target !== node.id) return;
    const otherId = edge.source === node.id ? edge.target : edge.source;
    if (!byId.has(otherId)) return;
    edge.relations.forEach((relation) => {
      const title = relationTitle(relation, node);
      const group = groups.get(title) ?? new Set<string>();
      group.add(otherId);
      groups.set(title, group);
    });
  });
  return new Map([...groups].sort(([a], [b]) => RELATION_ORDER.indexOf(a) - RELATION_ORDER.indexOf(b)));
}

const escapeRegExp = (word: string) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function highlightSentence(sentence: string, surfaces: Set<string>): HTMLParagraphElement {
  const words = [...surfaces].sort((a, b) => b.length - a.length).map(escapeRegExp);
  const parts = sentence.split(new RegExp(`(${words.join('|')})`, 'g'));
  // split에 캡처 그룹을 쓰면 홀수 번째 조각이 찾은 말이다
  const children = parts.flatMap((part, i): (Node | string)[] => {
    if (i % 2 === 1) return [create('mark', { text: part })];
    return part ? [part] : [];
  });
  return create('p', {}, children);
}

interface DetailOptions {
  getGraph: () => Graph;
  onPick: (id: string) => void;
  onType: (id: string, type: MentionType) => void;
  onAlike: (sentence: string) => void;
}

export function createDetail({ getGraph, onPick, onType, onAlike }: DetailOptions) {
  const panel = $('#detail');
  const typeSelect = $<HTMLSelectElement>('#detail-type');
  let current: GraphNode | null = null;
  typeSelect.addEventListener('change', () => {
    if (current) onType(current.id, typeSelect.value as MentionType);
  });
  // 모바일에서 밤하늘 버튼이 패널 위로 비켜 설 수 있게 패널 높이를 알린다
  new ResizeObserver(() => {
    panel.parentElement?.style.setProperty('--detail-h', `${panel.offsetHeight}px`);
  }).observe(panel);

  return function renderDetail(node: GraphNode | null, neighborIds: string[]) {
    panel.hidden = !node;
    current = node;
    if (!node) return;
    const graph = getGraph();
    const byId = new Map(graph.nodes.map((n) => [n.id, n]));
    panel.className = `detail t-${node.type}`;
    $('#detail-title').textContent = node.label;
    $('#detail-id').textContent = catalogId(node.label);
    typeSelect.value = node.type;
    $('#detail-meta').textContent = `${node.count}번 · 문장 ${node.sentences.size}개`;
    $('#detail-sentences').replaceChildren(
      ...[...node.sentences].map((i) => {
        const sentence = graph.sentences[i] ?? '';
        const alike = create('button', { className: 'alike', text: '관련 기억 찾기' });
        alike.type = 'button';
        alike.addEventListener('click', () => onAlike(sentence));
        const line = highlightSentence(sentence, node.surfaces);
        line.append(' ', alike);
        return line;
      }),
    );

    const chip = (id: string) => {
      const other = byId.get(id);
      const button = create('button', { className: `chip t-${other?.type ?? 'topic'}`, text: other?.label ?? id });
      button.type = 'button';
      button.addEventListener('click', () => onPick(id));
      return button;
    };

    const groups = relationGroups(graph, node, byId);
    const related = new Set([...groups.values()].flatMap((ids) => [...ids]));
    $('#detail-relations').replaceChildren(
      ...[...groups].flatMap(([title, ids]) => [create('dt', { text: title }), create('dd', {}, [...ids].map(chip))]),
    );
    $('#detail-relations-wrap').hidden = groups.size === 0;

    // 관계로 이미 보인 말은 빼고, 같은 문장에 나오기만 한 말을 보여 준다
    const rest = neighborIds.filter((id) => !related.has(id) && byId.has(id));
    $('#detail-neighbors').replaceChildren(...rest.map(chip));
    $('#detail-neighbors-title').textContent = groups.size ? '그 밖에 함께 나온 말' : '함께 나온 말';
    $('#detail-neighbors-wrap').hidden = rest.length === 0;
  };
}
