// Cornice con passe-partout: lo spessore resta uguale, il riquadro segue le proporzioni dell'opera.

export const PAD_LARGE = 9;
export const PAD_MEDIUM = 8;
export const PAD_SMALL = 7;
export const WRITTEN_WIDTH = 132;
export const SMALL_WIDTH = 108;
const SMALL_MAX_HEIGHT = 150;

/** Dimensioni esterne della cornice che contiene un'immagine w×h dentro maxW×maxH. */
export function fitFrame(imgW, imgH, maxW, maxH, pad) {
  const ratio = imgW / imgH;
  let iw = Math.max(0, maxW - 2 * pad);
  let ih = iw / ratio;
  const maxIh = Math.max(0, maxH - 2 * pad);
  if (ih > maxIh) {
    ih = maxIh;
    iw = ih * ratio;
  }
  return { width: Math.round(iw + 2 * pad), height: Math.round(ih + 2 * pad) };
}

/** Cornice piccola della scheda: larghezza fissa ~108 px, altezza limitata per i quadri molto verticali. */
export function smallFrame(imgW, imgH) {
  return fitFrame(imgW, imgH, SMALL_WIDTH, SMALL_MAX_HEIGHT, PAD_SMALL);
}

/** Cornice della modalità scritta: larghezza ~132 px, altezza limitata dallo spazio sopra la tastiera. */
export function writtenFrame(imgW, imgH, maxH) {
  return fitFrame(imgW, imgH, WRITTEN_WIDTH, maxH, PAD_MEDIUM);
}

const DOTS = '<div class="loading-dots" aria-hidden="true"><i></i><i></i><i></i></div>';

/** Crea l'elemento cornice; l'immagine compare quando è caricata. */
export function createFrame(work, onError) {
  const el = document.createElement('div');
  el.className = 'frame';
  el.innerHTML = `<div class="frame-line"></div><div class="frame-window">${DOTS}</div>`;

  const img = new Image();
  img.decoding = 'async';
  img.alt = '';
  img.width = work.image.w;
  img.height = work.image.h;
  img.addEventListener('load', () => el.classList.add('loaded'), { once: true });
  img.addEventListener('error', () => onError && onError(work), { once: true });
  setSource(img, work.image.src);
  el.querySelector('.frame-window').prepend(img);
  return el;
}

/**
 * Le immagini dei pittori protetti arrivano da WikiArt, non dal sito: chiederle in modalità CORS
 * permette al service worker di salvarle davvero (una risposta «opaca» peserebbe molto di più in memoria).
 */
export function setSource(img, src) {
  if (/^https?:/.test(src) && new URL(src).origin !== location.origin) img.crossOrigin = 'anonymous';
  else img.removeAttribute('crossorigin');
  img.src = src;
}

export function sizeFrame(el, size, top) {
  el.style.width = `${size.width}px`;
  el.style.height = `${size.height}px`;
  el.style.top = `${top}px`;
}

/** Scarica in anticipo l'immagine del prossimo dipinto. */
export function preload(work) {
  if (!work) return;
  const img = new Image();
  img.decoding = 'async';
  setSource(img, work.image.src);
}
