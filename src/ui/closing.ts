/** On Android the back button then closes a part of the screen and not the whole video, and Escape does the same. Older browsers do not know it. */
export function closesWith(onclose: () => void): (() => void) | undefined {
  if (!('CloseWatcher' in window)) return;
  const watcher = new (window.CloseWatcher as new () => EventTarget & { destroy: () => void })();
  watcher.addEventListener('close', onclose);
  return () => watcher.destroy();
}
