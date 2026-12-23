/** How far the line with the cursor begins below the upper edge of its box, in pixels. A text area does not tell it, but a copy that ends at the cursor does. */
export function caretLine(area: HTMLTextAreaElement): number {
  const copy = area.cloneNode() as HTMLTextAreaElement;
  copy.removeAttribute('id');
  copy.value = area.value.slice(0, area.selectionStart);
  copy.style.cssText = `position: absolute; visibility: hidden; min-height: 0; height: 0; width: ${area.offsetWidth}px`;
  area.after(copy);
  const { lineHeight, paddingBottom } = getComputedStyle(copy);
  const line = copy.scrollHeight - Number.parseFloat(paddingBottom) - Number.parseFloat(lineHeight);
  copy.remove();
  return line - area.scrollTop;
}
