// Ripetizione spaziata a scatole (Leitner), misurata in numero di domande.
//
// Ogni opera e ogni artista hanno una scatola da 0 a 6. Risposta giusta: si sale di una scatola
// e l'elemento torna dopo INTERVALS[scatola] domande (±20 %). Risposta sbagliata: l'opera torna
// alla scatola 0 e ricompare dopo 3 domande; l'artista scende di 2 scatole e torna presto con
// un'altra sua opera.

export const INTERVALS = [2, 5, 12, 30, 70, 160, 350];
const MAX_BOX = INTERVALS.length - 1;
const WRONG_WORK_DELAY = 3;      // l'opera sbagliata ricompare dopo 3 domande
const WRONG_ARTIST_DELAY = 4;    // un'altra opera dell'artista sbagliato entro 2-4 domande
const RECENT_EXCLUDE = 3;        // le ultime 3 opere mostrate non si ripetono
const MAX_LEARNING_ARTISTS = 3;  // un artista nuovo entra solo se meno di 3 sono in scatola 0-1
const REVIEW_EVERY = 6;          // nel primo giro, un ripasso di opere indovinate ogni ~6 domande

function jitter(n) {
  return Math.max(1, Math.round(n * (0.8 + Math.random() * 0.4)));
}

/** Aggiorna scatole e scadenze dopo una risposta (state.tick è già stato incrementato). */
export function review(state, work, ok) {
  const t = state.tick;
  const w = state.works[work.id];
  const a = state.artists[work.artist];
  if (ok) {
    w.box = Math.min(w.box + 1, MAX_BOX);
    w.due = t + jitter(INTERVALS[w.box]);
    a.box = Math.min(a.box + 1, MAX_BOX);
    a.due = t + jitter(INTERVALS[a.box]);
  } else {
    w.box = 0;
    w.due = t + WRONG_WORK_DELAY;
    a.box = Math.max(0, a.box - 2);
    a.due = t + Math.max(2, Math.min(WRONG_ARTIST_DELAY, INTERVALS[a.box]));
  }
}

export function poolFor(catalog, movement) {
  if (!movement || movement === 'all') return catalog.works;
  return catalog.works.filter((w) => w.movement === movement);
}

function weightedPick(entries) {
  const total = entries.reduce((s, [, w]) => s + w, 0);
  let r = Math.random() * total;
  for (const [item, w] of entries) {
    r -= w;
    if (r <= 0) return item;
  }
  return entries[entries.length - 1][0];
}

const seenOf = (rec) => Boolean(rec && rec.seen);

/**
 * Sceglie il prossimo dipinto tra le opere del movimento (o tutte).
 * canShow (facoltativo) esclude le opere che ora non si possono mostrare, per esempio
 * quelle con l'immagine non ancora salvata quando si è offline.
 */
export function pickNext(catalog, state, movement = 'all', canShow = null) {
  let pool = poolFor(catalog, movement);
  if (canShow) {
    const available = pool.filter(canShow);
    if (available.length > 0) pool = available;
  }
  if (pool.length === 0) return null;
  const t = state.tick;

  // 1. Esclusioni: ultime opere mostrate e artista della domanda precedente.
  const recent = new Set(state.recentWorks.slice(-RECENT_EXCLUDE));
  let eligible = pool.filter((w) => !recent.has(w.id) && w.artist !== state.lastArtist);
  if (eligible.length === 0) eligible = pool.filter((w) => !recent.has(w.id));
  if (eligible.length === 0) eligible = pool;

  const wRec = (w) => state.works[w.id];
  const aRec = (w) => state.artists[w.artist];

  // 2. Elementi scaduti: opere scadute oppure opere di un artista scaduto.
  //    Finché restano opere mai viste, si ripassano subito solo gli errori; le opere indovinate
  //    tornano solo una domanda ogni REVIEW_EVERY (così il primo giro dura circa quante sono le opere).
  const unseenLeft = eligible.some((w) => !seenOf(wRec(w)));
  const isError = (w) => {
    const s = wRec(w);
    const a = aRec(w);
    return (seenOf(s) && s.box === 0 && s.ko > 0) || (seenOf(a) && a.box <= 1 && a.ko > 0 && !seenOf(s));
  };
  const due = [];
  for (const w of eligible) {
    const s = wRec(w);
    const a = aRec(w);
    let weight = 0;
    if (seenOf(s) && s.due <= t) {
      const overdue = (t - s.due + 1) / INTERVALS[s.box];
      weight = (1 + Math.min(overdue, 3)) * (1 + (2 * s.ko) / s.seen);
    }
    if (seenOf(a) && a.due <= t) {
      const overdue = (t - a.due + 1) / INTERVALS[a.box];
      let aw = 0.6 * (1 + Math.min(overdue, 3)) * (1 + (2 * a.ko) / a.seen);
      if (!seenOf(s)) aw *= 1.3;          // meglio un'opera mai vista dell'artista
      else if (s.due > t) aw *= 0.5;      // opera già vista e non ancora scaduta
      weight = Math.max(weight, aw);
    }
    if (weight > 0) due.push([w, weight]);
  }
  if (unseenLeft) {
    const errors = due.filter(([w]) => isError(w));
    if (errors.length > 0) return weightedPick(errors);
    if (due.length > 0 && Math.random() < 1 / REVIEW_EVERY) return weightedPick(due);
  } else if (due.length > 0) return weightedPick(due);

  // 3. Niente di scaduto: un'opera mai vista, con artisti nuovi introdotti poco alla volta.
  const unseen = eligible.filter((w) => !seenOf(wRec(w)));
  if (unseen.length > 0) {
    const poolArtists = new Set(pool.map((w) => w.artist));
    let learning = 0;
    for (const id of poolArtists) {
      const a = state.artists[id];
      if (seenOf(a) && a.box <= 1) learning += 1;
    }
    const known = unseen.filter((w) => seenOf(aRec(w)));
    const fresh = unseen.filter((w) => !seenOf(aRec(w)));
    const candidates = known.map((w) => [w, 1]);
    if (learning < MAX_LEARNING_ARTISTS || known.length === 0) fresh.forEach((w) => candidates.push([w, 2]));
    if (candidates.length > 0) return weightedPick(candidates);
  }

  // 4. Tutto visto e niente di scaduto: l'opera più vicina alla scadenza.
  const seen = eligible.filter((w) => seenOf(wRec(w)));
  if (seen.length > 0) {
    const minDue = Math.min(...seen.map((w) => wRec(w).due));
    const nearest = seen.filter((w) => wRec(w).due === minDue);
    return nearest[Math.floor(Math.random() * nearest.length)];
  }
  return eligible[Math.floor(Math.random() * eligible.length)];
}

/** Elementi da ripassare: opere viste e artisti incontrati ancora in scatola 0-1. */
export function reviewCount(state) {
  const weak = (rec) => seenOf(rec) && rec.box <= 1;
  return Object.values(state.works).filter(weak).length + Object.values(state.artists).filter(weak).length;
}
