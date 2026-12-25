/**
 * Keeps the screen of a phone on until the returned function is called. A phone that goes to sleep slows the work of a page down
 * or stops it. The browser lets go of the screen whenever another app is in front, so it is asked again after that.
 */
export function stayAwake(): () => void {
  let lock: WakeLockSentinel | null | undefined;
  let over = false;
  const hold = async (): Promise<void> => {
    if (document.visibilityState !== 'visible') return;
    lock = await navigator.wakeLock?.request('screen').catch(() => null);
    if (over) void lock?.release();
  };
  void hold();
  document.addEventListener('visibilitychange', hold);
  return () => {
    over = true;
    document.removeEventListener('visibilitychange', hold);
    void lock?.release();
  };
}
