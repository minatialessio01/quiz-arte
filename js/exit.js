// Per uscire dall'app bisogna premere «indietro» due volte.
//
// Sotto il quiz si tiene una voce in più nella cronologia (la «guardia»): il primo «indietro» la
// consuma e mostra l'avviso, il secondo esce davvero. Se il secondo non arriva, la guardia torna.
// Chrome salta le voci aggiunte senza che lo schermo sia stato toccato: perciò la guardia si mette
// al primo tocco, e chi apre l'app e preme subito «indietro», senza toccare nulla, esce.

const WINDOW_MS = 2500;      // tempo per il secondo «indietro»

export function guardExit({ isQuiz, toast }) {
  const onGuard = () => Boolean(history.state && history.state.guard);
  let armed = onGuard();     // c'è una guardia sopra la voce di base
  let warned = 0;            // timer: l'avviso è sullo schermo

  function arm() {
    if (warned) { clearTimeout(warned); warned = 0; toast(null); }
    if (armed || !isQuiz() || location.hash || history.state) return;
    history.pushState({ guard: true }, '');
    armed = true;
  }

  // In cattura: la guardia c'è già quando il tocco apre lo zoom o un'altra sezione.
  window.addEventListener('click', arm, true);
  window.addEventListener('popstate', () => {
    if (location.hash || history.state) return;       // un'altra sezione, lo zoom o la guardia stessa
    if (!armed) return;
    armed = false;
    toast('Premi ancora indietro per uscire');
    warned = setTimeout(arm, WINDOW_MS);
  });
}
