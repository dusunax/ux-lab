// 입력창은 글자 자리를 알려 주지 않는다. 같은 글자 배치의 보이지 않는 층에서 마우스가 놓인 문장을 찾는다.
import { create } from '../dom';
import { sentenceRanges } from '../analysis/graph';

export function initSentenceHover(input: HTMLTextAreaElement, onChange: (sentence: string | null) => void) {
  const layer = create('div', { className: 'journal-marks' });
  layer.style.visibility = 'hidden';
  const content = layer.appendChild(document.createTextNode(''));
  input.after(layer);
  let current: string | null = null;

  function show(sentence: string | null) {
    if (sentence === current) return;
    current = sentence;
    onChange(sentence);
  }

  function sentenceAt(clientX: number, clientY: number): string | null {
    const text = input.value;
    if (content.data !== text) content.data = text;
    layer.style.width = `${input.clientWidth}px`; // 스크롤바를 뺀 너비라야 줄이 같은 곳에서 바뀐다
    const y = clientY + input.scrollTop;
    const halfLine = parseFloat(getComputedStyle(input).lineHeight) / 2;
    const ranges = sentenceRanges(text);
    const range = document.createRange();
    const found = ranges.find(([from], i) => {
      // 문장 사이 공백과 줄 사이 틈도 앞 문장으로 봐야 지나갈 때 별이 깜박이지 않는다
      range.setStart(content, from);
      range.setEnd(content, ranges[i + 1]?.[0] ?? text.length);
      return [...range.getClientRects()].some((r) => (
        clientX >= r.left && clientX < r.right && Math.abs(y - (r.top + r.bottom) / 2) <= halfLine
      ));
    });
    return found ? text.slice(...found) : null;
  }

  input.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'mouse') show(sentenceAt(event.clientX, event.clientY));
  });
  input.addEventListener('pointerleave', () => show(null));
  input.addEventListener('input', () => show(null)); // 쓰는 동안에는 밤하늘을 흐리지 않는다
}
