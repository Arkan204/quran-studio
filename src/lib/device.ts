// What the studio has to know about the phone it runs on. A browser that can be asked is asked; its name is only read
// where no question has an answer.

/** Apps open a link in a small browser of their own, and videos that a page has made cannot be saved from there. */
const APPS = /FB_IAB|FBA[NV]|Instagram|musical_ly|Bytedance|Barcelona|Snapchat|Android.*; wv\)/;

/** Telegram does not say its name, but it leaves something in the window. */
export const insideApp = (agent = navigator.userAgent, host: object = globalThis): boolean =>
  APPS.test(agent) || 'TelegramWebview' in host || 'TelegramWebviewProxy' in host;

/** An iPhone or iPad. An iPad calls itself a Mac, but no Mac has a screen for several fingers. */
export const isApple = (agent = navigator.userAgent, fingers = navigator.maxTouchPoints): boolean =>
  /iPhone|iPad|iPod/.test(agent) || (agent.includes('Macintosh') && fingers > 1);

/** Safari itself: the other browsers on an iPhone have no "Version" in their names. */
const SAFARI = /Version\/[\d.]+ .*Safari/;

/**
 * Safari on a phone deletes everything that a site has saved when nobody has opened it for seven days, but not that of a site
 * on the home screen: https://webkit.org/tracking-prevention/
 */
export async function forgets(): Promise<boolean> {
  if (!isApple() || !SAFARI.test(navigator.userAgent) || matchMedia('(display-mode: standalone)').matches) return false;
  return !(await navigator.storage?.persisted?.().catch(() => false));
}
