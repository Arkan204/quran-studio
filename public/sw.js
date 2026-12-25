// Keeps the site on the device, so it opens and makes videos without internet. Recitations never pass through here.
// Every version of the site has its own cache for the program. The Quran texts and the times of the reciters stay.
const HERE = new URL('.', self.location.href).pathname;
const OWN = `quran-studio ${HERE} `; // other pages on the same address have caches too
const SITE = `${OWN}${new URL(self.location.href).searchParams.get('v')}`;
const TEXTS = `${OWN}texts`;
const EAR = `${OWN}ear`; // the page itself keeps there what listens to own sounds, see src/lib/ear/files.ts
const LISTS = ['data/surahs.json', 'data/reciters.json', 'data/source.json'];

// A new version waits until every tab with the old one is closed: that one still needs its own files.
self.addEventListener('install', (event) => event.waitUntil(keepProgram()));

/**
 * An error ends the installation. Then the version before stays as complete as it is, and the page tries this one again later, see
 * src/lib/offline.ts. Without room for it that would be of no use, and with internet the site works without a copy, too.
 */
async function keepProgram() {
  try {
    await Promise.all([keepFiles(), keep(TEXTS, LISTS)]);
  } catch (error) {
    if (self.registration.active || error?.name !== 'QuotaExceededError') throw error;
    console.warn('There is no room to keep the site for days without internet.', error);
  }
}

/** The files of the version that is on the server now. */
async function keepFiles() {
  await keep(SITE, await (await fetch('offline.json', { cache: 'no-cache' })).json());
}

/** One file that does not come stops none of the others: what is here is not loaded again the next time. */
async function keep(name, files) {
  const cache = await caches.open(name);
  const results = await Promise.allSettled(files.map(async (file) => (await cache.match(file)) ?? cache.add(file)));
  const failed = results.find(({ status }) => status === 'rejected');
  if (failed) throw failed.reason;
}

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((name) => name.startsWith(OWN) && ![SITE, TEXTS, EAR].includes(name)).map((name) => caches.delete(name))))
      .then(() => self.clients.claim())
  );
});

/** The page gets its file at once. When there is no room for a copy, nothing else goes wrong. */
async function load(event, cache) {
  const fresh = await fetch(event.request);
  if (fresh.ok) event.waitUntil(store(event.request, fresh.clone(), cache).catch(() => {}));
  return fresh;
}

/** A page is only kept together with its program, or the next visit without internet would look for files that are not here. */
async function store(request, answer, cache) {
  if (request.mode === 'navigate') await keepFiles();
  await cache.put(request, answer);
}

/** Some servers say that an answer depends on who asks ("Vary"). These files are the same for everybody. */
const SAME = { ignoreVary: true };

/** File names in assets/ change with their content, so a kept copy is always right. */
async function keptFirst(event) {
  const cache = await caches.open(SITE);
  return (await cache.match(event.request, SAME)) ?? load(event, cache);
}

/** A weak connection may take half a minute for an answer. Nobody should wait that long for what is on the device. */
const PATIENCE = 2000;

/** Everything else is asked for first. The kept copy is for when no good answer comes in time; a late one is kept for the next visit. */
async function freshFirst(event, name) {
  const cache = await caches.open(name);
  const fresh = load(event, cache);
  const kept = await cache.match(event.request, { ...SAME, ignoreSearch: true });
  if (!kept) return fresh;
  event.waitUntil(fresh.catch(() => {}));
  const late = new Promise((done) => setTimeout(done, PATIENCE, kept));
  // A redirect says that the site has moved. Without passing it on, everybody who was here before would stay on this version for ever.
  const good = (answer) => answer.ok || answer.type === 'opaqueredirect';
  return Promise.race([fresh.then((answer) => (good(answer) ? answer : kept), () => kept), late]);
}

/** The same list as in vite.config.ts and .htaccess. */
const POLICY =
  "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; style-src 'self'; font-src 'self'; img-src 'self' blob:; media-src blob:; connect-src 'self' blob: https://cdn.mp3quran.net; manifest-src 'self'; base-uri 'none'; form-action 'none'";

/** A worker obeys only the policy that comes with its own file, and some servers send none, GitHub Pages for example. */
async function withPolicy(answer) {
  const { body, status, statusText, headers } = await answer;
  const more = new Headers(headers);
  more.set('content-security-policy', POLICY);
  return new Response(body, { status, statusText, headers: more });
}

self.addEventListener('fetch', (event) => {
  const { method, url, headers, destination } = event.request;
  const { origin, pathname } = new URL(url);
  if (method !== 'GET' || origin !== self.location.origin || headers.has('range') || pathname.startsWith(`${HERE}assets/ear-`)) return;
  const answer = pathname.startsWith(`${HERE}assets/`) ? keptFirst(event) : freshFirst(event, pathname.startsWith(`${HERE}data/`) ? TEXTS : SITE);
  event.respondWith(destination === 'worker' ? withPolicy(answer) : answer);
});
