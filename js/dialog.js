// Un riquadro con una domanda e due bottoni, al centro dello schermo.

/**
 * Si risolve con true (primo bottone), false (secondo) o null se si chiude con «indietro» o toccando fuori.
 * art e body (facoltativi) sono elementi da mettere sopra il titolo e sotto il testo; senza yes c'è un bottone solo.
 */
export function ask({ title, text = '', yes = null, no, art = null, body = null }) {
  return new Promise((resolve) => {
    const d = document.createElement('dialog');
    d.className = 'ask';
    d.setAttribute('aria-label', title);
    const add = (tag, cls, content) => {
      const e = document.createElement(tag);
      e.className = cls;
      e.textContent = content;
      d.appendChild(e);
      return e;
    };
    if (art) d.appendChild(art);
    add('h2', 'ask-title', title);
    if (text) add('p', 'prose', text);
    if (body) d.appendChild(body);
    let answer = null;
    [[yes, 'btn btn-full', true], [no, 'btn', false]].filter(([label]) => label).forEach(([label, cls, value]) => {
      const b = add('button', cls, label);
      b.type = 'button';
      b.addEventListener('click', () => { answer = value; d.close(); });
    });
    d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
    d.addEventListener('close', () => { d.remove(); resolve(answer); });
    document.body.appendChild(d);
    d.showModal();
    d.querySelector('.btn:last-child').focus({ preventScroll: true });
  });
}
