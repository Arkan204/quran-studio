import { mount } from 'svelte';
import App from './App.svelte';
import './app.css';
import { textFolder } from './lib/data';
import { searched } from './lib/search';

/** Set by vite.config.ts, different for every build. */
declare const __VERSION__: string;

const target = document.getElementById('app');
if (!target) throw new Error('The page has no #app element.');
mount(App, { target });

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  const { serviceWorker } = navigator;
  // Without it the site still works; it only needs the internet to open.
  serviceWorker.register(new URL(`sw.js?v=${__VERSION__}`, document.baseURI)).catch(() => {});
  if (!serviceWorker.controller) serviceWorker.addEventListener('controllerchange', askAgain, { once: true });
}

/** On the first visit the first texts come before the worker is there to keep them. So they are asked for once more, through it. */
function askAgain(): void {
  const asked = new Set<string>();
  const ask = (file: string): void => {
    if (asked.has(file)) return;
    asked.add(file);
    fetch(file).catch(() => {});
  };
  // Not getEntriesByType: a text that comes in this very moment is not in that list yet, and nobody would keep it.
  new PerformanceObserver((list) => {
    for (const { name, workerStart } of list.getEntries() as PerformanceResourceTiming[]) if (!workerStart && name.startsWith(textFolder())) ask(name);
  }).observe({ type: 'resource', buffered: true });
  if (searched()) ask(new URL('search/index.json', textFolder()).href); // its own worker loads it, so it is not in the list
}
