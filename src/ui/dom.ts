/** Tiny DOM helpers for the HTML/CSS UI layer (no framework). */
type Attrs = Record<string, string | number | boolean | undefined>;

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Attrs = {},
  ...children: (Node | string | null | undefined | false)[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === false) continue;
    if (k === 'class') node.className = String(v);
    else if (k === 'text') node.textContent = String(v);
    else node.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    node.append(typeof c === 'string' ? document.createTextNode(c) : c);
  }
  return node;
}

export function button(label: string, onClick: () => void, attrs: Attrs = {}): HTMLButtonElement {
  const b = el('button', { type: 'button', class: 'btn', ...attrs }, label);
  b.addEventListener('click', (e) => {
    e.preventDefault();
    onClick();
  });
  return b;
}

/** Set text only when it changes (no needless layout). */
export function setText(node: Node, text: string): void {
  if (node.textContent !== text) node.textContent = text;
}

/**
 * Move keyboard focus for keyboard navigation — except inside a cross-origin iframe (itch.io) that
 * the player has not interacted with yet, where browsers forbid programmatic focus without a user
 * activation (and log a permissions-policy violation). The first click inside the frame enables it.
 */
export function focusSafely(node: HTMLElement | null | undefined): void {
  if (!node) return;
  let framed = false;
  try {
    framed = window.self !== window.top;
  } catch {
    framed = true;
  }
  if (framed && !document.hasFocus()) {
    const ua = (navigator as Navigator & { userActivation?: { isActive: boolean } }).userActivation;
    if (!ua?.isActive) return;
  }
  node.focus({ preventScroll: true });
}
