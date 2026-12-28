// Service worker di GialloArt.
//
// - L'app (html, css, js, font, icone, catalogo) è salvata tutta insieme in una cache con la versione
//   nel nome: una nuova pubblicazione installa la versione nuova per intero, senza mescolare file vecchi e nuovi.
// - Le immagini dei dipinti restano in una cache a parte: ogni dipinto visto (o precaricato) è disponibile offline.
//   Vale anche per quelle dei pittori protetti, che il telefono scarica da WikiArt.
//
// Prima di ogni pubblicazione: powershell -ExecutionPolicy Bypass -File tools\bump-sw.ps1
// (aggiorna VERSION e l'elenco SHELL qui sotto).

// @@VERSION
const VERSION = '20261228-184154';
const SHELL_CACHE = `quiz-arte-shell-${VERSION}`;
const IMG_CACHE = 'quiz-arte-img-v1';

// @@SHELL-START
const SHELL = [
  './',
  'index.html',
  'manifest.webmanifest',
  'data/catalog.json',
  'css/fonts.css',
  'css/style.css',
  'js/app.js',
  'js/confetti.js',
  'js/demo.js',
  'js/dialog.js',
  'js/distractors.js',
  'js/dotnum.js',
  'js/dots.js',
  'js/emblems.js',
  'js/exit.js',
  'js/famous.js',
  'js/feedback.js',
  'js/frame.js',
  'js/intro.js',
  'js/keyboard.js',
  'js/known.js',
  'js/match.js',
  'js/pallino.js',
  'js/party.js',
  'js/prizes.js',
  'js/quiz.js',
  'js/scheduler.js',
  'js/screens.js',
  'js/stats.js',
  'js/store.js',
  'js/tabbar.js',
  'js/theme.js',
  'js/viewer.js',
  'fonts/Cinzel-normal-400.woff2',
  'fonts/DMMono-normal-400.woff2',
  'fonts/DMMono-normal-500.woff2',
  'fonts/Inter-italic-400.woff2',
  'fonts/Inter-normal-400.woff2',
  'icons/apple-touch-icon.png',
  'icons/favicon-32.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/maskable-512.png',
];
// @@SHELL-END

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);
    // cache: 'reload' scavalca la cache HTTP del browser (GitHub Pages la tiene per 10 minuti).
    await cache.addAll(SHELL.map((url) => new Request(url, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter((k) => k.startsWith('quiz-arte-shell-') && k !== SHELL_CACHE)
      .map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // Dipinti ancora protetti: non stanno nel sito ma su WikiArt; vanno nella stessa cache degli altri.
  if (/(^|\.)wikiart\.org$/.test(url.hostname)) {
    event.respondWith(imageFirst(req));
    return;
  }
  if (url.origin !== self.location.origin) return;

  const scopePath = new URL(self.registration.scope).pathname;
  const path = url.pathname.startsWith(scopePath) ? url.pathname.slice(scopePath.length) : url.pathname;

  if (path.startsWith('img/')) {
    event.respondWith(imageFirst(req));
  } else if (path.startsWith('tools/')) {
    // Strumenti di sviluppo: sempre dalla rete.
  } else {
    event.respondWith(shellFirst(req));
  }
});

async function shellFirst(req) {
  const cache = await caches.open(SHELL_CACHE);
  const hit = await cache.match(req, { ignoreSearch: true });
  if (hit) return hit;
  try {
    return await fetch(req);
  } catch (e) {
    if (req.mode === 'navigate') {
      const index = await cache.match('./');
      if (index) return index;
    }
    return Response.error();
  }
}

async function imageFirst(req) {
  const cache = await caches.open(IMG_CACHE);
  const hit = await cache.match(req, { ignoreSearch: true });
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) cache.put(req, res.clone());
  return res;
}
