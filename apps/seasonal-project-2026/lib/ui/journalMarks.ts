// 되돌린 글에 배경색을 준다. 입력창은 글 일부만 칠할 수 없어, 뒤에 같은 글자 배치의 층을 깔고 그 층을 칠한다.
import { $, create } from '../dom';

export function initJournalMarks(input: HTMLTextAreaElement) {
  const layer = $('#journal-marks');

  // 스크롤바를 뺀 너비로 맞춰야 줄이 같은 곳에서 바뀐다
  function fit() {
    if (layer.hidden) return;
    layer.style.width = `${input.clientWidth}px`;
    layer.scrollTop = input.scrollTop;
  }
  input.addEventListener('scroll', fit);
  new ResizeObserver(fit).observe(input);

  return {
    show(marks: readonly (readonly [number, number])[]) {
      const text = input.value;
      let at = 0;
      const parts = marks.flatMap(([from, to]) => {
        const part = [text.slice(at, from), create('mark', { text: text.slice(from, to) })];
        at = to;
        return part;
      });
      // 끝의 줄바꿈도 입력창처럼 한 줄을 차지하게 한다
      layer.replaceChildren(...parts, `${text.slice(at)}\u200b`);
      layer.hidden = false;
      fit();
      const first = layer.querySelector('mark');
      if (!first) return;
      input.setSelectionRange(marks[0][1], marks[0][1]); // 이어 쓰기 쉽게 커서도 옮긴다
      // 모바일 서랍에 알림이 남아 입력창 아래쪽을 가려도 보이게, 되돌린 글을 위에서 둘째 줄에 둔다
      const line = parseFloat(getComputedStyle(input).lineHeight);
      input.scrollTop = first.offsetTop - line;
      fit();
    },
    hide() {
      layer.hidden = true;
      layer.replaceChildren();
    },
  };
}
