// La tastiera del telefono è aperta? Il web non lo dice: lo si capisce dall'altezza visibile, che
// si accorcia mentre si scrive nella casella. Il fuoco da solo non basta: chiudendo la tastiera col
// tasto «indietro» Android lascia il cursore nella casella, e la barra in basso restava nascosta.

const MIN_KEYBOARD = 140;    // px: meno di così è la barra degli indirizzi, non una tastiera

export function watchKeyboard(input, onChange) {
  const vv = window.visualViewport;
  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)');
  const full = {};           // altezza senza tastiera, per ogni larghezza (dritto e di lato)
  let open = false;
  let last = '';

  const focused = () => document.activeElement === input;
  const width = () => Math.round(vv ? vv.width : window.innerWidth);
  const height = () => Math.round(vv ? vv.height : window.innerHeight);

  function check() {
    if (vv && Math.abs(vv.scale - 1) > 0.01) return;
    const w = width();
    full[w] = Math.max(full[w] || 0, height());
    const small = full[w] - height() > MIN_KEYBOARD;
    const was = open;
    open = small && (open || focused());
    if (was && !open && focused()) input.blur();      // tastiera chiusa: via anche il cursore
    // sul computer non c'è una tastiera a schermo: vale il cursore nella casella
    const writing = open || (finePointer.matches && focused());
    const now = `${open}${writing}`;
    if (now !== last) { last = now; onChange({ open, writing }); }
  }

  (vv || window).addEventListener('resize', check);
  input.addEventListener('focus', check);
  input.addEventListener('blur', () => {
    check();
    // Lo schermo è rimasto basso anche senza scrivere: è questa l'altezza vera (schermo diviso).
    setTimeout(() => {
      if (!open || focused()) return;
      full[width()] = height();
      check();
    }, 1000);
  });
  check();
}
