// 밤하늘 왼쪽 위 통계 줄과 범례의 종류별 개수
import { MENTION_TYPES, type AnalyzeStatus, type Graph } from '../analysis/types';
import { $, create } from '../dom';

interface StatsOptions {
  onPick: (id: string) => void;
  // LLM 엔진을 붙였을 때만 분석 상태를 덧붙인다
  hasDeep: () => boolean;
}

function engineNote(status: AnalyzeStatus | undefined): string {
  if (!status) return '';
  if (status.pending) return 'AI가 읽는 중';
  return status.refined ? `AI 분석 ${status.refined}/${status.total}문장` : '';
}

const stat = (label: string, value: number) =>
  create('span', { className: 'stat' }, [create('span', { text: label }), create('b', { text: String(value) })]);

export function createStats({ onPick, hasDeep }: StatsOptions) {
  const stats = $('#stats');
  const empty = $('#empty');
  // 줄이 늘면 모바일의 버튼 줄이 통계 위로 비켜 선다
  new ResizeObserver(() => {
    stats.parentElement?.style.setProperty('--stats-h', `${stats.offsetHeight}px`);
  }).observe(stats);

  return function renderStats(data: Graph, status?: AnalyzeStatus) {
    stats.replaceChildren();
    const top = [...data.nodes].sort((a, b) => b.count - a.count)[0];
    if (top) {
      const brightest = create('button', { className: 'stat stat-brightest' }, [
        create('span', { text: '가장 밝은 별' }),
        create('strong', { text: top.label }),
        create('span', { className: 'stat-count' }, [create('b', { text: String(top.count) }), create('span', { text: '번' })]),
      ]);
      brightest.type = 'button';
      brightest.setAttribute('aria-label', `가장 밝은 별 ${top.label}, ${top.count}번. 눌러서 보기`);
      brightest.addEventListener('click', () => onPick(top.id));
      stats.append(stat('관측된 별', data.nodes.length), stat('연결', data.edges.length), brightest);
      const note = hasDeep() ? engineNote(status) : '';
      if (note) stats.append(note);
    }
    MENTION_TYPES.forEach((type) => {
      $(`[data-count="${type}"]`).textContent = String(data.nodes.filter((n) => n.type === type).length);
    });
    empty.hidden = data.nodes.length > 0;
  };
}
