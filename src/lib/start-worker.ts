const starts = new Map<string, string>();

/**
 * Starts a worker under the content security policy of the page. A worker that starts from an address obeys only the headers of
 * its own file, and some servers send none, GitHub Pages for example. So public/sw.js adds the policy there. Until sw.js looks
 * after the page, on a first visit, the worker starts from a blob and takes over the policy. Not always from a blob: in Firefox
 * sw.js does not see what such a worker asks for, and without internet it would get nothing.
 */
export function startWorker(file: string): Worker {
  // The development server has no policy, and inside a blob its addresses (/src/...) would lead nowhere.
  if (import.meta.env.DEV || navigator.serviceWorker?.controller) return new Worker(file, { type: 'module' });
  let start = starts.get(file);
  if (!start) {
    const code = `import ${JSON.stringify(new URL(file, document.baseURI).href)};`;
    start = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
    starts.set(file, start);
  }
  return new Worker(start, { type: 'module' });
}
