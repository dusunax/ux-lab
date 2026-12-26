// 입력창은 글자 자리를 알려 주지 않고 일부만 칠할 수도 없다.
// 뒤에 같은 글자 배치의 층을 깔아, 그 층에서 마우스가 놓인 문장을 찾고 배경을 칠한다.
import { create } from '../dom';
import { sentenceRanges } from '../analysis/graph';

const HIGHLIGHT = 'hovered-sentence';

export function initSentenceHover(input: HTMLTextAreaElement, onChange: (sentence: string | null) => void) {
  const layer = create('div', { className: 'journal-marks' });
  layer.setAttribute('aria-hidden', 'true');
  const content = layer.appendChild(document.createTextNode(''));
  input.before(layer);
  let current: string | null = null;
  let mouse: { x: number; y: number } | null = null;

  function show(found: readonly [number, number] | null) {
    if (found) paint(...found);
    else if ('highlights' in CSS) CSS.highlights.delete(HIGHLIGHT);
    const sentence = found && input.value.slice(...found);
    if (sentence === current) return;
    current = sentence;
    onChange(sentence);
  }

  function paint(from: number, to: number) {
    if (!('highlights' in CSS)) return;
    const range = document.createRange();
    range.setStart(content, from);
    range.setEnd(content, to);
    CSS.highlights.set(HIGHLIGHT, new Highlight(range));
  }

  function fit() {
    // 끝의 줄바꿈도 입력창처럼 한 줄을 차지하게 한다
    const text = `${input.value}\u200b`;
    if (content.data !== text) content.data = text;
    layer.style.width = `${input.clientWidth}px`; // 스크롤바를 뺀 너비라야 줄이 같은 곳에서 바뀐다
    layer.scrollTop = input.scrollTop;
  }

  function sentenceAt(x: number, y: number) {
    fit();
    const halfLine = parseFloat(getComputedStyle(input).lineHeight) / 2;
    const ranges = sentenceRanges(input.value);
    const range = document.createRange();
    return ranges.find(([from], i) => {
      // 문장 사이 공백과 줄 사이 틈도 앞 문장으로 봐야 지나갈 때 별이 깜박이지 않는다
      range.setStart(content, from);
      range.setEnd(content, ranges[i + 1]?.[0] ?? input.value.length);
      return [...range.getClientRects()].some((r) => (
        x >= r.left && x < r.right && Math.abs(y - (r.top + r.bottom) / 2) <= halfLine
      ));
    }) ?? null;
  }

  input.addEventListener('pointermove', (event) => {
    if (event.pointerType !== 'mouse') return;
    mouse = { x: event.clientX, y: event.clientY };
    show(sentenceAt(mouse.x, mouse.y));
  });
  // 휠로 넘기면 마우스는 그대로여도 그 아래 문장이 바뀐다
  input.addEventListener('scroll', () => { if (mouse) show(sentenceAt(mouse.x, mouse.y)); });
  function clear() {
    mouse = null;
    show(null);
  }
  input.addEventListener('pointerleave', clear);
  input.addEventListener('input', clear); // 쓰는 동안에는 밤하늘을 흐리지 않는다
}
