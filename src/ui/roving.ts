const STEP: Record<string, (at: number, count: number) => number> = {
  ArrowDown: (at) => at + 1,
  ArrowUp: (at) => at - 1,
  Home: () => 0,
  End: (_, count) => count - 1
};

/** Arrow keys walk through the rows of a list, so one press of Tab leaves it. */
export function roving(list: HTMLElement): () => void {
  const walk = (event: KeyboardEvent): void => {
    const rows = [...list.querySelectorAll<HTMLElement>('[data-row]')];
    const at = rows.findIndex((row) => row.contains(document.activeElement));
    const to = STEP[event.key]?.(at, rows.length);
    if (at < 0 || to === undefined) return;
    event.preventDefault();
    event.stopPropagation();
    const row = rows[Math.min(rows.length - 1, Math.max(0, to))];
    (row?.matches('button') ? row : row?.querySelector('button'))?.focus();
  };
  list.addEventListener('keydown', walk);
  return () => list.removeEventListener('keydown', walk);
}

/**
 * Brings a row into the middle of its list. One that is partly seen moves only as far as it must, so that a double click does not
 * hit another row. A row that was never on the screen has a guessed height until it is drawn, so the place is checked again in
 * the next two pictures. Meant to be returned by an effect.
 */
export function reveal(list: HTMLElement, find: () => Element | null | undefined): () => void {
  let left = 3;
  let frame = 0;
  const look = (): void => {
    const row = find()?.getBoundingClientRect();
    const room = list.getBoundingClientRect();
    if (row && (row.top < room.top || row.bottom > room.bottom)) {
      const partly = row.top < room.bottom && row.bottom > room.top;
      find()?.scrollIntoView({ block: row.height > room.height ? 'start' : partly ? 'nearest' : 'center', behavior: 'instant' });
    }
    if (--left > 0) frame = requestAnimationFrame(look);
  };
  look();
  return () => cancelAnimationFrame(frame);
}
