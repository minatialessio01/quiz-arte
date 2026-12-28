// Progressi e statistiche salvati solo sul telefono (localStorage).
import { review } from './scheduler.js';
import { selectionKey } from './known.js';
import { isMix } from './famous.js';

const KEY = 'quizArte.v1';
const VERSION = 1;
export const MAX_MISTAKES = 50;

let persist = true;

/** Gli autotest lavorano su uno stato finto e non devono toccare i progressi veri. */
export function setPersistence(enabled) { persist = enabled; }
export function freshState() { return defaults(); }

function defaults() {
  return {
    version: VERSION,
    // textSize: s | m | l | xl · theme: auto | dark | light
    // movement: famous (celebri, per chi comincia) | all | id di uno stile
    settings: { mode: 'options', movement: 'famous', textSize: 'm', sound: true, vibration: true, theme: 'auto', reviewSize: 10 },
    streak: 0,
    records: { options: 0, written: 0 },   // serie più lunga, per modo di rispondere
    slips: {},             // { selezione: errori } nel giro in corso (js/prizes.js)
    prizes: {},            // { selezione: { known: quando, first: quando } } premi vinti
    tick: 0,               // contatore globale delle domande
    works: {},             // { workId: { box, due, seen, ok, ko, last } }
    artists: {},           // { artistId: { box, due, seen, ok, ko } }
    known: {},             // { selezione: { workId: 1 } } quadri indovinati giocando quella selezione (con la scritta: «selezione+scritta»)
    confusions: {},        // { "giusto>scelto": conteggio }
    mistakes: [],          // ultimi quadri sbagliati, dal più recente: è la lista del ripasso
    history: [],           // ultime 100 risposte { w, ok }
    byMovement: {},        // { movementId: [1, 0, ...] } ultime 50
    recentWorks: [],       // ultime opere mostrate
    lastArtist: null,
    lastVisit: 0,          // ultima volta che l'app è stata aperta (per il «CIAO!» del pallino)
    recordSeen: 0,         // somma dei record vista l'ultima volta in Collezione (per il «RECORD!»)
  };
}

export function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const saved = JSON.parse(raw);
      if (saved && saved.version === VERSION) {
        const base = defaults();
        const merged = { ...base, ...saved, settings: { ...base.settings, ...saved.settings } };
        // Prima i quadri conosciuti non dicevano in quale selezione: restano a «Tutti gli stili».
        if (!saved.known) {
          merged.known = { all: {} };
          for (const [id, w] of Object.entries(merged.works)) if (w.box > 0) merged.known.all[id] = 1;
        }
        // Prima il record era uno solo: resta a Opzioni, la modalità con cui si comincia.
        if (!saved.records) {
          merged.records = { options: saved.record || 0, written: 0 };
          merged.recordSeen = saved.recordSeen === undefined ? merged.records.options : saved.recordSeen;
        }
        delete merged.record;
        // La lista degli sbagliati non c'era: prima quelli sbagliati l'ultima volta, poi gli altri con almeno un errore.
        if (!saved.mistakes) {
          merged.mistakes = Object.entries(merged.works).filter(([, w]) => w.ko > 0)
            .sort(([, a], [, b]) => (a.box > 0) - (b.box > 0) || b.last - a.last)
            .slice(0, MAX_MISTAKES).map(([id]) => id);
        }
        return merged;
      }
    }
  } catch (e) { /* dati illeggibili: si riparte da zero */ }
  return defaults();
}

export function save(state) {
  if (!persist) return;
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* spazio esaurito o modalità privata */ }
}

/** Azzera i progressi (streak, record, statistiche, ripasso); restano le impostazioni. */
export function resetProgress(state) {
  const fresh = defaults();
  const keep = { settings: state.settings, lastVisit: state.lastVisit };
  for (const key of Object.keys(state)) delete state[key];
  Object.assign(state, fresh, keep);
  save(state);
}

function pushCapped(arr, value, max) {
  arr.push(value);
  if (arr.length > max) arr.splice(0, arr.length - max);
}

export function markShown(state, work) {
  pushCapped(state.recentWorks, work.id, 10);
  state.lastArtist = work.artist;
  save(state);
}

/**
 * Nella selezione che si sta giocando un quadro indovinato si aggiunge. Se poi si sbaglia, si toglie
 * solo in Celebri e Tutti gli stili: in un giro quello che è indovinato resta fino alla fine.
 */
function markKnown(state, work, ok) {
  const { movement, mode } = state.settings;
  const selection = selectionKey(movement, mode);
  const set = state.known[selection] || (state.known[selection] = {});
  // Un conteggio cominciato prima dei giri non sa quanti errori ci sono stati: non vale «al primo colpo».
  if (state.slips[selection] === undefined) state.slips[selection] = Object.keys(set).length ? 1 : 0;
  if (ok) set[work.id] = 1;
  else if (isMix(movement)) delete set[work.id];
  else if (!set[work.id]) state.slips[selection] += 1;
}

/** Si cambia modalità o stile: la serie riparte da zero (il record resta). */
export function resetStreak(state) {
  state.streak = 0;
  save(state);
}

/** Un quadro sbagliato va in testa alla lista del ripasso; ne esce solo quando altri 50 lo spingono fuori. */
function noteMistake(state, work) {
  state.mistakes = [work.id, ...state.mistakes.filter((id) => id !== work.id)].slice(0, MAX_MISTAKES);
}

/** training: nel ripasso lo streak, il record e i quadri indovinati non si muovono. */
export function recordAnswer(state, work, chosenArtistId, ok, { training = false } = {}) {
  state.tick += 1;
  if (!training) {
    const { mode } = state.settings;
    state.streak = ok ? state.streak + 1 : 0;
    if (state.streak > state.records[mode]) state.records[mode] = state.streak;
  }

  const w = state.works[work.id] || (state.works[work.id] = { box: 0, due: 0, seen: 0, ok: 0, ko: 0, last: 0 });
  w.seen += 1;
  if (ok) w.ok += 1; else w.ko += 1;
  w.last = state.tick;

  const a = state.artists[work.artist] || (state.artists[work.artist] = { box: 0, due: 0, seen: 0, ok: 0, ko: 0 });
  a.seen += 1;
  if (ok) a.ok += 1; else a.ko += 1;

  review(state, work, ok);
  if (!training) markKnown(state, work, ok);
  if (!ok) noteMistake(state, work);

  if (!ok && chosenArtistId && chosenArtistId !== work.artist) {
    const k = `${work.artist}>${chosenArtistId}`;
    state.confusions[k] = (state.confusions[k] || 0) + 1;
  }

  pushCapped(state.history, { w: work.id, ok }, 100);
  if (!state.byMovement[work.movement]) state.byMovement[work.movement] = [];
  pushCapped(state.byMovement[work.movement], ok ? 1 : 0, 50);

  save(state);
}

// Chiede al browser di non cancellare i dati (utile soprattutto su iPhone).
export function requestPersistence() {
  if (navigator.storage && navigator.storage.persist) {
    navigator.storage.persist().catch(() => {});
  }
}

/**
 * Adatta i progressi a un catalogo nuovo: se un movimento non esiste più (per esempio
 * «Rinascimento italiano», diviso in due), le sue risposte si riassegnano ai movimenti
 * attuali delle opere, ricostruendole dalla cronologia delle ultime 100 risposte.
 */
export function migrateToCatalog(state, catalog) {
  const stale = Object.keys(state.byMovement).filter((m) => !catalog.movementById[m]);
  if (stale.length === 0) return false;
  for (const m of stale) delete state.byMovement[m];
  const workById = Object.fromEntries(catalog.works.map((w) => [w.id, w]));
  const rebuilt = {};
  for (const h of state.history) {
    const work = workById[h.w];
    if (!work || state.byMovement[work.movement]) continue;
    (rebuilt[work.movement] = rebuilt[work.movement] || []).push(h.ok ? 1 : 0);
  }
  for (const [m, arr] of Object.entries(rebuilt)) state.byMovement[m] = arr.slice(-50);
  save(state);
  return true;
}
