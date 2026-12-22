// 언급 → 그래프(별·연결·관계).
//
// 별 사이 관계는 엔진이 붙인 역할에서 여기서 한 번에 만든다.
// 방향은 Wikidata 문장처럼 "from 속성 to"로 읽히게 잡는다.
//   with  participant(P710)   그 밖의 말 → 함께한 사람          동생과 여행을 갔다 → 여행 participant 동생
//   at    location(P276)      그 밖의 말·사람 → 장소            경주로 여행을 갔다 → 여행 location 경주
//   when  pointInTime(P585)   그 밖의 말·사람·장소 → 시간       4월에는 여행을 갔다 → 여행 pointInTime 4월
//   cause hasCause(P828)      감정 → 그 앞의 이유               댓글이 달려서 뿌듯했다 → 뿌듯함 hasCause 댓글
//
// 문장 나누기, 달 고리 위치, 연결 규칙, 별 개수 제한은 엔진과 상관없이 여기서 정한다.
import {
  MENTION_TYPES, ROLES,
  type Graph, type GraphEdge, type GraphNode, type Mention, type MentionType, type RelationType, type Role,
} from './types';

// 선 하나에 관계가 여럿이면 앞의 것을 대표로 그린다
export const RELATION_PRIORITY: RelationType[] = ['cause', 'with', 'at', 'when'];

const MAX_NODES = 90;
const LINK_WINDOW = 2;
const MAX_LABEL_LENGTH = 20;

// 시간 단어는 바깥 고리(1~12월) 위 고정 위치를 갖는다. 값은 월 단위 위치.
export const TIME_WORDS: Record<string, number> = {
  연초: 1, 상반기: 3.5, 봄: 4, 여름: 7, 하반기: 9.5, 가을: 10, 연말: 12, 겨울: 12.5,
};

export function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[.!?。…])\s+|\n+/)
    .map((sentence) => sentence.trim())
    .filter(Boolean);
}

// 시간 별의 고리 위치. 3월 → 3, 여름 → 7. 날짜(25일)처럼 고정하지 않는 시간은 undefined.
export function timeSlot(label: string): number | undefined {
  const month = label.match(/^(1[0-2]|[1-9])월$/);
  if (month) return Number(month[1]);
  return TIME_WORDS[label];
}

const isMentionType = (value: unknown): value is MentionType => MENTION_TYPES.includes(value as MentionType);
const isRole = (value: unknown): value is Role => ROLES.includes(value as Role);

// 엔진이 돌려준 값을 믿지 않고 계약에 맞춰 다듬는다. LLM 응답처럼 형식이 어긋날 수 있는 입력을 위한 관문이다.
export function normalizeMentions(raw: unknown, sentences: string[]): Mention[][] {
  const rows = Array.isArray(raw) ? raw : [];
  return sentences.map((sentence, i) => {
    const list: unknown[] = Array.isArray(rows[i]) ? rows[i] : [];
    return list.flatMap((item): Mention[] => {
      const m = (item ?? {}) as Record<string, unknown>;
      const label = typeof m.label === 'string' ? m.label.trim().slice(0, MAX_LABEL_LENGTH) : '';
      if (!label || !isMentionType(m.type)) return [];
      const surface = typeof m.surface === 'string' && m.surface && sentence.includes(m.surface) ? m.surface : label;
      return [{ label, type: m.type, surface, role: isRole(m.role) ? m.role : undefined }];
    });
  });
}

type Nodes = Map<string, GraphNode>;
type Edges = Map<string, GraphEdge>;
interface Entry { id: string; type: MentionType; role?: Role }

function upsertNode(nodes: Nodes, mention: Mention, sentenceIndex: number, order: number): string {
  const key = mention.label.toLowerCase();
  const surface = mention.surface ?? mention.label;
  const prev = nodes.get(key);
  if (prev) {
    prev.count += 1;
    prev.sentences.add(sentenceIndex);
    prev.surfaces.add(surface);
    return key;
  }
  nodes.set(key, {
    id: key,
    label: mention.label,
    type: mention.type,
    month: mention.type === 'time' ? timeSlot(mention.label) : undefined,
    count: 1,
    order,
    sentences: new Set([sentenceIndex]),
    surfaces: new Set([surface]),
  });
  return key;
}

const edgeKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

function addEdge(edges: Edges, a: string, b: string): GraphEdge | null {
  if (a === b) return null;
  const [source, target] = a < b ? [a, b] : [b, a];
  const key = edgeKey(a, b);
  const prev = edges.get(key);
  const edge = prev ? { ...prev, weight: prev.weight + 1 } : { id: key, source, target, weight: 1, relations: [] };
  edges.set(key, edge);
  return edge;
}

// 관계를 단다. 모든 관계는 from → to 방향이 있다.
function addRelation(edges: Edges, from: string, to: string, type: RelationType) {
  if (from === to) return;
  const key = edgeKey(from, to);
  const edge = edges.get(key) ?? addEdge(edges, from, to);
  if (edge && !edge.relations.some((r) => r.type === type && r.from === from)) {
    edges.set(key, { ...edge, relations: [...edge.relations, { type, from, to }] });
  }
}

function relateSentence(entries: Entry[], edges: Edges) {
  const others = (fn: (o: Entry) => boolean) => entries.filter(fn);
  entries.forEach((m, i) => {
    if (m.type === 'time') {
      others((o) => o.type !== 'time' && o.type !== 'emotion').forEach((o) => addRelation(edges, o.id, m.id, 'when'));
    }
    if (m.role === 'with') {
      others((o) => o.type === 'topic').forEach((o) => addRelation(edges, o.id, m.id, 'with'));
    }
    if (m.role === 'at') {
      others((o) => o.type === 'topic' || o.type === 'person').forEach((o) => addRelation(edges, o.id, m.id, 'at'));
    }
    if (m.role === 'cause') {
      const feeling = entries.slice(i + 1).find((o) => o.type === 'emotion');
      if (feeling) addRelation(edges, feeling.id, m.id, 'cause');
    }
  });
}

// 가까운 말끼리 잇고, 시간·감정 말은 문장 안 모든 말과 잇는다.
function linkSentence(ids: string[], nodes: Nodes, edges: Edges) {
  ids.forEach((id, i) => {
    for (let j = i + 1; j <= i + LINK_WINDOW && j < ids.length; j += 1) addEdge(edges, id, ids[j]);
    const type = nodes.get(id)?.type;
    if (type === 'time' || type === 'emotion') ids.forEach((other) => addEdge(edges, id, other));
  });
}

// 별이 넘치면 "그 밖의 말"부터 덜 나온 순으로 뺀다
function limitNodes(nodes: Nodes): GraphNode[] {
  const all = [...nodes.values()];
  const anchored = all.filter((n) => n.type !== 'topic');
  const topics = all
    .filter((n) => n.type === 'topic')
    .sort((a, b) => b.count - a.count || a.order - b.order)
    .slice(0, Math.max(0, MAX_NODES - anchored.length));
  return [...anchored, ...topics];
}

export function buildGraph(sentences: string[], mentionsBySentence: Mention[][]): Graph {
  const nodes: Nodes = new Map();
  const edges: Edges = new Map();
  let order = 0;

  mentionsBySentence.forEach((mentions, si) => {
    const ids: string[] = [];
    const entries: Entry[] = [];
    mentions.forEach((mention) => {
      const id = upsertNode(nodes, mention, si, order);
      order += 1;
      if (ids[ids.length - 1] !== id) ids.push(id);
      entries.push({ id, type: mention.type, role: mention.role });
    });
    linkSentence(ids, nodes, edges);
    relateSentence(entries, edges);
  });

  const kept = limitNodes(nodes);
  const keptIds = new Set(kept.map((n) => n.id));
  const keptEdges = [...edges.values()]
    .filter((e) => keptIds.has(e.source) && keptIds.has(e.target))
    .map((e) => ({
      ...e,
      relation: RELATION_PRIORITY.map((t) => e.relations.find((r) => r.type === t)).find(Boolean) ?? null,
    }));
  return { nodes: kept, edges: keptEdges, sentences };
}
