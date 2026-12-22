// 마크업(app/observatory.tsx)에 반드시 있는 요소를 찾는다. 없으면 마크업과 코드가 어긋난 것이라 바로 알린다.
export function $<T extends Element = HTMLElement>(selector: string, root: ParentNode = document): T {
  const element = root.querySelector<T>(selector);
  if (!element) throw new Error(`요소를 찾을 수 없다: ${selector}`);
  return element;
}

export function create<K extends keyof HTMLElementTagNameMap>(
  tag: K, props: { className?: string; text?: string } = {}, children: (Node | string)[] = [],
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (props.className) element.className = props.className;
  if (props.text !== undefined) element.textContent = props.text;
  element.append(...children);
  return element;
}
