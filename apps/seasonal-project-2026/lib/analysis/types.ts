// 분석 계약. 엔진(규칙·LLM)은 "문장 배열 → 문장별 언급 배열"만 책임진다.

export const MENTION_TYPES = ['time', 'emotion', 'person', 'place', 'topic'] as const;
export type MentionType = (typeof MENTION_TYPES)[number];

// 문장 안에서 맡은 역할. with(함께한 사람) | at(장소) | cause(감정의 이유)
export const ROLES = ['with', 'at', 'cause'] as const;
export type Role = (typeof ROLES)[number];

// 선 위 관계. 역할 셋에 같은 문장의 시간(when)을 더한다.
export type RelationType = Role | 'when';

export interface Mention {
  // 별 이름. 같은 label은 엔진이 달라도 같은 별이 된다(위치가 유지된다).
  label: string;
  type: MentionType;
  // 원문에 실제로 나온 꼴. 상세 패널에서 문장 강조에 쓴다.
  surface?: string;
  role?: Role;
}

export interface Relation {
  type: RelationType;
  from: string;
  to: string;
}

export interface GraphNode {
  id: string;
  label: string;
  type: MentionType;
  // 시간 별의 고리 위치(월 단위). 날짜처럼 고정하지 않는 시간은 undefined.
  month?: number;
  count: number;
  order: number;
  sentences: Set<number>;
  surfaces: Set<string>;
}

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  weight: number;
  relations: Relation[];
  // 선 하나에 관계가 여럿이면 대표 하나를 그린다
  relation?: Relation | null;
}

export interface Graph {
  nodes: GraphNode[];
  edges: GraphEdge[];
  sentences: string[];
}

// 엔진 응답은 믿지 않고 normalizeMentions로 다듬으므로 unknown으로 받는다
export interface Engine {
  id: string;
  name: string;
  analyze(sentences: string[], context?: string[], after?: string[]): unknown; // context는 바로 앞, after는 바로 뒤 문장. 참고만 하고 결과에는 넣지 않는다
  paused?(): boolean; // 하루 한도를 다 써서 쉬는 중
  saved?: ReadonlySet<string>; // 전에 읽은 결과가 저장돼 있어 새로 읽지 않는 문장
}

export interface AnalyzeStatus {
  engine: string;
  refined: number;
  total: number;
  pending: boolean;
  forming: ReadonlySet<string>; // AI가 지금 읽는 문장에만 나와, 아직 결과를 기다리는 별의 id
  done: boolean; // 이 글에서 AI에 더 물을 문장이 없다. 실패했거나 한도를 다 썼을 때도 true
}

// 계정의 AI 분석 설정. enabled는 쓸 수 있는지, on은 사용자가 켰는지
export interface AiStatus {
  enabled?: boolean;
  on?: boolean;
  usage?: AiUsage;
  saved?: string[]; // 읽은 결과가 저장돼 있는 문장
}

// 오늘 AI에 보낸 문장 수와 하루 한도
export interface AiUsage {
  used: number;
  limit: number;
}
